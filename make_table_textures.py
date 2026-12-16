#!/usr/bin/env python3
"""Generate the home page table's grain texture, masking tape pieces and print wear.

Run from the repo root:
    python3 make_table_textures.py

Writes textures/table-grain.webp (a seamless paper grain tile),
textures/tape-1.webp to textures/tape-<n>.webp (translucent strips of masking
tape with torn ends) and textures/crease-<n>.webp (the light and shadow of a
print crumpled and flattened out again) and textures/pin-<colour>.webp
(round-head pushpins with their cast shadows). For tears it writes
textures/tear-<n>-<edge>-gap.webp, the piece torn out of one edge of a
print (top, bottom, left or right), used as a mask, and textures/tear-<n>-<edge>.webp, the white
fibrous paper along that torn edge. Noise is seeded, but the committed
files are the source of truth: another ImageMagick version may give slightly
different pixels.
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
CREASE_SIZE = 512
CREASE_MARGIN = 12  # drawn and cut off again, so no crease stops short of an edge
CREASE_SEEDS = (5, 17, 29)
CREASE_STRENGTH = 8  # how strongly a crease's slope lightens or darkens the print
CREASE_DEEPEST = 0.3  # the most a crease's light or shadow covers the print
PIN_SIZE = 128
PIN_HEAD = (52, 52, 26)  # centre x, centre y and radius; mirrored in css/home.css (.pin's --pin-head)
PIN_COLOURS = {"red": "#a4473d", "white": "#e4e0d6", "black": "#34322f", "yellow": "#cfa444"}
TEAR_WIDTH = 256  # a quarter as tall as wide, as css/home.css (.is-torn) expects
TEAR_HEIGHT = 64
TEAR_SEEDS = (41, 53, 67)
TEAR_TURNS = {"bottom": ["-flip"], "left": ["-rotate", "-90"], "right": ["-rotate", "90"]}  # from the top edge to each other edge
TEAR_QUALITY = ["-quality", "90", "-define", "webp:alpha-quality=90"]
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


def fold_line(rng: random.Random, size: int) -> list[tuple[float, float]]:
    """A fold right across the print: a nearly straight line from one side to the opposite one."""
    start, end = rng.uniform(-0.1, 1.1) * size, rng.uniform(-0.1, 1.1) * size
    if rng.random() < 0.5:
        return [(-10, start), (size / 2, (start + end) / 2 + rng.uniform(-12, 12)), (size + 10, end)]
    return [(start, -10), ((start + end) / 2 + rng.uniform(-12, 12), size / 2), (end, size + 10)]


def polyline(points: list[tuple[float, float]]) -> str:
    return "polyline " + " ".join(f"{x:.1f},{y:.1f}" for x, y in points)


def facets(rng: random.Random, size: int, count: int) -> list[str]:
    """Paper crumpled into facets: a patchwork of flat cells at slightly different heights, whose edges become creases."""
    points = []
    for _ in range(count):
        points += [f"{rng.uniform(0, size):.0f},{rng.uniform(0, size):.0f}", f"gray({rng.uniform(42, 58):.1f}%)"]
    return ["-sparse-color", "voronoi", " ".join(points)]


def fold_lines(rng: random.Random, size: int) -> list[str]:
    """Draw commands for the one or two folds right across the print, as ridges or valleys."""
    commands = []
    for _ in range(rng.randint(1, 2)):
        rise = rng.choice([-1, 1]) * rng.uniform(4, 7)
        commands += ["-stroke", f"gray{50 + rise:.0f}", "-strokewidth", "3", "-draw", polyline(fold_line(rng, size))]
    return commands


def make_crease(path: Path, seed: int) -> None:
    """Light and shadow of creases: white where a crease faces the light, black where it faces away, otherwise clear.

    Laid over a print normally, this lightens and darkens it exactly as a hard-light blend of a grey map would,
    but needs no blend mode, which the lifted print's separate wear layer would keep from reaching the photo.
    """
    rng = random.Random(seed)
    size = CREASE_SIZE + 2 * CREASE_MARGIN
    flat = "0.7071"  # what -shade gives a flat surface lit at 45 degrees
    magick(
        "-size", f"{size}x{size}", "xc:gray50", *facets(rng, size, 22), "-fill", "none", *fold_lines(rng, size),
        "-virtual-pixel", "edge", "-blur", "0x3",
        "-shade", "135x45", "-blur", "0x0.6",
        "(", "-clone", "0", "-fx", f"u > {flat} ? 1 : 0", ")",
        "(", "-clone", "0", "-fx", f"min({CREASE_DEEPEST}, abs(u - {flat}) * {CREASE_STRENGTH})", ")",
        "-delete", "0", "-alpha", "off", "-compose", "copy_opacity", "-composite",
        "-shave", f"{CREASE_MARGIN}x{CREASE_MARGIN}", "+repage",
        "-quality", "70", "-define", "webp:alpha-quality=60", str(path),
    )


def circle(x: float, y: float, radius: float) -> str:
    return f"circle {x},{y} {x + radius},{y}"


def make_pin(path: Path, colour: str) -> None:
    """A glossy round pushpin head seen from above, lit from the top left, casting a small shadow down and right."""
    size = PIN_SIZE
    x, y, radius = PIN_HEAD
    canvas = ["-size", f"{size}x{size}", "xc:none"]
    magick(
        "(", *canvas, "-fill", "rgba(0,0,0,0.42)", "-draw", circle(x + 9, y + 11, radius),
        "-stroke", "rgba(0,0,0,0.5)", "-strokewidth", "4", "-draw", f"line {x + 9},{y + 11} {x + 30},{y + 36}",
        "-blur", "0x4", "-stroke", "none", ")",
        "(", *canvas, "-fill", colour, "-draw", circle(x, y, radius),
        "(", "-size", f"{size}x{size}", "-define", f"gradient:center={x - 9},{y - 9}",
        "-define", f"gradient:radii={radius * 1.7},{radius * 1.7}", "radial-gradient:gray75-gray5", ")",
        "-compose", "overlay", "-composite",
        "(", *canvas, "-fill", colour, "-draw", circle(x, y, radius), "-alpha", "extract", ")",
        "-compose", "copy_opacity", "-composite",
        "(", *canvas, "-fill", "rgba(255,255,255,0.85)", "-draw", f"ellipse {x - 9},{y - 11} 8,5 0,360",
        "-blur", "0x2.5", ")", "-compose", "over", "-composite",
        ")",
        "-compose", "over", "-composite",
        "-quality", "85", "-define", "webp:alpha-quality=90", str(path),
    )


def tear_line(rng: random.Random) -> list[tuple[float, float]]:
    """A jagged torn line that leaves the top edge, bites down into the print in uneven steps and comes back up to it."""
    left, right = rng.uniform(10, 30), TEAR_WIDTH - rng.uniform(10, 30)
    deepest = rng.uniform(0.38, 0.55) * TEAR_HEIGHT
    turns = sorted(rng.uniform(left + 20, right - 20) for _ in range(rng.randint(3, 5)))
    corners = [(left, 0.0), *((x, rng.uniform(0.5, 1) * deepest) for x in turns), (right, 0.0)]
    points = []
    wander = 0.0
    for (x0, y0), (x1, y1) in zip(corners, corners[1:]):
        x = x0
        while x < x1:
            wander = max(-3.0, min(3.0, wander + rng.uniform(-1.2, 1.2)))
            y = y0 + (y1 - y0) * (x - x0) / (x1 - x0)
            points.append((x, max(0.0, y + wander + rng.uniform(-1.2, 1.2))))
            x += rng.uniform(1.5, 4)
    points[0] = (left, 0.0)
    points.append((right, 0.0))
    return points


def fibrous(width: int, height: int, seed: int) -> list[str]:
    """Roughens the soft edge of the shape drawn so far into short paper fibres."""
    return [
        *noise(width, height, seed, 4, ["-motion-blur", "0x3+80"]),
        "-fx", "u > 0.02 ? u + (v - 0.5) * 0.9 : 0", "-level", "35%,65%",
    ]


def tear_path(directory: Path, number: int, edge: str, suffix: str) -> Path:
    """Where a tear's image goes: suffix "-gap" for the torn-out piece, "" for the torn paper edge."""
    return directory / f"tear-{number}-{edge}{suffix}.webp"


