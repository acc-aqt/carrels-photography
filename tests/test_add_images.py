import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import add_images


class FilmPromptTest(unittest.TestCase):
    def answer(self, *answers: str) -> tuple[dict, list[str]]:
        with mock.patch("builtins.input", side_effect=answers) as prompt:
            fields = add_images.ask_film()
        return fields, [call.args[0] for call in prompt.call_args_list]

    def test_a_blank_film_stock_leaves_both_fields_out_and_asks_nothing_else(self) -> None:
        for blank in ("", "   "):
            with self.subTest(repr(blank)):
                fields, prompts = self.answer(blank)

                self.assertEqual(fields, {})
                self.assertEqual(len(prompts), 1)

    def test_a_film_stock_marks_the_batch_as_35mm_by_default(self) -> None:
        for answer in ("", "n", "no"):
            with self.subTest(repr(answer)):
                fields, _ = self.answer("  Kodak Portra 160 ", answer)

                self.assertEqual(fields, {"film": "Kodak Portra 160", "format": "35mm"})

    def test_a_film_stock_can_mark_the_batch_as_120(self) -> None:
        for answer in ("y", "Yes"):
            with self.subTest(answer):
                fields, _ = self.answer("Ilford HP5+", answer)

                self.assertEqual(fields, {"film": "Ilford HP5+", "format": "120"})


if __name__ == "__main__":
    unittest.main()
