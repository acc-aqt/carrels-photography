#!/usr/bin/env python3
"""Generate the table's grain texture, masking tape pieces and print wear.

Run from the repo root:
    python3 scripts/make_table_textures.py

Writes textures/table-grain.webp (a seamless paper grain tile),
textures/tape-1.webp to textures/tape-<n>.webp (translucent strips of masking
tape with torn ends) and textures/crease-<n>.webp (the light and shadow of a
print crumpled and flattened out again) and textures/pin-<colour>.webp
(round-head pushpins with their cast shadows). For tears it writes
textures/tear-<n>-<edge>-gap.webp, the piece torn out of one edge of a
print (top, bottom, left or right), used as a mask, and textures/tear-<n>-<edge>.webp, the white
fibrous paper along that torn edge. For the scraps the gallery notes lie on it
writes textures/note-tear-<n>-<edge>-gap.webp, the strip torn off a whole edge
of a scrap, used as a mask, and textures/note-tear-<n>-<edge>.webp, the
fibrous paper along it. Noise is seeded, but the committed
files are the source of truth: another ImageMagick version may give slightly
different pixels.
Needs ImageMagick 7 (the magick command). It never commits: review the images
on the table page (/table/) and commit them with the script.
"""

from __future__ import annotations

import math
import random
import re
import subprocess
import sys
from pathlib import Path

OUTPUT = Path("textures")
TABLE_CSS = Path("css/table.css")  # its --table-colour is the table's colour, which the grain is made in
GRAIN_SIZE = 256  # mirrored in js/table/table.js (GRAIN_SIZE)
GRAIN_SEED = 64
TAPE_COLOUR = "#e3cf9e"
TAPE_WIDTH = 220
TAPE_HEIGHT = 64
TAPE_OPACITY = 0.86
TAPE_SEEDS = (11, 23, 37)
CREASE_SIZE = 512
CREASE_MARGIN = 12  # drawn and cut off again, so no crease stops short of an edge
CREASE_SEEDS = (5, 17, 29, 41, 53, 67)
CREASE_STEPS = 32  # straight pieces each crease is drawn in, each a little stronger towards its middle
CREASE_LIGHTEST = 0.18  # the most a crease's glint lightens the print
CREASE_DEEPEST = 0.38  # the most a crease's shadow darkens the print
CREASE_LIGHT = (-math.sqrt(0.5), -math.sqrt(0.5))  # the direction the light comes from: the top left, as the lamp in css/table.css (.table-lamp) does
PIN_SIZE = 128
PIN_HEAD = (52, 52, 26)  # centre x, centre y and radius; mirrored in css/table.css (.pin's --pin-head)
PIN_COLOURS = {"red": "#a4473d", "white": "#e4e0d6", "black": "#34322f", "yellow": "#cfa444"}
TEAR_WIDTH = 256  # a quarter as tall as wide, as css/table.css (.is-torn) expects
TEAR_HEIGHT = 64
TEAR_SEEDS = (41, 53, 67)
TEAR_TURNS = {"bottom": ["-flip"], "left": ["-rotate", "-90"], "right": ["-rotate", "90"]}  # from the top edge to each other edge
NOTE_TEAR_WIDTH = 512  # 50 times as long as deep on the table, as css/table.css (.note-paper) lays it, longer than any scrap
NOTE_TEAR_HEIGHT = 32
NOTE_TEAR_SEEDS = (83, 97, 109)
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


def table_colour(css: str) -> str:
    """The hex colour css/table.css gives --table-colour."""
    match = re.search(r"--table-colour:\s*(#[0-9a-fA-F]{6})\s*;", css)
    if not match:
        raise TextureError(f"{TABLE_CSS} sets no --table-colour as a six-digit hex colour.")
    return match.group(1)