def make_tear(directory: Path, number: int, seed: int) -> None:
    """The gap torn out of a print's top edge and the white fibrous paper along it, then both turned for the other edges."""
    rng = random.Random(seed)
    width, height = TEAR_WIDTH, TEAR_HEIGHT
    line = tear_line(rng)
    canvas = ["-size", f"{width}x{height}", "xc:black"]
    gap = tear_path(directory, number, "top", "-gap")
    edge = tear_path(directory, number, "top", "")
    magick(
        "-size", f"{width}x{height}", "xc:white",
        "(", *canvas, "-fill", "white", "-draw", polygon(line), "-blur", "0x1.2", *fibrous(width, height, seed), ")",
        "-alpha", "off", "-compose", "copy_opacity", "-composite",
        *TEAR_QUALITY, str(gap),
    )
    magick(
        "-size", f"{width}x{height}", "xc:white",
        "(", *canvas, "-fill", "none", "-stroke", "white", "-strokewidth", "5", "-draw", polyline(line[1:-1]),
        "-blur", "0x1", *fibrous(width, height, seed + 1), "-evaluate", "multiply", "0.95", ")",
        "-alpha", "off", "-compose", "copy_opacity", "-composite",
        *TEAR_QUALITY, str(edge),
    )
    for suffix in ("-gap", ""):
        top = tear_path(directory, number, "top", suffix)
        for edge, turn in TEAR_TURNS.items():
            magick(str(top), *turn, *TEAR_QUALITY, str(tear_path(directory, number, edge, suffix)))


def main() -> int:
    OUTPUT.mkdir(exist_ok=True)
    try:
        make_grain(OUTPUT / "table-grain.webp")
        for number, seed in enumerate(TAPE_SEEDS, start=1):
            make_tape(OUTPUT / f"tape-{number}.webp", seed)
        for number, seed in enumerate(CREASE_SEEDS, start=1):
            make_crease(OUTPUT / f"crease-{number}.webp", seed)
        for number, seed in enumerate(TEAR_SEEDS, start=1):
            make_tear(OUTPUT, number, seed)
        for name, colour in PIN_COLOURS.items():
            make_pin(OUTPUT / f"pin-{name}.webp", colour)
    except TextureError as error:
        print(error, file=sys.stderr)
        return 1
    for path in sorted(OUTPUT.glob("*.webp")):
        print(f"wrote {path} ({path.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
