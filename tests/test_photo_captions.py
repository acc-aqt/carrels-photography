import json
import re
import sys
import unittest
from pathlib import Path

SITE_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SITE_ROOT / "scripts"))

import photo_list

DATE_OR_FILM_IN_TITLE = re.compile(r"\b(19|20)\d{2}\W*$|\bFilm:")


class PhotoCaptionTest(unittest.TestCase):
    def test_every_date_is_valid_and_no_title_holds_a_date_or_film(self) -> None:
        for path in sorted((SITE_ROOT / "_data" / "photos").glob("*.json")):
            for photo in json.loads(path.read_text(encoding="utf-8")):
                with self.subTest(gallery=path.stem, photo=photo["full"]):
                    self.assertNotRegex(photo["title"], DATE_OR_FILM_IN_TITLE)
                    if "date" in photo:
                        self.assertEqual(photo_list.parse_date(photo["date"]), photo["date"])

    def test_every_film_is_a_film_stock_with_a_process(self) -> None:
        stocks = json.loads((SITE_ROOT / "_data" / "films.json").read_text(encoding="utf-8"))
        for stock in stocks:
            self.assertIn(stock["process"], ("colour", "black-and-white"), stock["name"])
        names = photo_list.film_stocks(SITE_ROOT)
        self.assertEqual(len(names), len(set(names)))
        for path in sorted((SITE_ROOT / "_data" / "photos").glob("*.json")):
            for photo in json.loads(path.read_text(encoding="utf-8")):
                if "film" in photo:
                    with self.subTest(gallery=path.stem, photo=photo["full"]):
                        self.assertIn(photo["film"], names)

    def test_every_format_is_35mm_or_120(self) -> None:
        for path in sorted((SITE_ROOT / "_data" / "photos").glob("*.json")):
            for photo in json.loads(path.read_text(encoding="utf-8")):
                if "format" in photo:
                    with self.subTest(gallery=path.stem, photo=photo["full"]):
                        self.assertIn(photo["format"], photo_list.FILM_FORMATS)


if __name__ == "__main__":
    unittest.main()
