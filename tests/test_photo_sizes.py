import json
import struct
import unittest
from pathlib import Path

SITE_ROOT = Path(__file__).resolve().parent.parent
START_OF_FRAME_MARKERS = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


def jpeg_size(path: Path) -> tuple[int, int]:
    with path.open("rb") as image:
        if image.read(2) != b"\xff\xd8":
            raise ValueError(f"{path} is not a JPEG")
        while True:
            marker = image.read(2)
            if len(marker) < 2 or marker[0] != 0xFF:
                raise ValueError(f"no frame header in {path}")
            (length,) = struct.unpack(">H", image.read(2))
            if marker[1] in START_OF_FRAME_MARKERS:
                height, width = struct.unpack(">xHH", image.read(5))
                return width, height
            image.seek(length - 2, 1)


class PhotoSizeTest(unittest.TestCase):
    def test_every_photo_list_gives_the_size_of_its_full_image(self) -> None:
        # The table lays out each print from these sizes, so a stale size shows the photo squashed.
        for photo_list in sorted((SITE_ROOT / "_data" / "photos").glob("*.json")):
            gallery = photo_list.stem
            for photo in json.loads(photo_list.read_text(encoding="utf-8")):
                with self.subTest(gallery=gallery, photo=photo["full"]):
                    actual = jpeg_size(SITE_ROOT / gallery / "images" / photo["full"])
                    self.assertEqual((photo["width"], photo["height"]), actual)


if __name__ == "__main__":
    unittest.main()
