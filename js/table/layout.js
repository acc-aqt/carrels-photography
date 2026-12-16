const TILE_SEED = 35;
const DEPTH_SEED = 64;
const WEAR_SEED = 66;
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
 * Its crease is null or how the print was crumpled. It comes from a third seeded sequence,
 * so it never changes anything above.
 */
export function layoutTile(photos, { scale = 1 } = {}) {
  const random = createRandom(TILE_SEED);
  const depthRandom = createRandom(DEPTH_SEED);
  const wearRandom = createRandom(WEAR_SEED);
  const columns = Math.ceil(Math.sqrt(photos.length));
  const cellSize = CELL_SIZE * scale;
  const cells = shuffled(
    Array.from({ length: columns * columns }, (_, index) => ({ column: index % columns, row: Math.floor(index / columns) })),
    random,
  );

  const placements = shuffled(photos, random).map((photo, index) => {
    const cell = cells[index];
    const jitter = cellSize * JITTER;
    return {
      photo,
      x: (cell.column + 0.5) * cellSize + between(random, -jitter, jitter),
      y: (cell.row + 0.5) * cellSize + between(random, -jitter, jitter),
      ...printSize(photo, between(random, SHORTEST_LONG_EDGE, LONGEST_LONG_EDGE) * scale),
      tilt: between(random, -MAX_TILT, MAX_TILT),
      elevation: depthRandom(),
      tone: depthRandom(),
      tape: tapeFor(depthRandom),
      crease: creaseFor(wearRandom),
    };
  });

  return { size: columns * cellSize, cellSize, placements };
}
