import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "delete_unreferenced_images.py"


def write(path: Path, text: str = "") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


class SiteScanTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name)
        self.site = self.repo / "_site"

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def listed_for_deletion(self, target: str) -> set[str]:
        result = subprocess.run(
            [sys.executable, str(SCRIPT), "--root", str(self.repo), "--site", "_site", "--target", target],
            capture_output=True,
            text=True,
            check=True,
        )
        return {line.removeprefix("DELETE: ") for line in result.stdout.splitlines() if line.startswith("DELETE: ")}

    def add_image(self, name: str) -> None:
        write(self.repo / "img" / name)

    def test_images_used_only_from_css_or_js_are_kept(self) -> None:
        for name in ("page.jpg", "css-url.jpg", "css-quoted.png", "js-script-relative.png", "js-page-relative.png", "unused.jpg"):
            self.add_image(name)
        write(self.site / "gallery" / "index.html", '<img src="../img/page.jpg">')
        write(
            self.site / "css" / "site.css",
            ".a { background: url(../img/css-url.jpg); }\n"
            '.b { background-image: url( "/img/css-quoted.png?v=1" ); }\n'
            '.c { background: url("data:image/png;base64,AAAA"); }\n',
        )
        write(
            self.site / "js" / "site.js",
            'image.src = "../img/js-script-relative.png";\n'
            "const placeholder = 'img/js-page-relative.png';\n",
        )

        self.assertEqual(self.listed_for_deletion("img"), {"img/unused.jpg"})

    def test_external_urls_in_css_and_js_are_ignored(self) -> None:
        self.add_image("unused.jpg")
        write(self.site / "index.html", "<p></p>")
        write(self.site / "css" / "site.css", '@import url("https://example.com/img/unused.jpg");\n')
        write(self.site / "js" / "site.js", 'fetch("https://example.com/img/unused.jpg");\n')

        self.assertEqual(self.listed_for_deletion("img"), {"img/unused.jpg"})


if __name__ == "__main__":
    unittest.main()