def make_grain(path: Path, colour: str) -> None:
    size = GRAIN_SIZE
    magick(
        "-size", f"{size}x{size}", f"xc:{colour}",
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


def polyline(points: list[tuple[float, float]]) -> str:
    return "polyline " + " ".join(f"{x:.1f},{y:.1f}" for x, y in points)


Point = tuple[float, float]


def crease_path(rng: random.Random, size: int, length: float) -> list[Point]:
    """Points along one crease: a line `length` long, in any direction, somewhere on the print, that bows gently
    to one side and wavers a little along its way."""
    cx, cy = rng.uniform(0.1, 0.9) * size, rng.uniform(0.1, 0.9) * size
    angle = rng.uniform(0, math.pi)
    dx, dy = math.cos(angle), math.sin(angle)
    bow = rng.uniform(-0.12, 0.12) * length
    waver, waves, phase = rng.uniform(0.01, 0.025) * length, rng.uniform(1, 2.5), rng.uniform(0, 2 * math.pi)
    points = []
    for step in range(CREASE_STEPS + 1):
        t = step / CREASE_STEPS - 0.5
        sideways = bow * (1 - 4 * t * t) + waver * math.sin(2 * math.pi * waves * t + phase)
        points.append((cx + dx * t * length - dy * sideways, cy + dy * t * length + dx * sideways))
    return points


def across(start: Point, end: Point) -> Point:
    """The unit vector at right angles to the line from `start` to `end`, turned clockwise on screen (y points down)."""
    length = math.hypot(end[0] - start[0], end[1] - start[1]) or 1
    return -(end[1] - start[1]) / length, (end[0] - start[0]) / length


def stroke(gray: float, width: float, start: Point, end: Point, offset: float) -> list[str]:
    """Draw commands for a round-capped line from `start` to `end`, moved `offset` pixels across it."""
    ax, ay = across(start, end)
    x1, y1, x2, y2 = start[0] + ax * offset, start[1] + ay * offset, end[0] + ax * offset, end[1] + ay * offset
    return [
        "-stroke", f"gray({gray * 100:.1f}%)", "-strokewidth", f"{width:.1f}",
        "-draw", f"stroke-linecap round line {x1:.1f},{y1:.1f} {x2:.1f},{y2:.1f}",
    ]


def crease_strokes(points: list[Point], ridge: bool, width: float) -> tuple[list[str], list[str]]:
    """Draw commands for a crease's glint and its shadow, on either side of it. A ridge catches the light on its side
    facing CREASE_LIGHT, a hollow on the other side. A crease facing the light head on shows most, one running along
    the light half as much, and each is strongest in its middle and fades out towards both ends."""
    ax, ay = across(points[0], points[-1])
    facing = ax * CREASE_LIGHT[0] + ay * CREASE_LIGHT[1]  # from -1 to 1: how squarely the crease's clockwise side faces the light
    lit_side = 1 if (facing > 0) == ridge else -1
    strength = 0.5 + 0.5 * abs(facing)
    glint, shadow = [], []
    for step, (start, end) in enumerate(zip(points, points[1:])):
        middle = (step + 0.5) / CREASE_STEPS
        gray = strength * math.sin(math.pi * middle) ** 1.5
        glint += stroke(gray, width / 2, start, end, lit_side * width / 2)
        shadow += stroke(gray, width, start, end, -lit_side * width)
    return glint, shadow


def crease_layers(rng: random.Random, size: int) -> tuple[list[str], list[str]]:
    """The glint and the shadow of one or two long creases right across the print and a few short ones, each crease
    on its own layer, so that where two cross, the stronger shows."""
    lengths = [rng.uniform(0.7, 1.1) * size for _ in range(rng.randint(1, 2))]
    lengths += [rng.uniform(0.12, 0.35) * size for _ in range(rng.randint(4, 7))]
    canvas = ["-size", f"{size}x{size}", "xc:black", "-fill", "none"]
    glints, shadows = [], []
    for length in lengths:
        width = 3 if length > size / 2 else 2
        glint, shadow = crease_strokes(crease_path(rng, size, length), rng.random() < 0.5, width)
        glints += ["(", *canvas, *glint, ")"]
        shadows += ["(", *canvas, *shadow, ")"]
    return glints, shadows


def make_crease(path: Path, seed: int) -> None:
    """Light and shadow of creases: a thin white glint on the side of a crease facing the light and a softer,
    wider black shadow on the side facing away, otherwise clear.

    Laid over a print normally, this lightens and darkens it with no blend mode,
    which the lifted print's separate wear layer would keep from reaching the photo.
    """
    rng = random.Random(seed)
    size = CREASE_SIZE + 2 * CREASE_MARGIN
    glints, shadows = crease_layers(rng, size)
    magick(
        "(", *glints, "-evaluate-sequence", "max", "-blur", "0x0.8", "-evaluate", "multiply", str(CREASE_LIGHTEST), ")",
        "(", *shadows, "-evaluate-sequence", "max", "-blur", "0x2.5", "-evaluate", "multiply", str(CREASE_DEEPEST), ")",
        "(", "-clone", "0,1", "-fx", "u > v ? 1 : 0", ")",
        "(", "-clone", "0,1", "-fx", "max(u, v)", ")",
        "-delete", "0,1", "-alpha", "off", "-compose", "copy_opacity", "-composite",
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


def note_tear_line(rng: random.Random) -> list[tuple[float, float]]:
    """A gently wandering torn line right across the strip, a third to two thirds of the way down, with fine ragged fibres."""
    middle = NOTE_TEAR_HEIGHT / 2
    reach = NOTE_TEAR_HEIGHT / 6
    points = []
    swell = 0.0
    wander = 0.0
    x = 0.0
    while x < NOTE_TEAR_WIDTH:
        swell = max(-reach, min(reach, swell + rng.uniform(-0.9, 0.9)))
        wander = max(-1.5, min(1.5, wander + rng.uniform(-0.8, 0.8)))
        points.append((x, middle + swell + wander + rng.uniform(-0.6, 0.6)))
        x += rng.uniform(1.5, 4)
    points.append((float(NOTE_TEAR_WIDTH), middle + swell))
    return points


def fibrous(width: int, height: int, seed: int) -> list[str]:
    """Roughens the soft edge of the shape drawn so far into short paper fibres."""
    return [
        *noise(width, height, seed, 4, ["-motion-blur", "0x3+80"]),
        "-fx", "u > 0.02 ? u + (v - 0.5) * 0.9 : 0", "-level", "35%,65%",
    ]


def tear_path(directory: Path, number: int, edge: str, suffix: str, kind: str = "tear") -> Path:
    """Where a tear's image goes: kind "tear" for a print's, "note-tear" for a note's scrap's; suffix "-gap" for the torn-out piece, "" for the torn paper edge."""
    return directory / f"{kind}-{number}-{edge}{suffix}.webp"


def turn_tear(directory: Path, number: int, kind: str) -> None:
    """Turns a tear's images on the top edge for the other edges."""
    for suffix in ("-gap", ""):
        top = tear_path(directory, number, "top", suffix, kind)
        for edge, turn in TEAR_TURNS.items():
            magick(str(top), *turn, *TEAR_QUALITY, str(tear_path(directory, number, edge, suffix, kind)))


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
    turn_tear(directory, number, "tear")


def make_note_tear(directory: Path, number: int, seed: int) -> None:
    """The strip torn off the top edge of a note's scrap and the white fibrous paper along it, then both turned for the other edges."""
    rng = random.Random(seed)
    width, height = NOTE_TEAR_WIDTH, NOTE_TEAR_HEIGHT
    line = note_tear_line(rng)
    canvas = ["-size", f"{width}x{height}", "xc:black"]
    gap = tear_path(directory, number, "top", "-gap", "note-tear")
    edge = tear_path(directory, number, "top", "", "note-tear")
    torn_off = [(-2.0, -2.0), *line, (width + 2.0, -2.0)]
    magick(
        "-size", f"{width}x{height}", "xc:white",
        "(", *canvas, "-fill", "white", "-draw", polygon(torn_off), "-blur", "0x0.8", *fibrous(width, height, seed), ")",
        "-alpha", "off", "-compose", "copy_opacity", "-composite",
        *TEAR_QUALITY, str(gap),
    )
    magick(
        "-size", f"{width}x{height}", "xc:white",
        "(", *canvas, "-fill", "none", "-stroke", "white", "-strokewidth", "7", "-draw", polyline(line),
        "-blur", "0x0.8", *fibrous(width, height, seed + 1), "-evaluate", "multiply", "0.95", ")",
        "-alpha", "off", "-compose", "copy_opacity", "-composite",
        *TEAR_QUALITY, str(edge),
    )
    turn_tear(directory, number, "note-tear")


def main() -> int:
    OUTPUT.mkdir(exist_ok=True)
    try:
        make_grain(OUTPUT / "table-grain.webp", table_colour(TABLE_CSS.read_text()))
        for number, seed in enumerate(TAPE_SEEDS, start=1):
            make_tape(OUTPUT / f"tape-{number}.webp", seed)
        for number, seed in enumerate(CREASE_SEEDS, start=1):
            make_crease(OUTPUT / f"crease-{number}.webp", seed)
        for number, seed in enumerate(TEAR_SEEDS, start=1):
            make_tear(OUTPUT, number, seed)
        for number, seed in enumerate(NOTE_TEAR_SEEDS, start=1):
            make_note_tear(OUTPUT, number, seed)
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
