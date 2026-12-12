from pathlib import Path
import tempfile
import unittest
from unittest import mock

import support  # noqa: F401  (adds scripts/ to sys.path)
import png_tools
import render_svg

SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#6a4cf0"/><circle cx="256" cy="256" r="160" fill="#caff58"/></svg>'


class RendererChoiceTests(unittest.TestCase):
    def test_uses_first_available_renderer(self):
        available = {"chrome": "/usr/bin/chrome", "qlmanage": "/usr/bin/qlmanage"}
        with mock.patch.object(render_svg, "_locate", side_effect=available.get):
            self.assertEqual(render_svg.find_renderer(), ("chrome", "/usr/bin/chrome"))
            self.assertEqual(render_svg.find_renderer("qlmanage"), ("qlmanage", "/usr/bin/qlmanage"))

    def test_missing_renderer_has_install_hint(self):
        with mock.patch.object(render_svg, "_locate", return_value=None):
            with self.assertRaisesRegex(FileNotFoundError, "librsvg"):
                render_svg.find_renderer()

    def test_commands_request_exact_size(self):
        source, target, work = Path("/a/logo.svg"), Path("/b/logo.png"), Path("/tmp/w")
        self.assertIn("-w", render_svg.command_for("rsvg-convert", "rsvg-convert", source, target, 144, work))
        self.assertIn("144x144!", render_svg.command_for("magick", "magick", source, target, 144, work))
        self.assertIn("-s", render_svg.command_for("qlmanage", "qlmanage", source, target, 144, work))


class RenderIntegrationTests(unittest.TestCase):
    def test_renders_exact_square_when_a_renderer_exists(self):
        try:
            renderer, _ = render_svg.find_renderer()
        except FileNotFoundError:
            self.skipTest("no SVG renderer installed")
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "logo.svg"
            source.write_text(SVG, encoding="utf-8")
            target = Path(temp) / "out" / "logo.png"
            used = render_svg.render(source, target, 144)
            info = png_tools.image_info(target)
            self.assertEqual(used, renderer)
            self.assertEqual((info.width, info.height), (144, 144))


if __name__ == "__main__":
    unittest.main()
