#!/usr/bin/env python3
"""Convert a hand-written gallery page to the Jekyll gallery layout.

One-off migration, run from the repo root:
    python3 extract_gallery.py <slug>

Reads <slug>/index.html, writes its photo list to _data/photos/<slug>.json and
replaces the page with front matter only (layout, title, description). A page
without a heading gets no title or description, so none is shown; add a
description to its front matter by hand (it becomes the meta description).
"""

from __future__ import annotations

import argparse
import json
from html.parser import HTMLParser
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent
PHOTO_KEYS = ("full", "grid", "width", "height", "title", "alt")
IMAGE_FOLDER = "images/"


class GalleryPageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.photos: list[dict] = []
        self.heading = ""
        self.description = ""
        self._chrome_depth = 0
        self._open_link: dict | None = None
        self._text_target: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = {name: value or "" for name, value in attrs}
        if tag in ("header", "footer"):
            self._chrome_depth += 1
        elif self._chrome_depth:
            return
        elif tag == "h1" and not self.heading:
            self._text_target = "heading"
        elif tag == "p" and self.heading and not self.description and not self.photos:
            self._text_target = "description"
        elif tag == "a":
            self._open_link = attributes
        elif tag == "img" and self._open_link is not None:
            self.photos.append(
                {
                    "full": image_file_name(self._open_link["href"]),
                    "grid": image_file_name(attributes.get("data-src") or attributes["src"]),
                    "width": int(attributes["width"]),
                    "height": int(attributes["height"]),
                    "title": self._open_link.get("data-title", ""),
                    "alt": attributes.get("alt", ""),
                }
            )

    def handle_endtag(self, tag: str) -> None:
        if tag in ("header", "footer"):
            self._chrome_depth -= 1
        elif tag == "a":
            self._open_link = None
        elif tag in ("h1", "p"):
            self._text_target = None

    def handle_data(self, data: str) -> None:
        if self._text_target:
            current = getattr(self, self._text_target)
            setattr(self, self._text_target, " ".join(f"{current} {data}".split()))


def image_file_name(url: str) -> str:
    if not url.startswith(IMAGE_FOLDER) or "/" in url[len(IMAGE_FOLDER):]:
        raise SystemExit(f"Photo outside the gallery's images folder: {url}")
    return url[len(IMAGE_FOLDER):]


def front_matter_string(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def front_matter(title: str, description: str) -> str:
    lines = ["---", "layout: gallery"]
    if title:
        lines.append(f"title: {front_matter_string(title)}")
    if description:
        lines.append(f"description: {front_matter_string(description)}")
    lines.append("---")
    return "\n".join(lines) + "\n"


def convert(slug: str) -> int:
    page = REPO_ROOT / slug / "index.html"
    source = page.read_text(encoding="utf-8")
    if source.startswith("---"):
        raise SystemExit(f"{page} already has front matter; it was converted before.")

    parser = GalleryPageParser()
    parser.feed(source)
    if not parser.photos:
        raise SystemExit(f"No photos found in {page}")

    photo_list = REPO_ROOT / "_data" / "photos" / f"{slug}.json"
    photo_list.parent.mkdir(parents=True, exist_ok=True)
    photos = [{key: photo[key] for key in PHOTO_KEYS} for photo in parser.photos]
    photo_list.write_text(json.dumps(photos, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    page.write_text(front_matter(parser.heading, parser.description), encoding="utf-8")
    return len(photos)


def main() -> None:
    arg_parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    arg_parser.add_argument("slug", help="Gallery folder name, e.g. munich")
    args = arg_parser.parse_args()
    count = convert(args.slug)
    print(f"{args.slug}: {count} photos written to _data/photos/{args.slug}.json")


if __name__ == "__main__":
    main()
