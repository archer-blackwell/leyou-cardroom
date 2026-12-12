#!/usr/bin/env python3
"""Read image headers, decode PNGs and compute perceptual hashes with the standard library only."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import hashlib
import struct
import zlib

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SIGNATURE = b"\xff\xd8\xff"
CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
HASH_SIZE = 16
# Gray levels a cell must exceed its right neighbour by; keeps flat backgrounds from flipping bits on noise.
EDGE_MARGIN = 3


class ImageError(ValueError):
    """Raised when a file is not an image this module can read."""


@dataclass(frozen=True)
class ImageInfo:
    path: Path
    kind: str
    width: int
    height: int
    size: int
    sha256: str


def image_info(path: Path) -> ImageInfo:
    data = path.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if data.startswith(PNG_SIGNATURE):
        width, height = struct.unpack(">II", data[16:24])
        return ImageInfo(path, "png", width, height, len(data), digest)
    if data.startswith(JPEG_SIGNATURE):
        width, height = _jpeg_size(data)
        return ImageInfo(path, "jpeg", width, height, len(data), digest)
    raise ImageError(f"{path} is neither PNG nor JPEG")


def _jpeg_size(data: bytes) -> tuple[int, int]:
    index = 2
    while index + 9 < len(data):
        if data[index] != 0xFF:
            index += 1
            continue
        marker = data[index + 1]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            index += 2
            continue
        length = struct.unpack(">H", data[index + 2:index + 4])[0]
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            height, width = struct.unpack(">HH", data[index + 5:index + 9])
            return width, height
        index += 2 + length
    raise ImageError("JPEG has no frame header")


def decode_png_gray(path: Path) -> tuple[int, int, list[bytearray]]:
    """Return width, height and 8-bit grayscale rows of a non-interlaced 8-bit PNG."""
    data = path.read_bytes()
    if not data.startswith(PNG_SIGNATURE):
        raise ImageError(f"{path} is not a PNG")
    offset = len(PNG_SIGNATURE)
    header = None
    palette = b""
    chunks = []
    while offset < len(data):
        length, kind = struct.unpack(">I4s", data[offset:offset + 8])
        body = data[offset + 8:offset + 8 + length]
        offset += 12 + length
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"PLTE":
            palette = body
        elif kind == b"IDAT":
            chunks.append(body)
        elif kind == b"IEND":
            break
    if header is None:
        raise ImageError(f"{path} has no IHDR chunk")
    width, height, depth, color, _, _, interlace = header
    if depth != 8 or interlace != 0 or color not in CHANNELS:
        raise ImageError(f"{path}: only non-interlaced 8-bit PNGs are supported")
    channels = CHANNELS[color]
    stride = width * channels
    raw = zlib.decompress(b"".join(chunks))
    previous = bytearray(stride)
    rows = []
    position = 0
    for _ in range(height):
        kind = raw[position]
        line = bytearray(raw[position + 1:position + 1 + stride])
        position += 1 + stride
        _unfilter(kind, line, previous, channels)
        rows.append(_to_gray(line, color, channels, palette))
        previous = line
    return width, height, rows


def _unfilter(kind: int, line: bytearray, previous: bytearray, bpp: int) -> None:
    if kind == 0:
        return
    if kind == 1:
        for i in range(bpp, len(line)):
            line[i] = (line[i] + line[i - bpp]) & 0xFF
    elif kind == 2:
        for i in range(len(line)):
            line[i] = (line[i] + previous[i]) & 0xFF
    elif kind == 3:
        for i in range(len(line)):
            left = line[i - bpp] if i >= bpp else 0
            line[i] = (line[i] + ((left + previous[i]) >> 1)) & 0xFF
    elif kind == 4:
        for i in range(len(line)):
            a = line[i - bpp] if i >= bpp else 0
            b = previous[i]
            c = previous[i - bpp] if i >= bpp else 0
            p = a + b - c
            pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            predictor = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
            line[i] = (line[i] + predictor) & 0xFF
    else:
        raise ImageError(f"unknown PNG filter {kind}")


def _to_gray(line: bytearray, color: int, channels: int, palette: bytes) -> bytearray:
    if color == 0 or color == 4:
        return bytearray(line[::channels])
    if color == 3:
        return bytearray((palette[3 * i] * 299 + palette[3 * i + 1] * 587 + palette[3 * i + 2] * 114) // 1000 for i in line)
    red, green, blue = line[0::channels], line[1::channels], line[2::channels]
    return bytearray((r * 299 + g * 587 + b * 114) // 1000 for r, g, b in zip(red, green, blue))


def difference_hash(path: Path) -> int:
    """Row-wise dHash on a (HASH_SIZE + 1) x HASH_SIZE box-averaged grayscale thumbnail, with an edge margin."""
    width, height, rows = decode_png_gray(path)
    cols = HASH_SIZE + 1
    grid = [[0] * cols for _ in range(HASH_SIZE)]
    counts = [[0] * cols for _ in range(HASH_SIZE)]
    x_cell = [min(cols - 1, x * cols // width) for x in range(width)]
    for y, row in enumerate(rows):
        cell_row = grid[min(HASH_SIZE - 1, y * HASH_SIZE // height)]
        count_row = counts[min(HASH_SIZE - 1, y * HASH_SIZE // height)]
        for x, value in enumerate(row):
            cell = x_cell[x]
            cell_row[cell] += value
            count_row[cell] += 1
    bits = 0
    for gy in range(HASH_SIZE):
        means = [grid[gy][gx] / max(1, counts[gy][gx]) for gx in range(cols)]
        for gx in range(HASH_SIZE):
            bits = (bits << 1) | (1 if means[gx] > means[gx + 1] + EDGE_MARGIN else 0)
    return bits


def hamming(left: int, right: int) -> int:
    return bin(left ^ right).count("1")
