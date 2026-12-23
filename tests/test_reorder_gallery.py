import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import reorder_gallery


class ParseSaveBodyTest(unittest.TestCase):
    def test_reads_the_order_the_photos_left_off_the_table_and_the_titles(self) -> None:
        order, off_table, titles = reorder_gallery.parse_save_body(
            b'{"order": ["B.jpg", "A.jpg"], "offTable": ["A.jpg"], "titles": {"A.jpg": "Isar", "B.jpg": ""}}'
        )

        self.assertEqual(order, ["B.jpg", "A.jpg"])
        self.assertEqual(off_table, ["A.jpg"])
        self.assertEqual(titles, {"A.jpg": "Isar", "B.jpg": ""})

    def test_rejects_bodies_without_both_lists_of_names_and_the_titles(self) -> None:
        bodies = {
            "not JSON": b"order",
            "not an object": b'["A.jpg"]',
            "no offTable": b'{"order": ["A.jpg"], "titles": {}}',
            "no order": b'{"offTable": [], "titles": {}}',
            "offTable not a list": b'{"order": ["A.jpg"], "offTable": "A.jpg", "titles": {}}',
            "a name that is not a string": b'{"order": ["A.jpg"], "offTable": [1], "titles": {}}',
            "no titles": b'{"order": ["A.jpg"], "offTable": []}',
            "titles not an object": b'{"order": ["A.jpg"], "offTable": [], "titles": ["Isar"]}',
            "a title that is not a string": b'{"order": ["A.jpg"], "offTable": [], "titles": {"A.jpg": null}}',
        }
        for case, body in bodies.items():
            with self.subTest(case):
                with self.assertRaises(ValueError):
                    reorder_gallery.parse_save_body(body)


if __name__ == "__main__":
    unittest.main()
