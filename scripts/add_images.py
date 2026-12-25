#!/usr/bin/env python3
"""Add photos to the top of a portfolio gallery.

Run from the repo root:
    python3 scripts/add_images.py <gallery> [--from <folder>]
    python3 scripts/add_images.py <gallery> <photo.jpg> [<photo.jpg> ...]

Without photo paths, a Finder picker opens (starting in --from if given).
Each new photo is resized with resize-images into <gallery>/images/ as
<stem>_med (2 MP, quality 100), <stem>_med_q80 (2 MP, quality 80) and
<stem>_thumb (0.24 MP, quality 75) and put at the top of
_data/photos/<gallery>.json. If you choose to set titles, each new photo
opens in Quick Look while you type its title; an empty answer leaves it
without one. An optional film stock from _data/films.json (and whether it was 120 film) and an
optional date are saved on every new photo; Enter skips them. Photos already in
the list are skipped. The originals are never changed and nothing is committed
to git.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

import photo_list

JPEG_EXTENSIONS = {".jpg", ".jpeg"}
FULL_SUFFIX = "_med"
GRID_SUFFIX = "_med_q80"
THUMB_SUFFIX = "_thumb"
VARIANTS = ((FULL_SUFFIX, "2", 100), (GRID_SUFFIX, "2", 80), (THUMB_SUFFIX, "0.24", 75))
REQUIRED_RESIZE_FLAGS = ("--quality", "--output-directory")
TOOLBOX_HINT = (
    "Install the new image-processing toolbox with pipx so that it replaces the old "
    "resize-images on your PATH (see 'Managing galleries' in the README)."
)
PICKER_SCRIPT = """
on run argv
    set pickerPrompt to "Choose JPEGs to add to " & item 1 of argv
    if (count of argv) > 1 then
        set picked to choose file with prompt pickerPrompt of type {"public.jpeg"} default location (POSIX file (item 2 of argv)) with multiple selections allowed
    else
        set picked to choose file with prompt pickerPrompt of type {"public.jpeg"} with multiple selections allowed
    end if
    set paths to ""
    repeat with chosenFile in picked
        set paths to paths & POSIX path of chosenFile & linefeed
    end repeat
    return paths
