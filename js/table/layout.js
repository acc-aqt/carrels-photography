const TILE_SEED = 35;
const DEPTH_SEED = 64;
const WEAR_AND_PIN_SEED = 66;
const NOTE_SEED = 69;
const SHORTEST_LONG_EDGE = 220;
const LONGEST_LONG_EDGE = 300;
const CELL_SIZE = 230;
const JITTER = 0.3;
const MAX_TILT = 6;
/** Areas follow the tile's cells down and up bands of about this many columns. */
const BAND_WIDTH = 6;
/** The cells each area keeps free of prints for its gallery note, side by side. */
const NOTE_CELLS = 2;
const MAX_NOTE_TILT = 8;
/** The chance that a print next to another area's print swaps places with it. */
const SWAP_SHARE = 0.25;
const TAPE_SHARE = 0.1;
const TAPE_PIECES = 3;
const MAX_TAPE_TILT = 10;
const TAPE_SPOTS = { top: 0, "top-left": -40, "top-right": 40, "bottom-right": -40, "bottom-left": 40 };
const CREASE_SHARE = 1 / 6;
const CREASE_MAPS = 6;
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

/** About one print in six is creased: one of the crease maps, never mirrored, so every crease is lit from the same side. */
function creaseFor(random) {
  if (random() >= CREASE_SHARE) return null;
  return { map: 1 + Math.floor(random() * CREASE_MAPS) };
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

/** The galleries of `photos`, in order of their first photo, each with its photos. */
function galleriesOf(photos) {
  const galleries = new Map();
  for (const photo of photos) {
    if (!galleries.has(photo.gallery.slug)) galleries.set(photo.gallery.slug, { gallery: photo.gallery, photos: [] });
    galleries.get(photo.gallery.slug).photos.push(photo);
  }
  return [...galleries.values()];
}

/**
 * Every cell of a `columns` × `columns` tile, in the order areas take them: bands of `BAND_WIDTH` columns,
 * down the first band, up the next, and so on, each row of a band from left to right.
 * A run of at least two band rows along it is one connected group of cells.
 */
function cellPath(columns) {
  const path = [];
  bandsOf(columns).forEach(({ firstColumn, lastColumn }, band) => {
    for (let step = 0; step < columns; step++) {
      const row = band % 2 === 0 ? step : columns - 1 - step;
      for (let column = firstColumn; column <= lastColumn; column++) path.push({ column, row });
    }
  });
  return path;
}

/**
 * The tile's `columns` split into bands of about `BAND_WIDTH` columns, as even as they can be,
 * so no band is much narrower than the others or a single column, which has no two cells side by side for a note.
 */
function bandsOf(columns) {
  const count = Math.max(1, Math.round(columns / BAND_WIDTH));
  return Array.from({ length: count }, (_, band) => ({
    firstColumn: Math.round((band * columns) / count),
    lastColumn: Math.round(((band + 1) * columns) / count) - 1,
  }));
}

/**
 * How many cells of the tile's `cellCount` each gallery's area takes: its photos and its note's cells,
 * plus its share, by that size, of the cells left over when the photos and notes don't fill the square.
 */
function areaSizes(galleries, cellCount) {
  const needed = galleries.map(({ photos }) => photos.length + NOTE_CELLS);
  const totalNeeded = needed.reduce((sum, size) => sum + size, 0);
  let neededSoFar = 0;
  let endSoFar = 0;
  return needed.map((size) => {
    neededSoFar += size;
    const end = Math.round((neededSoFar * cellCount) / totalNeeded);
    const areaSize = end - endSoFar;
    endSoFar = end;
    return areaSize;
  });
}

/**
 * Of an area's `cells`, the two side by side nearest its middle, left one first:
 * those nearest the other cells on average, so also in an area bent round the end of a band.
 */
function noteCellsOf(cells) {
  const pairs = cells.flatMap((left) => {
    const right = cells.find((cell) => cell.row === left.row && cell.column === left.column + 1);
    return right ? [[left, right]] : [];
  });
  if (pairs.length === 0) throw new Error("an area has no two cells side by side for its gallery note");
  const totalDistance = ([left]) =>
    cells.reduce((sum, cell) => sum + Math.hypot(left.column + 0.5 - cell.column, left.row - cell.row), 0);
  return pairs.reduce((best, pair) => (totalDistance(pair) < totalDistance(best) ? pair : best));
}

/**
 * Near the boundary between two areas, swaps some prints with their neighbour across it, so the areas mix a little.
 * A print moves at most once, to a cell next to its own area. Note cells are never swapped.
 */
function raggedEdges(grid, columns, random) {
  const swapped = new Set();
  for (let index = 0; index < grid.length; index++) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const neighbours = [row * columns + modulo(column + 1, columns), modulo(row + 1, columns) * columns + column];
    for (const neighbour of neighbours) {
      const [here, there] = [grid[index], grid[neighbour]];
      if (swapped.has(index) || swapped.has(neighbour) || !here?.photo || !there?.photo || here.area === there.area) continue;
      if (random() >= SWAP_SHARE) continue;
      [grid[index], grid[neighbour]] = [there, here];
      swapped.add(index).add(neighbour);
    }
  }
}

