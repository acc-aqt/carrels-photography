import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import photo_list

TRAM = {"full": "L1000213_med.jpg", "grid": "L1000213_med_q80.jpg", "width": 1733, "height": 1153, "title": "Munich Tram, 2025", "alt": ""}
GARDEN = {"full": "DSC0042_med.JPG", "grid": "DSC0042_med_q80.JPG", "width": 1153, "height": 1733, "title": "", "alt": "A palm house"}
RIVER = {"full": "L1009_med.jpg", "grid": "L1009_med_q80.jpg", "width": 1414, "height": 1414, "title": "Isar, März", "alt": ""}


class ReorderTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.site = Path(self.tmp.name)
        self.list_file = self.site / "_data" / "photos" / "munich.json"
        self.list_file.parent.mkdir(parents=True)
        self.list_file.write_text(
            json.dumps([TRAM, GARDEN, RIVER], indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def saved_photos(self) -> list[dict]:
        return json.loads(self.list_file.read_text(encoding="utf-8"))

    def test_saves_a_permutation_with_every_field_travelling_with_its_photo(self) -> None:
        result = photo_list.reorder("munich", ["L1009_med.jpg", "L1000213_med.jpg", "DSC0042_med.JPG"], site_root=self.site)

        self.assertEqual(self.saved_photos(), [RIVER, TRAM, GARDEN])
        self.assertEqual(result, [RIVER, TRAM, GARDEN])

    def test_rejects_orders_that_are_not_an_exact_permutation_and_leaves_the_file_unchanged(self) -> None:
        before = self.list_file.read_bytes()
        orders = {
            "missing": ["L1009_med.jpg", "L1000213_med.jpg"],
            "unknown": ["L1009_med.jpg", "L1000213_med.jpg", "DSC0042_med.JPG", "NEW_med.jpg"],
            "duplicated": ["L1009_med.jpg", "L1000213_med.jpg", "L1000213_med.jpg"],
            "wrong case": ["L1009_med.jpg", "L1000213_med.jpg", "DSC0042_med.jpg"],
        }
        for case, order in orders.items():
            with self.subTest(case):
                with self.assertRaises(photo_list.PhotoListError):
                    photo_list.reorder("munich", order, site_root=self.site)
                self.assertEqual(self.list_file.read_bytes(), before)

    def test_a_no_op_reorder_leaves_the_file_byte_identical(self) -> None:
        before = self.list_file.read_bytes()

        photo_list.reorder("munich", ["L1000213_med.jpg", "DSC0042_med.JPG", "L1009_med.jpg"], site_root=self.site)

        self.assertEqual(self.list_file.read_bytes(), before)

    def test_writes_photo_fields_in_a_fixed_order(self) -> None:
        self.list_file.write_text(
            '[{"alt": "", "title": "Isar, März", "height": 1414, "width": 1414, '
            '"grid": "L1009_med_q80.jpg", "full": "L1009_med.jpg"}]',
            encoding="utf-8",
        )

        photo_list.reorder("munich", ["L1009_med.jpg"], site_root=self.site)

        self.assertEqual(
            self.list_file.read_text(encoding="utf-8"),
            "[\n"
            "  {\n"
            '    "full": "L1009_med.jpg",\n'
            '    "grid": "L1009_med_q80.jpg",\n'
            '    "width": 1414,\n'
            '    "height": 1414,\n'
            '    "title": "Isar, März",\n'
            '    "alt": ""\n'
            "  }\n"
            "]\n",
        )

    def test_rejects_galleries_without_a_photo_list(self) -> None:
        for page in ("clients", "client-gallery"):
            (self.site / page).mkdir()
            (self.site / page / "index.html").write_text("---\nlayout: client\n---\n", encoding="utf-8")
        for gallery in ("berlin", "clients", "client-gallery", "../munich", "_data/photos/munich", ""):
            with self.subTest(gallery):
                with self.assertRaises(photo_list.PhotoListError):
                    photo_list.reorder(gallery, [], site_root=self.site)


if __name__ == "__main__":
    unittest.main()
