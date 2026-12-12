#!/usr/bin/env python3
"""Serve a mini game with the screenshot harness and save __snap() PNGs into the launch-kit folder.

Usage: preview_server.py <project> --out <kit-folder> [--port 5178]
Then open http://localhost:<port>/__kit__/harness.html?clock=manual
"""

from __future__ import annotations

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from urllib.parse import parse_qs, unquote, urlparse
import argparse
import base64
import re

HARNESS = Path(__file__).resolve().parents[1] / "assets" / "minigame-harness.html"
DATA_URL = re.compile(rb"^data:image/png;base64,(.+)$", re.DOTALL)
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def safe_target(out: Path, directory: str, name: str) -> Path | None:
    """Resolve dir/name inside out, or None when it escapes the folder or is not a .png file name."""
    relative = PurePosixPath(directory or ".")
    if relative.is_absolute() or ".." in relative.parts or "/" in name or "\\" in name or not name.lower().endswith(".png"):
        return None
    target = (out / relative / name).resolve()
    return target if out.resolve() in target.parents else None


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, out: Path, **kwargs) -> None:
        self.out = out
        super().__init__(*args, **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self) -> None:  # noqa: N802 (http.server naming)
        if urlparse(self.path).path == "/__kit__/harness.html":
            body = HARNESS.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        url = urlparse(self.path)
        if url.path != "/__kit__/save":
            self.send_error(404)
            return
        query = parse_qs(url.query)
        target = safe_target(self.out, unquote(query.get("dir", [""])[0]), unquote(query.get("name", [""])[0]))
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        match = DATA_URL.match(body)
        data = base64.b64decode(match.group(1)) if match else b""
        if target is None or not data.startswith(PNG_SIGNATURE):
            self.send_error(400, "expected a PNG data URL and a .png name inside the kit folder")
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        reply = f"saved {target.relative_to(self.out.resolve())} ({len(data)} bytes)".encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(reply)))
        self.end_headers()
        self.wfile.write(reply)

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        pass


def make_server(project: Path, out: Path, port: int) -> ThreadingHTTPServer:
    out.mkdir(parents=True, exist_ok=True)
    handler = partial(Handler, directory=str(project.resolve()), out=out)
    return ThreadingHTTPServer(("127.0.0.1", port), handler)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("project", type=Path, help="mini game folder that contains game.js")
    parser.add_argument("--out", type=Path, required=True, help="launch-kit folder that receives screenshots")
    parser.add_argument("--port", type=int, default=5178)
    args = parser.parse_args(argv)
    server = make_server(args.project, args.out, args.port)
    print(f"Harness: http://localhost:{server.server_address[1]}/__kit__/harness.html?clock=manual", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
