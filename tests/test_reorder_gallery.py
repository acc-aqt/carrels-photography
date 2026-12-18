import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import reorder_gallery


class ParseSaveBodyTest(unittest.TestCase):
    def test_reads_the_order_and_the_photos_left_off_the_table(self) -> None:
        order, off_table = reorder_gallery.parse_save_body(b'{"order": ["B.jpg", "A.jpg"], "offTable": ["A.jpg"]}')

        self.assertEqual(order, ["B.jpg", "A.jpg"])
        self.assertEqual(off_table, ["A.jpg"])

    def test_rejects_bodies_without_both_lists_of_names(self) -> None:
        bodies = {
            "not JSON": b"order",
            "not an object": b'["A.jpg"]',
            "no offTable": b'{"order": ["A.jpg"]}',
            "no order": b'{"offTable": []}',
            "offTable not a list": b'{"order": ["A.jpg"], "offTable": "A.jpg"}',
            "a name that is not a string": b'{"order": ["A.jpg"], "offTable": [1]}',
        }
        for case, body in bodies.items():
            with self.subTest(case):
                with self.assertRaises(ValueError):
                    reorder_gallery.parse_save_body(body)


if __name__ == "__main__":
    unittest.main()
