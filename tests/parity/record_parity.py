"""Record the gallery parity reference from the current hand-written gallery pages.

One-off: run from the repo root before any gallery is converted to Jekyll data.
    python3 tests/parity/record_parity.py
The committed output (tests/parity/galleries.json) then defines each gallery's content.
"""

import json
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin

REPO_ROOT = Path(__file__).resolve().parents[2]
OUTPUT = Path(__file__).resolve().parent / "galleries.json"


class GalleryPhotoParser(HTMLParser):
    def __init__(self, page_path):
        super().__init__()
        self.page_path = page_path
        self.photos = []
        self.header_footer_depth = 0
        self.open_link = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ("header", "footer"):
            self.header_footer_depth += 1
        elif self.header_footer_depth:
            return
        elif tag == "a":
            self.open_link = attrs
        elif tag == "img" and self.open_link is not None:
            self.photos.append(
                {
                    "grid": self.site_path(attrs.get("data-src") or attrs["src"]),
                    "full": self.site_path(self.open_link["href"]),
                    "width": int(attrs["width"]),
                    "height": int(attrs["height"]),
                    "title": self.open_link.get("data-title") or "",
                }
            )

    def handle_endtag(self, tag):
        if tag in ("header", "footer"):
            self.header_footer_depth -= 1
        elif tag == "a":
            self.open_link = None

    def site_path(self, url):
        return unquote(urljoin(self.page_path, url))


def public_gallery_slugs():
    portfolio = json.loads((REPO_ROOT / "_data" / "portfolio.json").read_text(encoding="utf-8"))
    return [gallery["slug"] for gallery in portfolio["galleries"] if gallery["menu"]]


def record():
    reference = {}
    for slug in public_gallery_slugs():
        parser = GalleryPhotoParser(f"/{slug}/")
        parser.feed((REPO_ROOT / slug / "index.html").read_text(encoding="utf-8"))
        reference[slug] = parser.photos
    OUTPUT.write_text(json.dumps(reference, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return reference


if __name__ == "__main__":
    for slug, photos in record().items():
        captioned = sum(1 for photo in photos if photo["title"])
        print(f"{slug}: {len(photos)} photos, {captioned} captioned")
