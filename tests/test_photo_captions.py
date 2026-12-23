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


if __name__ == "__main__":
    unittest.main()
