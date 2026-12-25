"""Read and write a portfolio gallery's photo list, _data/photos/<slug>.json.

Every operation resolves the gallery to its photo list, changes the list in
memory and saves it through save(), which refuses to drop any photo.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from dataclasses import dataclass
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
FILM_KEYS = ("film", "format")
FILM_FORMATS = ("35mm", "120")
IMAGE_KEYS = ("full", "grid", "thumb")
TABLE_KEY = "table"
DATE_KEY = "date"
PHOTO_KEYS = IMAGE_KEYS + ("width", "height", "title", DATE_KEY, "alt") + FILM_KEYS + (TABLE_KEY,)


class PhotoListError(Exception):
    pass


@dataclass
class Skipped:
    full: str
    reason: str


@dataclass
class AddResult:
    added: list[dict]
    skipped: list[Skipped]


def check_gallery(gallery: str, site_root: Path = REPO_ROOT) -> None:
    photo_list_path(gallery, site_root)


def film_stocks(site_root: Path = REPO_ROOT) -> list[str]:
    """The names a photo's film may have, from _data/films.json."""
    return [stock["name"] for stock in load(Path(site_root) / "_data" / "films.json")]


def photo_list_path(gallery: str, site_root: Path = REPO_ROOT) -> Path:
    photo_lists = Path(site_root) / "_data" / "photos"
    known = {path.stem: path for path in photo_lists.glob("*.json")}
    if gallery not in known:
        raise PhotoListError(f"{gallery!r} is not a portfolio gallery with a photo list in {photo_lists}")
    return known[gallery]


def reorder(
    gallery: str,
    ordered_full_names: list[str],
    off_table: list[str] | None = None,
    titles: dict[str, str] | None = None,
    dates: dict[str, str] | None = None,
    site_root: Path = REPO_ROOT,
) -> list[dict]:
    """Save the photos in the given order.

    With off_table, mark exactly those photos "table": false. With titles, a
    title for every photo by its full image name, save those titles trimmed.
    With dates, given the same way, save those dates; an empty one is removed.
    """
    path = photo_list_path(gallery, site_root)
    photos = load(path)
    require_permutation(photos, ordered_full_names)
    by_full = {photo["full"]: photo for photo in photos}
    reordered = [dict(by_full[name]) for name in ordered_full_names]
    if off_table is not None:
        set_table_marks(reordered, off_table)
    if titles is not None:
        set_titles(reordered, titles)
    if dates is not None:
        set_dates(reordered, dates)
    save(path, photos, reordered)
    return reordered


def off_table(photos: list[dict]) -> list[str]:
    return [photo["full"] for photo in photos if photo.get(TABLE_KEY) is False]


def set_table_marks(photos: list[dict], off_table: list[str]) -> None:
    unknown = sorted(set(off_table) - {photo["full"] for photo in photos})
    if unknown:
        raise PhotoListError("Not in the photo list: " + ", ".join(unknown))
    for photo in photos:
        if photo["full"] in off_table:
            photo[TABLE_KEY] = False
        else:
            photo.pop(TABLE_KEY, None)


def set_titles(photos: list[dict], titles: dict[str, str]) -> None:
    require_one_each("title", photos, titles)
    for photo in photos:
        photo["title"] = titles[photo["full"]].strip()


def set_dates(photos: list[dict], dates: dict[str, str]) -> None:
    require_one_each("date", photos, dates)
    for photo in photos:
        text = dates[photo["full"]].strip()
        if not text:
            photo.pop(DATE_KEY, None)
            continue
        try:
            photo[DATE_KEY] = parse_date(text)
        except PhotoListError as error:
            raise PhotoListError(f"{photo['full']}: {error}") from None


def require_one_each(field: str, photos: list[dict], values: dict[str, str]) -> None:
    listed = {photo["full"] for photo in photos}
    missing = sorted(listed - set(values))
    unknown = sorted(set(values) - listed)
    problems = []
    if missing:
        problems.append("missing " + ", ".join(missing))
    if unknown:
        problems.append("unknown " + ", ".join(unknown))
    if problems:
        raise PhotoListError(f"There must be a {field}, possibly empty, for every photo: " + "; ".join(problems))