function modulo(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

/** How a print's jitter may move it in one direction: never towards a note cell next to it. */
function jitterRange(isNoteBefore, isNoteAfter, jitter) {
  return [isNoteBefore ? 0 : -jitter, isNoteAfter ? 0 : jitter];
}

/**
 * Lays out a square tile of cells, in which each gallery's prints lie together in an area of their own, one print per cell.
 * Galleries take areas in a seeded order, each as many cells next to each other as it has photos, plus two side by side
 * near its middle for its gallery note, which no print takes, plus its share of the cells the square has to spare,
 * left bare here and there within it. Where two areas meet, some prints swap with their
 * neighbour across the boundary. `scale` shrinks prints and cells alike (smaller on phones).
 * Each placement's x and y are the print's centre in tile coordinates; tilt is in degrees.
 * Its elevation, from 0 to 1, is how high it lies above the table, its tone, from 0 to 1, how warm its paper is,
 * and its tape is null or the strip of tape stuck on it. They come from their own seeded sequence,
 * so they never change the positions, sizes and tilts.
 * Its crease is null or how the print was crumpled, its tear null or where a piece is torn out of it,
 * and its pin null or the pin holding it down (never with tape).
 * They come from a third seeded sequence, so they never change anything above.
 * Each note gives its gallery, its centre in tile coordinates (between its two cells) and its tilt in degrees,
 * from a fourth seeded sequence.
 */
export function layoutTile(photos, { scale = 1 } = {}) {
  const random = createRandom(TILE_SEED);
  const depthRandom = createRandom(DEPTH_SEED);
  const wearAndPinRandom = createRandom(WEAR_AND_PIN_SEED);
  const noteRandom = createRandom(NOTE_SEED);
  const galleries = shuffled(galleriesOf(photos), random);
  const columns = Math.ceil(Math.sqrt(photos.length + NOTE_CELLS * galleries.length));
  const cellSize = CELL_SIZE * scale;
  const path = cellPath(columns);
  const grid = new Array(columns * columns).fill(null);
  const notes = [];
  const sizes = areaSizes(galleries, path.length);

  let next = 0;
  galleries.forEach(({ gallery, photos: galleryPhotos }, area) => {
    const cells = path.slice(next, next + sizes[area]);
    next += cells.length;
    const noteCells = noteCellsOf(cells);
    for (const cell of noteCells) grid[cell.row * columns + cell.column] = { area, note: true };
    // Cells next to the note get prints first, so a spare cell never widens the bare patch around it.
    const nextToNote = (cell) =>
      noteCells.some((noteCell) => Math.abs(noteCell.column - cell.column) <= 1 && Math.abs(noteCell.row - cell.row) <= 1);
    const otherCells = shuffled(cells.filter((cell) => !noteCells.includes(cell)), random);
    const printCells = [...otherCells.filter(nextToNote), ...otherCells.filter((cell) => !nextToNote(cell))];
    shuffled(galleryPhotos, random).forEach((photo, index) => {
      const cell = printCells[index];
      grid[cell.row * columns + cell.column] = { area, photo };
    });
    const [left] = noteCells;
    notes.push({
      gallery,
      x: (left.column + 1) * cellSize,
      y: (left.row + 0.5) * cellSize,
      tilt: between(noteRandom, -MAX_NOTE_TILT, MAX_NOTE_TILT),
    });
  });
  raggedEdges(grid, columns, random);

  const isNote = (column, row) => grid[modulo(row, columns) * columns + modulo(column, columns)]?.note === true;
  const placements = [];
  grid.forEach((occupant, index) => {
    if (!occupant?.photo) return;
    const { photo } = occupant;
    const column = index % columns;
    const row = Math.floor(index / columns);
    const jitter = cellSize * JITTER;
    const elevation = depthRandom();
    const tone = depthRandom();
    const tape = tapeFor(depthRandom);
    placements.push({
      photo,
      x: (column + 0.5) * cellSize + between(random, ...jitterRange(isNote(column - 1, row), isNote(column + 1, row), jitter)),
      y: (row + 0.5) * cellSize + between(random, ...jitterRange(isNote(column, row - 1), isNote(column, row + 1), jitter)),
      ...printSize(photo, between(random, SHORTEST_LONG_EDGE, LONGEST_LONG_EDGE) * scale),
      tilt: between(random, -MAX_TILT, MAX_TILT),
      elevation,
      tone,
      tape,
      crease: creaseFor(wearAndPinRandom),
      tear: tearFor(wearAndPinRandom),
      pin: pinFor(wearAndPinRandom, tape),
    });
  });

  return { size: columns * cellSize, cellSize, placements, notes };
}
