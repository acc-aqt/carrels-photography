const TILE_SEED = 35;
const DEPTH_SEED = 64;
const WEAR_AND_PIN_SEED = 66;
const SHORTEST_LONG_EDGE = 220;
const LONGEST_LONG_EDGE = 300;
const CELL_SIZE = 230;
const JITTER = 0.3;
const MAX_TILT = 6;
const TAPE_SHARE = 0.1;
const TAPE_PIECES = 3;
const MAX_TAPE_TILT = 10;
const TAPE_SPOTS = { top: 0, "top-left": -40, "top-right": 40, "bottom-right": -40, "bottom-left": 40 };
const CREASE_SHARE = 1 / 6;
const CREASE_MAPS = 3;
const TEAR_SHARE = 1 / 8;
const TEAR_SHAPES = 3;
const TEAR_EDGES = ["top", "bottom", "left", "right"];
/** The chance that a tear takes the corner at each end of its edge, rather than a stretch of the edge between them. */
const TEAR_AT_EACH_CORNER = 0.25;
const PIN_SHARE = 1 / 6;
const PIN_COLOURS = ["red", "white", "black", "yellow"];
const PIN_SPOTS = ["top", "top-left", "top-right"];

/** A seeded pseudo-random number generator (mulberry32) returning numbers in [0, 1). */
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function between(random, min, max) {
  return min + random() * (max - min);
}

/** About one print in ten gets a strip of tape: one of the tape pieces, across its top edge or a corner, at an angle. */
function tapeFor(random) {
  if (random() >= TAPE_SHARE) return null;
  const spots = Object.keys(TAPE_SPOTS);
  const spot = spots[Math.floor(random() * spots.length)];
  return {
    piece: 1 + Math.floor(random() * TAPE_PIECES),
    spot,
    angle: TAPE_SPOTS[spot] + between(random, -MAX_TAPE_TILT, MAX_TAPE_TILT),
  };
}

/** About one print in six is creased: one of the crease maps, mirrored either way or not, so the same map looks different. */
function creaseFor(random) {
  if (random() >= CREASE_SHARE) return null;
  return { map: 1 + Math.floor(random() * CREASE_MAPS), flipX: random() < 0.5, flipY: random() < 0.5 };
}

/**
 * About one print in eight has a piece torn out of one of its edges: one of the tear shapes,
 * centred `along` that edge, from 0 at its left or top end to 1 at its right or bottom end. At 0 or 1 it takes a corner.
 */
function tearFor(random) {
  if (random() >= TEAR_SHARE) return null;
  const shape = 1 + Math.floor(random() * TEAR_SHAPES);
  const edge = TEAR_EDGES[Math.floor(random() * TEAR_EDGES.length)];
  const place = random();
  const along = place < TEAR_AT_EACH_CORNER ? 0 : place > 1 - TEAR_AT_EACH_CORNER ? 1 : between(random, 0.3, 0.7);
  return { shape, edge, along };
}

/** About one untaped print in six is held down by a pin instead: one of the pin colours, at its top centre or a top corner. */
function pinFor(random, tape) {
  if (tape || random() >= PIN_SHARE) return null;
  return {
    colour: PIN_COLOURS[Math.floor(random() * PIN_COLOURS.length)],
    spot: PIN_SPOTS[Math.floor(random() * PIN_SPOTS.length)],
  };
}

function printSize(photo, longEdge) {
  const ratio = photo.width / photo.height;
  return ratio >= 1
    ? { width: longEdge, height: longEdge / ratio }
    : { width: longEdge * ratio, height: longEdge };
}

/**
 * Lays out a square tile of cells, one print per cell, galleries shuffled together.
 * `scale` shrinks prints and cells alike (smaller on phones).
 * Each placement's x and y are the print's centre in tile coordinates; tilt is in degrees.
 * Its elevation, from 0 to 1, is how high it lies above the table, its tone, from 0 to 1, how warm its paper is,
 * and its tape is null or the strip of tape stuck on it. They come from their own seeded sequence,
 * so they never change the positions, sizes and tilts.
 * Its crease is null or how the print was crumpled, its tear null or where a piece is torn out of it,
 * and its pin null or the pin holding it down (never with tape).
 * They come from a third seeded sequence, so they never change anything above.
 */
export function layoutTile(photos, { scale = 1 } = {}) {
  const random = createRandom(TILE_SEED);
  const depthRandom = createRandom(DEPTH_SEED);
  const wearAndPinRandom = createRandom(WEAR_AND_PIN_SEED);
  const columns = Math.ceil(Math.sqrt(photos.length));
  const cellSize = CELL_SIZE * scale;
  const cells = shuffled(
    Array.from({ length: columns * columns }, (_, index) => ({ column: index % columns, row: Math.floor(index / columns) })),
    random,
  );

  const placements = shuffled(photos, random).map((photo, index) => {
    const cell = cells[index];
    const jitter = cellSize * JITTER;
    const elevation = depthRandom();
    const tone = depthRandom();
    const tape = tapeFor(depthRandom);
    return {
      photo,
      x: (cell.column + 0.5) * cellSize + between(random, -jitter, jitter),
      y: (cell.row + 0.5) * cellSize + between(random, -jitter, jitter),
      ...printSize(photo, between(random, SHORTEST_LONG_EDGE, LONGEST_LONG_EDGE) * scale),
      tilt: between(random, -MAX_TILT, MAX_TILT),
      elevation,
      tone,
      tape,
      crease: creaseFor(wearAndPinRandom),
      tear: tearFor(wearAndPinRandom),
      pin: pinFor(wearAndPinRandom, tape),
    };
  });

  return { size: columns * cellSize, cellSize, placements };
}