def parse_date(text: str) -> str:
    """The date trimmed, if it is a real year, month or day in ISO form."""
    trimmed = text.strip()
    try:
        if not re.fullmatch(r"[0-9]{4}(-[0-9]{2}){0,2}", trimmed):
            raise ValueError
        first_day = {4: "-01-01", 7: "-01", 10: ""}[len(trimmed)]
        date.fromisoformat(trimmed + first_day)
    except ValueError:
        raise PhotoListError(f"{text!r} is not a date like 2026, 2026-08 or 2026-08-12") from None
    return trimmed


def add(gallery: str, new_photos: list[dict], site_root: Path = REPO_ROOT) -> AddResult:
    path = photo_list_path(gallery, site_root)
    photos = load(path)
    ordered = sorted(new_photos, key=lambda photo: photo["full"])
    reasons = duplicate_reasons(photos, [photo["full"] for photo in ordered])
    added = [photo_entry(photo) for photo, reason in zip(ordered, reasons) if reason is None]
    skipped = [Skipped(photo["full"], reason) for photo, reason in zip(ordered, reasons) if reason]
    if added:
        save(path, photos, added + photos)
    return AddResult(added=added, skipped=skipped)


def skip_reasons(gallery: str, full_names: list[str], site_root: Path = REPO_ROOT) -> list[str | None]:
    """Why add() would skip each name, or None; lets a caller avoid resizing photos it would skip."""
    return duplicate_reasons(load(photo_list_path(gallery, site_root)), full_names)


def duplicate_reasons(photos: list[dict], full_names: list[str]) -> list[str | None]:
    listed = {file_key(photo["full"]) for photo in photos}
    chosen = set()
    reasons = []
    for name in full_names:
        if file_key(name) in listed:
            reasons.append(f"{name} is already in the photo list")
        elif file_key(name) in chosen:
            reasons.append(f"another selected photo is also named {name}")
        else:
            chosen.add(file_key(name))
            reasons.append(None)
    return reasons


def file_key(name: str) -> str:
    # The gallery folders live on a case-insensitive macOS file system.
    return name.casefold()


def photo_entry(photo: dict) -> dict:
    entry = {
        "full": photo["full"],
        "grid": photo["grid"],
        "width": photo["width"],
        "height": photo["height"],
        "title": (photo.get("title") or "").strip(),
        "alt": "",
    }
    if (photo.get(DATE_KEY) or "").strip():
        entry[DATE_KEY] = parse_date(photo[DATE_KEY])
    if photo.get("thumb"):
        entry["thumb"] = photo["thumb"]
    for key in FILM_KEYS:
        value = (photo.get(key) or "").strip()
        if value:
            entry[key] = value
    if entry.get("format", FILM_FORMATS[0]) not in FILM_FORMATS:
        raise PhotoListError(f"{photo['full']}: {entry['format']!r} is not a film format: " + " or ".join(FILM_FORMATS))
    return entry


def load(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))


def save(path: Path, before: list[dict], after: list[dict]) -> None:
    lost = {photo["full"] for photo in before} - {photo["full"] for photo in after}
    if lost:
        raise PhotoListError("Refusing to save: these photos would be lost: " + ", ".join(sorted(lost)))
    path.write_text(format_photo_list(after), encoding="utf-8")


def format_photo_list(photos: list[dict]) -> str:
    ordered = [{key: photo[key] for key in sorted(photo, key=key_position)} for photo in photos]
    return json.dumps(ordered, indent=2, ensure_ascii=False) + "\n"


def key_position(key: str) -> tuple[int, str]:
    return (PHOTO_KEYS.index(key), "") if key in PHOTO_KEYS else (len(PHOTO_KEYS), key)


def require_permutation(photos: list[dict], ordered_full_names: list[str]) -> None:
    current = Counter(photo["full"] for photo in photos)
    submitted = Counter(ordered_full_names)
    if submitted == current:
        return
    problems = []
    missing = sorted(name for name in current if name not in submitted)
    unknown = sorted(name for name in submitted if name not in current)
    duplicated = sorted(name for name, count in submitted.items() if count > 1)
    if missing:
        problems.append("missing " + ", ".join(missing))
    if unknown:
        problems.append("unknown " + ", ".join(unknown))
    if duplicated:
        problems.append("duplicated " + ", ".join(duplicated))
    raise PhotoListError("The new order must contain every photo exactly once: " + "; ".join(problems))
