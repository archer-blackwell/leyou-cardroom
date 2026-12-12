from pathlib import Path
import struct
import tempfile
import unittest

from support import encode_png, pattern_png, write_png
import png_tools


class PngToolsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def test_decodes_every_filter_type(self):
        width = 7
        rows = [bytes(((x * 37 + y * 11) % 256) for x in range(width)) for y in range(10)]
        path = write_png(self.root / "gray.png", encode_png(rows, width, color=0, filters=(0, 1, 2, 3, 4)))
        decoded_width, decoded_height, gray = png_tools.decode_png_gray(path)
        self.assertEqual((decoded_width, decoded_height), (width, 10))
        self.assertEqual([bytes(row) for row in gray], rows)

    def test_rgb_converts_to_luma(self):
        path = write_png(self.root / "rgb.png", encode_png([bytes((255, 0, 0, 0, 255, 0))], 2, filters=(1,)))
        _, _, gray = png_tools.decode_png_gray(path)
        self.assertEqual(list(gray[0]), [76, 149])

    def test_image_info_reads_png_and_jpeg_headers(self):
        png = write_png(self.root / "a.png", pattern_png(1, 1, width=30, height=20))
        info = png_tools.image_info(png)
        self.assertEqual((info.kind, info.width, info.height), ("png", 30, 20))
        sof = b"\xff\xc0" + struct.pack(">HBHH", 17, 8, 48, 64) + bytes(12)
        jpeg = self.root / "b.jpg"
        jpeg.write_bytes(b"\xff\xd8\xff\xe0" + struct.pack(">H", 16) + bytes(14) + sof + b"\xff\xd9")
        info = png_tools.image_info(jpeg)
        self.assertEqual((info.kind, info.width, info.height), ("jpeg", 64, 48))

    def test_rejects_other_files(self):
        path = self.root / "x.gif"
        path.write_bytes(b"GIF89a")
        with self.assertRaises(png_tools.ImageError):
            png_tools.image_info(path)

    def test_hash_separates_layouts_but_not_noise(self):
        base = png_tools.difference_hash(write_png(self.root / "1.png", pattern_png(3, 1)))
        noisy = png_tools.difference_hash(write_png(self.root / "2.png", pattern_png(3, 2)))
        other = png_tools.difference_hash(write_png(self.root / "3.png", pattern_png(4, 1)))
        self.assertLessEqual(png_tools.hamming(base, noisy), 12)
        self.assertGreater(png_tools.hamming(base, other), 40)


if __name__ == "__main__":
    unittest.main()
