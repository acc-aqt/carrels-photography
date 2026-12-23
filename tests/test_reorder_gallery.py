import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import reorder_gallery


class ParseSaveBodyTest(unittest.TestCase):
    def test_reads_the_order_the_photos_left_off_the_table_the_titles_and_the_dates(self) -> None:
        order, off_table, titles, dates = reorder_gallery.parse_save_body(
            b'{"order": ["B.jpg", "A.jpg"], "offTable": ["A.jpg"], "titles": {"A.jpg": "Isar", "B.jpg": ""}, '
            b'"dates": {"A.jpg": "2026-08", "B.jpg": ""}}'
        )

        self.assertEqual(order, ["B.jpg", "A.jpg"])
        self.assertEqual(off_table, ["A.jpg"])
        self.assertEqual(titles, {"A.jpg": "Isar", "B.jpg": ""})
        self.assertEqual(dates, {"A.jpg": "2026-08", "B.jpg": ""})

    def test_rejects_bodies_without_both_lists_of_names_the_titles_and_the_dates(self) -> None:
        bodies = {
            "not JSON": b"order",
            "not an object": b'["A.jpg"]',
            "no offTable": b'{"order": ["A.jpg"], "titles": {}, "dates": {}}',
            "no order": b'{"offTable": [], "titles": {}, "dates": {}}',
            "offTable not a list": b'{"order": ["A.jpg"], "offTable": "A.jpg", "titles": {}, "dates": {}}',
            "a name that is not a string": b'{"order": ["A.jpg"], "offTable": [1], "titles": {}, "dates": {}}',
            "no titles": b'{"order": ["A.jpg"], "offTable": [], "dates": {}}',
            "titles not an object": b'{"order": ["A.jpg"], "offTable": [], "titles": ["Isar"], "dates": {}}',
            "a title that is not a string": b'{"order": ["A.jpg"], "offTable": [], "titles": {"A.jpg": null}, "dates": {}}',
            "no dates": b'{"order": ["A.jpg"], "offTable": [], "titles": {}}',
            "a date that is not a string": b'{"order": ["A.jpg"], "offTable": [], "titles": {}, "dates": {"A.jpg": 2026}}',
        }
        for case, body in bodies.items():
            with self.subTest(case):
                with self.assertRaises(ValueError):
                    reorder_gallery.parse_save_body(body)


if __name__ == "__main__":
    unittest.main()
