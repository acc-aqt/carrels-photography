#!/usr/bin/env python3
"""Generate the home page table's grain texture and masking tape pieces.

Run from the repo root:
    python3 make_table_textures.py

Writes textures/table-grain.webp (a seamless paper grain tile) and
textures/tape-1.webp to textures/tape-<n>.webp (translucent strips of masking
tape with torn ends). Noise is seeded, but the committed files are the source
of truth: another ImageMagick version may give slightly different pixels.
Needs ImageMagick 7 (the magick command). It never commits: review the images
on the home page and commit them with the script.
"""

from __future__ import annotations

import random
import subprocess
import sys
from pathlib import Path

OUTPUT = Path("textures")
# Mirrored in css/home.css (.light-table background) and js/table/table.js (GRAIN_SIZE): change them together.
TABLE_COLOUR = "#e8e5de"
GRAIN_SIZE = 256
GRAIN_SEED = 64
TAPE_COLOUR = "#e3cf9e"
TAPE_WIDTH = 220
TAPE_HEIGHT = 64
TAPE_OPACITY = 0.86
TAPE_SEEDS = (11, 23, 37)
MAGICK_HINT = "Install ImageMagick 7 with Homebrew: brew install imagemagick"


class TextureError(Exception):
    pass


def magick(*arguments: str) -> None:
    try:
        result = subprocess.run(["magick", *arguments], capture_output=True, text=True)
    except FileNotFoundError:
        raise TextureError("magick is not on your PATH. " + MAGICK_HINT) from None
    if result.returncode != 0:
        raise TextureError(f"magick failed with exit code {result.returncode}: {result.stderr.strip()}")


def noise(width: int, height: int, seed: int, strength: float, blur: list[str]) -> list[str]:
    """A grey noise layer around mid grey, blurred seamlessly across the image's edges."""
    return [
        "(", "-size", f"{width}x{height}", "xc:gray50", "-seed", str(seed), "-attenuate", str(strength),
        "+noise", "Gaussian", "-colorspace", "gray", "-virtual-pixel", "tile", *blur, ")",
    ]


def overlay_noise(width: int, height: int, seed: int, strength: float, blur: list[str]) -> list[str]:
    """Overlays a noise layer onto the image so far, lightening and darkening it around its colour."""
    return [*noise(width, height, seed, strength, blur), "-compose", "overlay", "-composite"]


def make_grain(path: Path) -> None:
    size = GRAIN_SIZE
    magick(
        "-size", f"{size}x{size}", f"xc:{TABLE_COLOUR}",
        *overlay_noise(size, size, GRAIN_SEED, 0.9, ["-blur", "0x0.4"]),
        *overlay_noise(size, size, GRAIN_SEED + 1, 1.4, ["-motion-blur", "0x4+30"]),
        *overlay_noise(size, size, GRAIN_SEED + 3, 1.4, ["-motion-blur", "0x4+115"]),
        *overlay_noise(size, size, GRAIN_SEED + 2, 3, ["-blur", "0x14", "-level", "40%,60%", "+level", "48.5%,51.5%"]),
        "-quality", "92", str(path),
    )


def torn_edge(rng: random.Random, x: float, top: float, bottom: float) -> list[tuple[float, float]]:
    """Points down a torn end from `top` to `bottom`: a slanted, wandering tear with fine ragged fibres."""
    points = []
    slant = rng.uniform(-10, 10)
    wander = 0.0
    y = top
    while y < bottom:
        wander = max(-6.0, min(6.0, wander + rng.uniform(-2.2, 2.2)))
        along = (y - top) / (bottom - top) - 0.5
        points.append((x + slant * along + wander + rng.uniform(-1.5, 1.5), y))
        y += rng.uniform(1, 3.5)
    points.append((x + slant * 0.5 + wander, bottom))
    return points


def long_edge(rng: random.Random, y: float, left: float, right: float) -> list[tuple[float, float]]:
    """Points along a factory-cut edge from `left` to `right`, nearly straight."""
    points = []
    x = left
    while x < right:
        points.append((x, y + rng.uniform(-0.4, 0.4)))
        x += rng.uniform(10, 20)
    return points


def tape_outline(rng: random.Random) -> list[tuple[float, float]]:
    top, bottom = 3.0, TAPE_HEIGHT - 3.0
    left, right = 14.0, TAPE_WIDTH - 14.0
    return [
        *long_edge(rng, top, left, right),
        *torn_edge(rng, right, top, bottom),
        *reversed(long_edge(rng, bottom, left, right)),
        *reversed(torn_edge(rng, left, top, bottom)),
    ]


def polygon(points: list[tuple[float, float]]) -> str:
    return "polygon " + " ".join(f"{x:.1f},{y:.1f}" for x, y in points)


def make_tape(path: Path, seed: int) -> None:
    rng = random.Random(seed)
    width, height = TAPE_WIDTH, TAPE_HEIGHT
    magick(
        "-size", f"{width}x{height}", f"xc:{TAPE_COLOUR}",
        *overlay_noise(width, height, seed, 0.8, ["-motion-blur", "0x30+0"]),
        *overlay_noise(width, height, seed + 1, 0.5, ["-blur", "0x0.5"]),
        "(", "-size", f"{width}x{height}", "xc:black", "-fill", "white", "-draw", polygon(tape_outline(rng)),
        "-blur", "0x0.6",
        *noise(width, height, seed + 2, 3, ["-motion-blur", "0x16+0", "-level", "30%,70%", "+level", "82%,100%"]),
        "-compose", "multiply", "-composite",
        "-evaluate", "multiply", str(TAPE_OPACITY), ")",
        "-alpha", "off", "-compose", "copy_opacity", "-composite",
        "-quality", "80", "-define", "webp:alpha-quality=80", str(path),
    )


def main() -> int:
    OUTPUT.mkdir(exist_ok=True)
    try:
        make_grain(OUTPUT / "table-grain.webp")
        for number, seed in enumerate(TAPE_SEEDS, start=1):
            make_tape(OUTPUT / f"tape-{number}.webp", seed)
    except TextureError as error:
        print(error, file=sys.stderr)
        return 1
    for path in sorted(OUTPUT.glob("*.webp")):
        print(f"wrote {path} ({path.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