end run
"""


class AddImagesError(Exception):
    pass


def check_resize_images() -> None:
    try:
        result = subprocess.run(["resize-images", "--help"], capture_output=True, text=True)
    except FileNotFoundError:
        raise AddImagesError("resize-images is not on your PATH. " + TOOLBOX_HINT) from None
    missing = [flag for flag in REQUIRED_RESIZE_FLAGS if flag not in result.stdout]
    if missing:
        raise AddImagesError(
            "The resize-images on your PATH is an old version without " + " and ".join(missing) + ". " + TOOLBOX_HINT
        )
    if result.returncode != 0:
        raise AddImagesError(
            f"resize-images --help failed with exit code {result.returncode}: {result.stderr.strip()}"
        )


def macos_tool_missing(tool: str) -> AddImagesError:
    return AddImagesError(f"{tool} is not on your PATH. It comes with macOS; add_images.py only runs on a Mac.")


def pick_photos(gallery: str, start_folder: Path | None) -> list[Path]:
    arguments = [gallery] + ([str(start_folder.resolve())] if start_folder else [])
    try:
        result = subprocess.run(["osascript", "-", *arguments], input=PICKER_SCRIPT, capture_output=True, text=True)
    except FileNotFoundError:
        raise macos_tool_missing("osascript") from None
    if result.returncode != 0:
        if "-128" in result.stderr:
            return []
        raise AddImagesError("The Finder picker failed: " + result.stderr.strip())
    return [Path(line) for line in result.stdout.splitlines() if line]


def check_photos(paths: list[Path]) -> None:
    for path in paths:
        if not path.is_file():
            raise AddImagesError(f"{path} is not a file")
        if path.suffix.lower() not in JPEG_EXTENSIONS:
            raise AddImagesError(f"{path} is not a JPEG")


def variant_name(original: Path, suffix: str) -> str:
    return f"{original.stem}{suffix}{original.suffix}"


def resize(originals: list[Path], images_folder: Path) -> None:
    for suffix, megapixels, quality in VARIANTS:
        result = subprocess.run(
            [
                "resize-images",
                "--target-mp", megapixels,
                "--quality", str(quality),
                "--suffix", suffix,
                "--output-directory", str(images_folder),
                *[str(path) for path in originals],
            ]
        )
        if result.returncode != 0:
            raise AddImagesError(f"resize-images failed for the {suffix} images; the photo list was not changed")


def image_size(image: Path) -> tuple[int, int]:
    try:
        result = subprocess.run(
            ["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(image)], capture_output=True, text=True
        )
    except FileNotFoundError:
        raise macos_tool_missing("sips") from None
    values = dict(line.strip().split(": ", 1) for line in result.stdout.splitlines() if line.startswith("  "))
    try:
        return int(values["pixelWidth"]), int(values["pixelHeight"])
    except (KeyError, ValueError):
        raise AddImagesError(f"sips could not read the size of {image}") from None


def new_photo(original: Path, images_folder: Path) -> dict:
    full = variant_name(original, FULL_SUFFIX)
    width, height = image_size(images_folder / full)
    return {
        "full": full,
        "grid": variant_name(original, GRID_SUFFIX),
        "thumb": variant_name(original, THUMB_SUFFIX),
        "width": width,
        "height": height,
    }


def ask_film() -> dict:
    stocks = photo_list.film_stocks()
    print("Film stocks:")
    for number, stock in enumerate(stocks, start=1):
        print(f"  {number}  {stock}")
    film = ask_film_stock(stocks)
    if not film:
        return {}
    is_120 = input("Shot on 120 film? [y/N] ").strip().lower() in ("y", "yes")
    return {"film": film, "format": "120" if is_120 else "35mm"}


def ask_film_stock(stocks: list[str]) -> str | None:
    while True:
        answer = input(f"Film stock for these photos, 1 to {len(stocks)} (Enter for none): ").strip()
        if not answer:
            return None
        if answer.isdecimal() and 1 <= int(answer) <= len(stocks):
            return stocks[int(answer) - 1]
        print(f"{answer!r} is not a film stock in the list; add new ones to _data/films.json")


def ask_date() -> dict:
    while True:
        answer = input("Date for these photos, e.g. 2026, 2026-08 or 2026-08-12 (Enter for none): ").strip()
        if not answer:
            return {}
        try:
            return {"date": photo_list.parse_date(answer)}
        except photo_list.PhotoListError as error:
            print(error)


def wants_titles() -> bool:
    return input("Set titles for the new photos? [y/N] ").strip().lower() in ("y", "yes")


def ask_title(image: Path) -> str:
    try:
        preview = subprocess.Popen(
            ["qlmanage", "-p", str(image)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
    except FileNotFoundError:
        raise macos_tool_missing("qlmanage") from None
    try:
        return input(f"Title for {image.name} (Enter for none): ")
    finally:
        preview.terminate()
        preview.wait()


def add_titles(photos: list[dict], images_folder: Path) -> None:
    for photo in sorted(photos, key=lambda photo: photo["full"]):
        photo["title"] = ask_title(images_folder / photo["full"])


def add_images(gallery: str, originals: list[Path]) -> None:
    images_folder = photo_list.REPO_ROOT / gallery / "images"
    reasons = photo_list.skip_reasons(gallery, [variant_name(path, FULL_SUFFIX) for path in originals])
    for original, reason in zip(originals, reasons):
        if reason:
            print(f"skipped  {original.name}: {reason}")
    new = {variant_name(path, FULL_SUFFIX): path for path, reason in zip(originals, reasons) if reason is None}
    if not new:
        return
    batch_fields = {**ask_film(), **ask_date()}
    resize(list(new.values()), images_folder)
    photos = [dict(new_photo(path, images_folder), **batch_fields) for path in new.values()]
    if wants_titles():
        add_titles(photos, images_folder)
    result = photo_list.add(gallery, photos)
    for skipped in result.skipped:
        print(f"skipped  {new[skipped.full].name}: {skipped.reason}")
    for photo in result.added:
        print(f"added    {new[photo['full']].name} as {gallery}/images/{photo['full']}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Add photos to the top of a portfolio gallery.")
    parser.add_argument("gallery", help="gallery slug, e.g. munich")
    parser.add_argument("photos", nargs="*", type=Path, help="JPEGs to add; without them a Finder picker opens")
    parser.add_argument("--from", dest="start_folder", type=Path, help="folder the Finder picker starts in")
    args = parser.parse_args()
    try:
        photo_list.check_gallery(args.gallery)
    except photo_list.PhotoListError as error:
        parser.error(str(error))

    try:
        check_resize_images()
        originals = args.photos or pick_photos(args.gallery, args.start_folder)
        if not originals:
            print("No photos selected.")
            return 0
        check_photos(originals)
        add_images(args.gallery, originals)
    except (photo_list.PhotoListError, AddImagesError) as error:
        print(error, file=sys.stderr)
        return 1
    except (EOFError, KeyboardInterrupt):
        print("\nCancelled: the photo list was not changed. Resized images already written stay in the gallery's"
              " images folder; delete them or run the add again.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
