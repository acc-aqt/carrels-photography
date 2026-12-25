import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import add_images


STOCKS = ["Kodak Portra 160", "Ilford HP5+"]


class FilmPromptTest(unittest.TestCase):
    def answer(self, *answers: str) -> tuple[dict, list[str]]:
        with mock.patch("builtins.input", side_effect=answers) as prompt, mock.patch("builtins.print") as output, \
                mock.patch.object(add_images.photo_list, "film_stocks", return_value=STOCKS):
            fields = add_images.ask_film()
        self.printed = [call.args[0] for call in output.call_args_list]
        return fields, [call.args[0] for call in prompt.call_args_list]

    def test_lists_the_film_stocks_by_number(self) -> None:
        self.answer("")

        self.assertEqual(self.printed[1:], ["  1  Kodak Portra 160", "  2  Ilford HP5+"])

    def test_asks_again_until_the_answer_is_a_listed_number(self) -> None:
        fields, prompts = self.answer("Kodak Portra 160", "0", "3", "2", "")

        self.assertEqual(fields, {"film": "Ilford HP5+", "format": "35mm"})
        self.assertEqual(len(prompts), 5)

    def test_a_blank_film_stock_leaves_both_fields_out_and_asks_nothing_else(self) -> None:
        for blank in ("", "   "):
            with self.subTest(repr(blank)):
                fields, prompts = self.answer(blank)

                self.assertEqual(fields, {})
                self.assertEqual(len(prompts), 1)

    def test_a_film_stock_marks_the_batch_as_35mm_by_default(self) -> None:
        for answer in ("", "n", "no"):
            with self.subTest(repr(answer)):
                fields, _ = self.answer(" 1 ", answer)

                self.assertEqual(fields, {"film": "Kodak Portra 160", "format": "35mm"})

    def test_a_film_stock_can_mark_the_batch_as_120(self) -> None:
        for answer in ("y", "Yes"):
            with self.subTest(answer):
                fields, _ = self.answer("2", answer)

                self.assertEqual(fields, {"film": "Ilford HP5+", "format": "120"})


class DatePromptTest(unittest.TestCase):
    def test_a_blank_date_leaves_the_field_out(self) -> None:
        with mock.patch("builtins.input", side_effect=["  "]):
            self.assertEqual(add_images.ask_date(), {})

    def test_asks_again_until_the_date_is_valid(self) -> None:
        with mock.patch("builtins.input", side_effect=["08/2026", "2026-13", " 2026-08 "]), mock.patch("builtins.print") as output:
            self.assertEqual(add_images.ask_date(), {"date": "2026-08"})

        self.assertEqual(output.call_count, 2)


class ResizeTest(unittest.TestCase):
    def test_writes_full_grid_and_thumb_variants(self) -> None:
        with mock.patch("subprocess.run", return_value=mock.Mock(returncode=0)) as run:
            add_images.resize([Path("/photos/L1.jpg")], Path("/repo/munich/images"))

        variants = []
        for call in run.call_args_list:
            command = call.args[0]
            option = lambda flag: command[command.index(flag) + 1]
            variants.append((option("--suffix"), option("--target-mp"), option("--quality")))
        self.assertEqual(variants, [("_med", "2", "100"), ("_med_q80", "2", "80"), ("_thumb", "0.24", "75")])


class NewPhotoTest(unittest.TestCase):
    def test_names_the_thumb_after_the_original(self) -> None:
        with mock.patch.object(add_images, "image_size", return_value=(1733, 1153)):
            photo = add_images.new_photo(Path("/photos/L1000213.JPG"), Path("/repo/munich/images"))

        self.assertEqual(
            photo,
            {"full": "L1000213_med.JPG", "grid": "L1000213_med_q80.JPG", "thumb": "L1000213_thumb.JPG",
             "width": 1733, "height": 1153},
        )


if __name__ == "__main__":
    unittest.main()
