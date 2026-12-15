#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlparse, unquote

# crude but effective attribute matcher: attr="..."/attr='...'
ATTR_RE = re.compile(
    r"""(?P<attr>src|href|data-src|data-href|poster)\s*=\s*(?P<q>["'])(?P<val>.*?)(?P=q)""",
    re.IGNORECASE,
)

# ignore these schemes (external/non-file)
IGNORE_SCHEMES = {"http", "https", "mailto", "tel", "data", "javascript"}

CSS_URL_RE = re.compile(r"""url\(\s*(?P<q>["']?)(?P<val>[^"')]*?)(?P=q)\s*\)""", re.IGNORECASE)

# quoted strings that end in a file extension, e.g. "../logos/white_square.png"
QUOTED_PATH_RE = re.compile(r"""(?P<q>["'`])(?P<val>[^"'`\n]+?\.[A-Za-z0-9]{2,5}(?:[?#][^"'`\n]*)?)(?P=q)""")

PATTERNS_BY_SUFFIX = {
    ".html": (ATTR_RE, CSS_URL_RE),
    ".css": (CSS_URL_RE, QUOTED_PATH_RE),
    ".js": (QUOTED_PATH_RE,),
}


def local_path(raw: str) -> str | None:
    raw = raw.strip()
    # external URLs, protocol-relative URLs and template expressions are not local files
    if not raw or raw.startswith("//") or "${" in raw:
        return None

    parsed = urlparse(raw)
    if parsed.scheme and parsed.scheme.lower() in IGNORE_SCHEMES:
        return None

    p = unquote(parsed.path).strip()
    if not p or p.startswith("#"):
        return None
    return p


def extract_local_paths(text: str, suffix: str) -> set[str]:
    paths: set[str] = set()
    for pattern in PATTERNS_BY_SUFFIX.get(suffix, PATTERNS_BY_SUFFIX[".html"]):
        for m in pattern.finditer(text):
            p = local_path(m.group("val"))
            if p:
                paths.add(p)
    return paths


def gather_referenced_files(files: list[Path], repo_root: Path) -> set[Path]:
    """Resolve the references in HTML, CSS and JS files to paths under repo_root.

    HTML and CSS references are relative to their own file. A JS file's paths are
    relative to the page that loads it, so they are tried against the script's
    folder, the root and every scanned page's folder.
    """
    referenced: set[Path] = set()
    page_dirs = {f.parent for f in files if f.suffix == ".html"} | {repo_root}

    for file in files:
        text = file.read_text(encoding="utf-8", errors="ignore")
        bases = {file.parent} | page_dirs if file.suffix == ".js" else {file.parent}

        for rel in extract_local_paths(text, file.suffix):
            # "/images/x.jpg" is site-root-relative; "images/x.jpg" is relative to the base folder.
            for base in [repo_root] if rel.startswith("/") else bases:
                candidate = (base / rel.lstrip("/")).resolve()

                # keep only things inside repo root
                try:
                    candidate.relative_to(repo_root.resolve())
                except ValueError:
                    continue

                referenced.add(candidate)

    return referenced


PHOTO_IMAGE_KEYS = ("full", "grid", "thumb")


def photo_list_files(repo_root: Path) -> set[Path]:
    """Every image named in a gallery's photo list, _data/photos/<slug>.json.

    Some of them, like the thumbnails, are only referenced from data a page
    embeds, so no attribute or url() in the built site names them.
    """
    used: set[Path] = set()
    for photo_list in (repo_root / "_data" / "photos").glob("*.json"):
        images = repo_root / photo_list.stem / "images"
        for photo in json.loads(photo_list.read_text(encoding="utf-8")):
            used.update((images / photo[key]).resolve() for key in PHOTO_IMAGE_KEYS if photo.get(key))
    return used


def iter_files_under(folder: Path) -> list[Path]:
    return [p for p in folder.rglob("*") if p.is_file()]


def main() -> None:
    ap = argparse.ArgumentParser(
        description="Delete files under a folder that are not referenced in given HTML files."
    )
    ap.add_argument(
        "--root",
        default=".",
        help="Repo root to resolve paths against (default: .)",
    )
    sources = ap.add_mutually_exclusive_group(required=True)
    sources.add_argument(
        "--site",
        help="Built Jekyll site to scan, e.g. _site. Every HTML, CSS and JS file in it is scanned "
        "and its references are mapped back to the repo.",
    )
    sources.add_argument(
        "--html",
        nargs="+",
        help="HTML file(s) to scan, e.g. html/galleries/slovenia.html",
    )
    ap.add_argument(
        "--target",
        required=True,
        help="Folder to clean, e.g. images/slovenia",
    )
    ap.add_argument(
        "--delete",
        action="store_true",
        help="Actually delete the listed files. Without this flag the script only prints them.",
    )
    ap.add_argument(
        "--keep",
        nargs="*",
        default=[],
        help="Extra file paths to always keep (relative to root).",
    )
    ap.add_argument(
        "--ext",
        nargs="*",
        default=[],
        help="If provided, only consider deleting these extensions (e.g. .jpg .png).",
    )

    args = ap.parse_args()

    repo_root = Path(args.root).resolve()
    target = (repo_root / args.target).resolve()

    if not target.exists() or not target.is_dir():
        raise SystemExit(f"Target folder not found or not a directory: {target}")

    if args.site:
        site_root = (repo_root / args.site).resolve()
        if not site_root.is_dir():
            raise SystemExit(f"Built site not found: {site_root} (run `bundle exec jekyll build` first)")
        scanned = sorted(p for p in site_root.rglob("*") if p.suffix in PATTERNS_BY_SUFFIX)
        referenced = {
            repo_root / path.relative_to(site_root)
            for path in gather_referenced_files(scanned, site_root)
        }
    else:
        scanned = [Path(h).resolve() if Path(h).is_absolute() else (repo_root / h).resolve() for h in args.html]
        for h in scanned:
            if not h.exists():
                raise SystemExit(f"HTML file not found: {h}")
        referenced = gather_referenced_files(scanned, repo_root)

    referenced |= photo_list_files(repo_root)

    # Add manual keep list
    for k in args.keep:
        kp = (repo_root / k).resolve()
        referenced.add(kp)

    # Build delete list
    all_files = iter_files_under(target)

    # Optional extension filter
    exts = {e.lower() if e.startswith(".") else f".{e.lower()}" for e in args.ext}

    to_delete: list[Path] = []
    for f in all_files:
        if exts and f.suffix.lower() not in exts:
            continue
        if f.resolve() not in referenced:
            to_delete.append(f)

    # Output
    print(f"Repo root : {repo_root}")
    print(f"Files     : {len(scanned)} scanned")
    print(f"Target    : {target}")
    print(f"Referenced files found: {len(referenced)}")
    print(f"Files in target: {len(all_files)}")
    print(f"Would delete: {len(to_delete)}")
    print()

    for f in to_delete:
        rel = f.resolve().relative_to(repo_root)
        print(f"DELETE: {rel}")

    if not args.delete:
        print("\nDry run: no files deleted. Re-run with --delete to delete them.")
        return

    # Delete
    for f in to_delete:
        f.unlink()

    print("\nDone. Deleted files:", len(to_delete))


if __name__ == "__main__":
    main()