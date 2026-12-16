const TILE_SEED = 35;
const DEPTH_SEED = 64;
const SHORTEST_LONG_EDGE = 220;
const LONGEST_LONG_EDGE = 300;
const CELL_SIZE = 230;
const JITTER = 0.3;
const MAX_TILT = 6;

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
 * Its elevation, from 0 to 1, is how high it lies above the table, and its tone, from 0 to 1, how warm its paper is.
 * They come from their own seeded sequence, so they never change the positions, sizes and tilts.
 */
export function layoutTile(photos, { scale = 1 } = {}) {
  const random = createRandom(TILE_SEED);
  const depthRandom = createRandom(DEPTH_SEED);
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
    };
  });

  return { size: columns * cellSize, cellSize, placements };
}
