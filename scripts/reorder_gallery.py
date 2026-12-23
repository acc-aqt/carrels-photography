#!/usr/bin/env python3
"""Reorder a portfolio gallery and edit its photo titles and dates in the browser.

Run from the repo root:
    python3 scripts/reorder_gallery.py <gallery> [--port 4300] [--no-browser]

Builds the site with Jekyll into _site/, serves it on 127.0.0.1 and opens the
gallery page with an edit layer injected into the served page only. Save writes
the new order, table choice, titles and dates to _data/photos/<gallery>.json and
rebuilds the site. Nothing is committed to git. Stop with Ctrl+C.
"""

from __future__ import annotations

import argparse
import json
import secrets
import subprocess
import sys
import threading
import webbrowser
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import photo_list
from photo_list import REPO_ROOT

SITE_DIR = REPO_ROOT / "_site"
SCRIPTS_DIR = Path(__file__).resolve().parent
EDIT_LAYER_SCRIPT = SCRIPTS_DIR / "reorder_gallery.js"
EDIT_LAYER_STYLE = SCRIPTS_DIR / "reorder_gallery.css"
SAVE_PATH = "/__reorder__/save"
MAX_SAVE_BYTES = 1_000_000
SAVE_BODY_SHAPE = 'The request body must be {"order": [full image names], "offTable": [full image names], "titles": {full image name: title}, "dates": {full image name: date}}'


def build_site() -> None:
    result = subprocess.run(
        ["bundle", "exec", "jekyll", "build", "--quiet", "--destination", str(SITE_DIR)],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise RuntimeError("Jekyll build failed:\n" + result.stderr + result.stdout)


def edit_layer(gallery: str, token: str) -> str:
    photos = photo_list.load(photo_list.photo_list_path(gallery))
    config = {
        "token": token,
        "saveUrl": SAVE_PATH,
        "photos": [photo["full"] for photo in photos],
        "offTable": photo_list.off_table(photos),
        "titles": {photo["full"]: photo.get("title") or "" for photo in photos},
        "dates": {photo["full"]: photo.get("date") or "" for photo in photos},
    }
    config_json = json.dumps(config, ensure_ascii=False).replace("</", "<\\/")
    return (
        f"<style>{EDIT_LAYER_STYLE.read_text(encoding='utf-8')}</style>\n"
        f"<script>window.REORDER_GALLERY = {config_json};</script>\n"
        f"<script>{EDIT_LAYER_SCRIPT.read_text(encoding='utf-8')}</script>\n"
    )


def inject(page: str, layer: str) -> str:
    position = page.rfind("</body>")
    if position == -1:
        raise RuntimeError("The gallery page has no </body> to inject the edit layer into")
    return page[:position] + layer + page[position:]


def parse_save_body(raw: bytes) -> tuple[list[str], list[str], dict[str, str], dict[str, str]]:
    """The photo order, the photos left off the table, the titles and the dates that the edit layer sends on Save."""
    try:
        body = json.loads(raw)
    except json.JSONDecodeError as error:
        raise ValueError(f"The request body is not JSON: {error}") from error
    if not isinstance(body, dict):
        raise ValueError(SAVE_BODY_SHAPE)
    return (
        require_names(body, "order"),
        require_names(body, "offTable"),
        require_texts(body, "titles"),
        require_texts(body, "dates"),
    )


def require_names(body: dict, key: str) -> list[str]:
    names = body.get(key)
    if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
        raise ValueError(f"{key!r} must be a list of full image names. {SAVE_BODY_SHAPE}")
    return names


def require_texts(body: dict, key: str) -> dict[str, str]:
    texts = body.get(key)
    if not isinstance(texts, dict) or not all(isinstance(text, str) for text in texts.values()):
        raise ValueError(f"{key!r} must give each full image name a text. {SAVE_BODY_SHAPE}")
    return texts


class ReorderHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, gallery: str, token: str, lock: threading.Lock, **kwargs) -> None:
        self.gallery = gallery
        self.token = token
        self.lock = lock
        super().__init__(*args, directory=str(SITE_DIR), **kwargs)

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == f"/{self.gallery}":
            self.redirect(f"/{self.gallery}/")
        elif path in (f"/{self.gallery}/", f"/{self.gallery}/index.html"):
            self.send_gallery_page()
        else:
            super().do_GET()

    def do_POST(self) -> None:
        if self.path != SAVE_PATH:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown address"})
            return
        if self.headers.get("X-Reorder-Token") != self.token:
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Missing or wrong reorder token"})
            return
        try:
            order, off_table, titles, dates = self.read_save()
        except ValueError as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return
        with self.lock:
            try:
                photo_list.reorder(self.gallery, order, off_table=off_table, titles=titles, dates=dates)
            except photo_list.PhotoListError as error:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
                return
            try:
                build_site()
            except (RuntimeError, OSError) as error:
                self.send_json(
                    HTTPStatus.INTERNAL_SERVER_ERROR, {"saved": len(order), "error": f"The rebuild failed: {error}"}
                )
                return
        print(
            f"Saved the order, table choice, titles and dates of {len(order)} photos to "
            f"{photo_list.photo_list_path(self.gallery)}",
            flush=True,
        )
        self.send_json(HTTPStatus.OK, {"saved": len(order)})

    def read_save(self) -> tuple[list[str], list[str], dict[str, str], dict[str, str]]:
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_SAVE_BYTES:
            raise ValueError("The request body is empty or too large")
        return parse_save_body(self.rfile.read(length))

    def send_gallery_page(self) -> None:
        page = (SITE_DIR / self.gallery / "index.html").read_text(encoding="utf-8")
        body = inject(page, edit_layer(self.gallery, self.token)).encode("utf-8")
        self.send_body(HTTPStatus.OK, "text/html; charset=utf-8", body)

    def send_json(self, status: HTTPStatus, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_body(status, "application/json; charset=utf-8", body)

    def send_body(self, status: HTTPStatus, content_type: str, body: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def redirect(self, location: str) -> None:
        self.send_response(HTTPStatus.MOVED_PERMANENTLY)
        self.send_header("Location", location)
        self.end_headers()

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format: str, *args) -> None:
        pass


def main() -> int:
    parser = argparse.ArgumentParser(description="Reorder a portfolio gallery and edit its photo titles and dates in the browser.")
    parser.add_argument("gallery", help="gallery slug, e.g. munich")
    parser.add_argument("--port", type=int, default=4300, help="local port to serve on (default 4300)")
    parser.add_argument("--no-browser", action="store_true", help="don't open the browser")
    args = parser.parse_args()

    try:
        photo_list.check_gallery(args.gallery)
    except photo_list.PhotoListError as error:
        parser.error(str(error))

    print("Building the site with Jekyll ...", flush=True)
    try:
        build_site()
    except (RuntimeError, FileNotFoundError) as error:
        print(error, file=sys.stderr)
        return 1

    handler = partial(ReorderHandler, gallery=args.gallery, token=secrets.token_urlsafe(16), lock=threading.Lock())
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    url = f"http://127.0.0.1:{args.port}/{args.gallery}/"
    print(f"Reorder mode for {args.gallery}: {url}\nPress Ctrl+C to stop.", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
