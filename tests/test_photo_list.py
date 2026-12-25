import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import photo_list

TRAM = {"full": "L1000213_med.jpg", "grid": "L1000213_med_q80.jpg", "width": 1733, "height": 1153, "title": "Munich Tram, 2025", "alt": ""}
GARDEN = {"full": "DSC0042_med.JPG", "grid": "DSC0042_med_q80.JPG", "width": 1153, "height": 1733, "title": "", "alt": "A palm house"}
RIVER = {"full": "L1009_med.jpg", "grid": "L1009_med_q80.jpg", "width": 1414, "height": 1414, "title": "Isar, März", "alt": ""}


class PhotoListTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.site = Path(self.tmp.name)
        self.list_file = self.site / "_data" / "photos" / "munich.json"
        self.list_file.parent.mkdir(parents=True)
        self.write_photos([TRAM, GARDEN, RIVER])

    def write_photos(self, photos: list[dict]) -> None:
        self.list_file.write_text(json.dumps(photos, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def saved_photos(self) -> list[dict]:
        return json.loads(self.list_file.read_text(encoding="utf-8"))


class ParseDateTest(unittest.TestCase):
    def test_accepts_a_year_a_month_or_a_day_trimmed(self) -> None:
        for text, date in {"2026": "2026", "2025-12": "2025-12", " 2024-02-29 ": "2024-02-29"}.items():
            with self.subTest(text):
                self.assertEqual(photo_list.parse_date(text), date)

    def test_rejects_anything_else(self) -> None:
        for text in ("", "26", "02/2026", "2026-2", "2026-13", "2026-00", "2026-02-30", "2026-08-12 ca.", "20260812", "0000", "２０２６"):
            with self.subTest(text):
                with self.assertRaisesRegex(photo_list.PhotoListError, "2026-08-12"):
                    photo_list.parse_date(text)


class ReorderTest(PhotoListTestCase):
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

    def test_marks_photos_left_off_the_table_and_clears_the_mark_on_the_others(self) -> None:
        self.write_photos([TRAM, {**GARDEN, "table": False}, RIVER])

        photo_list.reorder(
            "munich", ["L1009_med.jpg", "L1000213_med.jpg", "DSC0042_med.JPG"], off_table=["L1009_med.jpg"],
            site_root=self.site,
        )

        self.assertEqual(self.saved_photos(), [{**RIVER, "table": False}, TRAM, GARDEN])

    def test_leaves_table_marks_alone_without_a_table_choice(self) -> None:
        self.write_photos([TRAM, {**GARDEN, "table": False}, RIVER])

        photo_list.reorder("munich", ["L1009_med.jpg", "L1000213_med.jpg", "DSC0042_med.JPG"], site_root=self.site)

        self.assertEqual(self.saved_photos(), [RIVER, TRAM, {**GARDEN, "table": False}])

    def test_rejects_leaving_off_a_photo_that_is_not_in_the_list_and_leaves_the_file_unchanged(self) -> None:
        before = self.list_file.read_bytes()

        with self.assertRaises(photo_list.PhotoListError):
            photo_list.reorder(
                "munich", ["L1000213_med.jpg", "DSC0042_med.JPG", "L1009_med.jpg"], off_table=["NEW_med.jpg"],
                site_root=self.site,
            )
        self.assertEqual(self.list_file.read_bytes(), before)

    def test_saves_trimmed_titles_with_their_photos_and_clears_empty_ones(self) -> None:
        photo_list.reorder(
            "munich", ["L1009_med.jpg", "L1000213_med.jpg", "DSC0042_med.JPG"],
            titles={"L1000213_med.jpg": "  Tram 19, März ", "DSC0042_med.JPG": " ", "L1009_med.jpg": "Isar"},
            site_root=self.site,
        )

        self.assertEqual(
            self.saved_photos(),
            [{**RIVER, "title": "Isar"}, {**TRAM, "title": "Tram 19, März"}, {**GARDEN, "title": ""}],
        )

    def test_saves_dates_right_after_their_titles_and_removes_empty_ones(self) -> None:
        self.write_photos([dict(TRAM, date="2025"), GARDEN, RIVER])

        photo_list.reorder(
            "munich", ["L1000213_med.jpg", "DSC0042_med.JPG", "L1009_med.jpg"],
            dates={"L1000213_med.jpg": " ", "DSC0042_med.JPG": " 2026-08 ", "L1009_med.jpg": ""}, site_root=self.site,
        )

        self.assertEqual(self.saved_photos(), [TRAM, dict(GARDEN, date="2026-08"), RIVER])
        self.assertEqual(list(self.saved_photos()[1]), ["full", "grid", "width", "height", "title", "date", "alt"])

    def test_rejects_an_invalid_or_missing_date_naming_the_photo_and_leaves_the_file_unchanged(self) -> None:
        before = self.list_file.read_bytes()
        valid = {"L1000213_med.jpg": "2025", "DSC0042_med.JPG": "", "L1009_med.jpg": ""}
        cases = {
            "invalid": dict(valid, **{"L1009_med.jpg": "August 2026"}),
            "missing": {name: date for name, date in valid.items() if name != "L1009_med.jpg"},
        }
        for case, dates in cases.items():
            with self.subTest(case):
                with self.assertRaisesRegex(photo_list.PhotoListError, "L1009_med.jpg"):
                    photo_list.reorder("munich", list(valid), dates=dates, site_root=self.site)
                self.assertEqual(self.list_file.read_bytes(), before)

    def test_rejects_titles_that_do_not_cover_exactly_the_listed_photos_and_leaves_the_file_unchanged(self) -> None:
        before = self.list_file.read_bytes()
        complete = {"L1000213_med.jpg": "Tram", "DSC0042_med.JPG": "", "L1009_med.jpg": "Isar"}
        cases = {
            "missing": ({"L1000213_med.jpg": "Tram", "DSC0042_med.JPG": ""}, "missing L1009_med.jpg"),
            "unknown": ({**complete, "NEW_med.jpg": "New"}, "unknown NEW_med.jpg"),
        }
        for case, (titles, message) in cases.items():
            with self.subTest(case):
                with self.assertRaisesRegex(photo_list.PhotoListError, message):
                    photo_list.reorder(
                        "munich", ["L1000213_med.jpg", "DSC0042_med.JPG", "L1009_med.jpg"], titles=titles,
                        site_root=self.site,
                    )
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

    def test_keeps_film_and_format_on_every_photo_after_the_other_fields(self) -> None:
        self.list_file.write_text(
            '[{"crop": 2, "format": "120", "film": "Ilford HP5+", "alt": "", "title": "", "height": 1, "width": 1, '
            '"grid": "A_q80.jpg", "full": "A.jpg"}, '
            '{"film": "Kodak Portra 160", "format": "35mm", "full": "B.jpg", "grid": "B_q80.jpg", '
            '"width": 1, "height": 1, "title": "", "alt": ""}]',
            encoding="utf-8",
        )

        photo_list.reorder("munich", ["B.jpg", "A.jpg"], site_root=self.site)

        self.assertEqual(
            [list(photo.items()) for photo in self.saved_photos()],
            [
                [("full", "B.jpg"), ("grid", "B_q80.jpg"), ("width", 1), ("height", 1), ("title", ""), ("alt", ""),
                 ("film", "Kodak Portra 160"), ("format", "35mm")],
                [("full", "A.jpg"), ("grid", "A_q80.jpg"), ("width", 1), ("height", 1), ("title", ""), ("alt", ""),
                 ("film", "Ilford HP5+"), ("format", "120"), ("crop", 2)],
            ],
        )

    def test_keeps_table_after_film_and_format(self) -> None:
        self.list_file.write_text(
            '[{"crop": 2, "table": false, "format": "120", "film": "Ilford HP5+", "alt": "", "title": "", '
            '"height": 1, "width": 1, "grid": "A_q80.jpg", "full": "A.jpg"}, '
            '{"table": false, "full": "B.jpg", "grid": "B_q80.jpg", "width": 1, "height": 1, "title": "", "alt": ""}]',
            encoding="utf-8",
        )

        photo_list.reorder("munich", ["B.jpg", "A.jpg"], site_root=self.site)

        self.assertEqual(
            [list(photo.items()) for photo in self.saved_photos()],
            [
                [("full", "B.jpg"), ("grid", "B_q80.jpg"), ("width", 1), ("height", 1), ("title", ""), ("alt", ""),
                 ("table", False)],
                [("full", "A.jpg"), ("grid", "A_q80.jpg"), ("width", 1), ("height", 1), ("title", ""), ("alt", ""),
                 ("film", "Ilford HP5+"), ("format", "120"), ("table", False), ("crop", 2)],
            ],
        )

    def test_keeps_thumb_right_after_grid(self) -> None:
        self.list_file.write_text(
            '[{"format": "120", "film": "Ilford HP5+", "alt": "", "title": "", "height": 1, "width": 1, '
            '"thumb": "A_thumb.jpg", "grid": "A_q80.jpg", "full": "A.jpg"}, '
            '{"full": "B.jpg", "grid": "B_q80.jpg", "width": 1, "height": 1, "title": "", "alt": ""}]',
            encoding="utf-8",
        )

        photo_list.reorder("munich", ["B.jpg", "A.jpg"], site_root=self.site)

        self.assertEqual(
            [list(photo.items()) for photo in self.saved_photos()],
            [
                [("full", "B.jpg"), ("grid", "B_q80.jpg"), ("width", 1), ("height", 1), ("title", ""), ("alt", "")],
                [("full", "A.jpg"), ("grid", "A_q80.jpg"), ("thumb", "A_thumb.jpg"), ("width", 1), ("height", 1),
                 ("title", ""), ("alt", ""), ("film", "Ilford HP5+"), ("format", "120")],
            ],
        )

    def test_rejects_galleries_without_a_photo_list(self) -> None:
        for page in ("clients", "client-gallery"):
            (self.site / page).mkdir()
            (self.site / page / "index.html").write_text("---\nlayout: client\n---\n", encoding="utf-8")
        for gallery in ("berlin", "clients", "client-gallery", "../munich", "_data/photos/munich", ""):
            with self.subTest(gallery):
                with self.assertRaises(photo_list.PhotoListError):
                    photo_list.reorder(gallery, [], site_root=self.site)
                with self.assertRaises(photo_list.PhotoListError):
                    photo_list.check_gallery(gallery, site_root=self.site)

    def test_accepts_galleries_with_a_photo_list(self) -> None:
        photo_list.check_gallery("munich", site_root=self.site)


class AddTest(PhotoListTestCase):
    def test_keeps_table_marks_on_existing_photos(self) -> None:
        self.write_photos([TRAM, {**GARDEN, "table": False}, RIVER])

        photo_list.add("munich", [{"full": "A100_med.jpg", "grid": "A100_med_q80.jpg", "width": 1, "height": 1}],
                       site_root=self.site)

        self.assertEqual(self.saved_photos()[2], {**GARDEN, "table": False})
        self.assertEqual(list(self.saved_photos()[2])[-1], "table")

    def test_puts_new_photos_on_top_in_filename_order(self) -> None:
        new = [
            {"full": "L2000_med.jpg", "grid": "L2000_med_q80.jpg", "width": 1733, "height": 1153},
            {"full": "A100_med.jpg", "grid": "A100_med_q80.jpg", "width": 1153, "height": 1733},
            {"full": "B7_med.JPG", "grid": "B7_med_q80.JPG", "width": 1414, "height": 1414},
        ]

        result = photo_list.add("munich", new, site_root=self.site)

        self.assertEqual(
            [photo["full"] for photo in self.saved_photos()],
            ["A100_med.jpg", "B7_med.JPG", "L2000_med.jpg", "L1000213_med.jpg", "DSC0042_med.JPG", "L1009_med.jpg"],
        )
        self.assertEqual([photo["full"] for photo in result.added], ["A100_med.jpg", "B7_med.JPG", "L2000_med.jpg"])
        self.assertEqual(result.skipped, [])

    def test_skips_duplicates_without_changing_existing_entries_including_their_captions(self) -> None:
        new = [
            {"full": "L1000213_med.jpg", "grid": "L1000213_med_q80.jpg", "width": 10, "height": 20, "title": "Replaced"},
            {"full": "DSC0042_med.jpg", "grid": "DSC0042_med_q80.jpg", "width": 10, "height": 20, "title": "Replaced"},
            {"full": "A100_med.jpg", "grid": "A100_med_q80.jpg", "width": 1153, "height": 1733},
        ]

        result = photo_list.add("munich", new, site_root=self.site)

        self.assertEqual(self.saved_photos()[1:], [TRAM, GARDEN, RIVER])
        self.assertEqual([photo["full"] for photo in result.added], ["A100_med.jpg"])
        self.assertEqual(
            result.skipped,
            [
                photo_list.Skipped("DSC0042_med.jpg", "DSC0042_med.jpg is already in the photo list"),
                photo_list.Skipped("L1000213_med.jpg", "L1000213_med.jpg is already in the photo list"),
            ],
        )

    def test_adds_a_photo_selected_twice_only_once(self) -> None:
        photo = {"full": "A100_med.jpg", "grid": "A100_med_q80.jpg", "width": 1153, "height": 1733}

        result = photo_list.add("munich", [photo, dict(photo)], site_root=self.site)

        self.assertEqual([photo["full"] for photo in self.saved_photos()].count("A100_med.jpg"), 1)
        self.assertEqual(
            result.skipped, [photo_list.Skipped("A100_med.jpg", "another selected photo is also named A100_med.jpg")]
        )

    def test_skipping_every_photo_leaves_the_file_byte_identical(self) -> None:
        before = self.list_file.read_bytes()

        result = photo_list.add("munich", [dict(TRAM, title="Replaced")], site_root=self.site)

        self.assertEqual(self.list_file.read_bytes(), before)
        self.assertEqual(result.added, [])

    def test_writes_every_field_keeping_extension_case_and_captions(self) -> None:
        new = [
            {"full": "B7_med.JPG", "grid": "B7_med_q80.JPG", "width": 1414, "height": 1415, "title": "Isar, März"},
            {"full": "C8_med.jpg", "grid": "C8_med_q80.jpg", "width": 1733, "height": 1153},
        ]

        photo_list.add("munich", new, site_root=self.site)

        self.assertEqual(
            self.saved_photos()[:2],
            [
                {"full": "B7_med.JPG", "grid": "B7_med_q80.JPG", "width": 1414, "height": 1415, "title": "Isar, März", "alt": ""},
                {"full": "C8_med.jpg", "grid": "C8_med_q80.jpg", "width": 1733, "height": 1153, "title": "", "alt": ""},
            ],
        )

    def test_stores_empty_captions_as_no_caption(self) -> None:
        captions = {"A1_med.jpg": "", "A2_med.jpg": "   ", "A3_med.jpg": None, "A4_med.jpg": "  Tram  "}
        new = [
            {"full": full, "grid": full.replace("_med", "_med_q80"), "width": 1, "height": 1, "title": title}
            for full, title in captions.items()
        ]

        photo_list.add("munich", new, site_root=self.site)

        self.assertEqual([photo["title"] for photo in self.saved_photos()[:4]], ["", "", "", "Tram"])

    def test_tells_which_photos_add_would_skip_before_they_are_resized(self) -> None:
        reasons = photo_list.skip_reasons(
            "munich",
            ["A100_med.jpg", "dsc0042_med.JPG", "L1000213_med.jpg", "a100_med.JPG", "B7_med.jpg"],
            site_root=self.site,
        )

        self.assertEqual(
            reasons,
            [
                None,
                "dsc0042_med.JPG is already in the photo list",
                "L1000213_med.jpg is already in the photo list",
                "another selected photo is also named a100_med.JPG",
                None,
            ],
        )

    def test_skip_reasons_match_what_add_skips(self) -> None:
        names = ["L1000213_med.jpg", "A100_med.jpg", "a100_med.jpg"]
        new = [{"full": name, "grid": name, "width": 1, "height": 1} for name in names]

        reasons = photo_list.skip_reasons("munich", names, site_root=self.site)
        result = photo_list.add("munich", new, site_root=self.site)

        self.assertEqual(
            sorted(skipped.reason for skipped in result.skipped), sorted(reason for reason in reasons if reason)
        )

    def test_keeps_film_and_format_after_the_other_fields(self) -> None:
        new = [{"full": "A1_med.jpg", "grid": "A1_med_q80.jpg", "width": 1733, "height": 1153,
                "format": "120", "film": "Kodak Portra 160"}]

        photo_list.add("munich", new, site_root=self.site)

        self.assertEqual(
            list(self.saved_photos()[0].items()),
            [("full", "A1_med.jpg"), ("grid", "A1_med_q80.jpg"), ("width", 1733), ("height", 1153),
             ("title", ""), ("alt", ""), ("film", "Kodak Portra 160"), ("format", "120")],
        )

    def test_writes_a_date_right_after_the_title_and_none_when_blank(self) -> None:
        photo = {"grid": "A_q80.jpg", "width": 1, "height": 1}

        photo_list.add(
            "munich", [dict(photo, full="A1_med.jpg", date=" 2026-08 "), dict(photo, full="A2_med.jpg", date=" ")],
            site_root=self.site,
        )

        dated, undated = self.saved_photos()[:2]
        self.assertEqual(dated["date"], "2026-08")
        self.assertEqual(list(dated), ["full", "grid", "width", "height", "title", "date", "alt"])
        self.assertNotIn("date", undated)

    def test_writes_thumb_right_after_grid(self) -> None:
        new = [{"full": "A1_med.jpg", "grid": "A1_med_q80.jpg", "thumb": "A1_thumb.jpg", "width": 1733,
                "height": 1153, "film": "Kodak Portra 160", "format": "35mm"}]

        photo_list.add("munich", new, site_root=self.site)

        self.assertEqual(
            list(self.saved_photos()[0].items()),
            [("full", "A1_med.jpg"), ("grid", "A1_med_q80.jpg"), ("thumb", "A1_thumb.jpg"), ("width", 1733),
             ("height", 1153), ("title", ""), ("alt", ""), ("film", "Kodak Portra 160"), ("format", "35mm")],
        )

    def test_writes_no_thumb_when_the_new_photo_has_none(self) -> None:
        new = [{"full": "A1_med.jpg", "grid": "A1_med_q80.jpg", "width": 1, "height": 1}]

        photo_list.add("munich", new, site_root=self.site)

        self.assertNotIn("thumb", self.saved_photos()[0])

    def test_writes_no_film_or_format_when_they_are_missing_or_blank(self) -> None:
        new = [
            {"full": "A1_med.jpg", "grid": "A1_med_q80.jpg", "width": 1, "height": 1},
            {"full": "A2_med.jpg", "grid": "A2_med_q80.jpg", "width": 1, "height": 1, "film": "", "format": ""},
            {"full": "A3_med.jpg", "grid": "A3_med_q80.jpg", "width": 1, "height": 1, "film": "  ", "format": None},
        ]

        photo_list.add("munich", new, site_root=self.site)

        for photo in self.saved_photos()[:3]:
            with self.subTest(photo["full"]):
                self.assertNotIn("film", photo)
                self.assertNotIn("format", photo)

    def test_refuses_a_format_other_than_35mm_or_120(self) -> None:
        before = self.saved_photos()
        new = [{"full": "A1_med.jpg", "grid": "A1_med_q80.jpg", "width": 1, "height": 1,
                "film": "Kodak Portra 160", "format": "35 mm"}]

        with self.assertRaisesRegex(photo_list.PhotoListError, "A1_med.jpg: '35 mm'"):
            photo_list.add("munich", new, site_root=self.site)

        self.assertEqual(self.saved_photos(), before)

    def test_rejects_galleries_without_a_photo_list(self) -> None:
        (self.site / "clients").mkdir()
        (self.site / "clients" / "index.html").write_text("---\nlayout: client\n---\n", encoding="utf-8")
        photo = {"full": "A100_med.jpg", "grid": "A100_med_q80.jpg", "width": 1153, "height": 1733}
        for gallery in ("berlin", "clients", "client-gallery", ""):
            with self.subTest(gallery):
                with self.assertRaises(photo_list.PhotoListError):
                    photo_list.add(gallery, [photo], site_root=self.site)


if __name__ == "__main__":
    unittest.main()
