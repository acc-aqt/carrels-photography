import { extraHeight, photoArea } from "./print.js";

const TILE_SEED = 35;
const DEPTH_SEED = 64;
const WEAR_AND_PIN_SEED = 66;
const NOTE_SEED = 69;
const NOTE_PAPER_SEED = 79;
const FORMAT_SEED = 76;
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
const NOTE_RULINGS = ["lined", "checkered"];
const NOTE_SCRAP_SHAPES = 3;
/** The chance that a print next to another area's print swaps places with it. */
const SWAP_SHARE = 0.25;
/** How far, as a share of a cell, a print next to another area's cells lies back from them, so areas lie apart. */
const AREA_GAP = 0.3;
const SMALLEST_PILE = 4;
const LARGEST_PILE = 6;
/** How far, as a share of a cell, a print in a pile may lie from the pile's middle each way. */
const PILE_SPREAD = 0.1;
const MAX_PILE_TILT = 15;
/** How much larger than the average print an area's hero print is. */
const HERO_SCALE = 1.4;
/** Half the height a gallery note takes on the table, two lines and tilt included, which its hero print keeps clear of. */
const NOTE_HALF_HEIGHT = 100;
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
const INSTANT_SHARE = 1 / 6;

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

/** The scrap of paper a gallery note is written on: lined or checkered, in one of the torn scrap shapes. */
function paperFor(random) {
  return {
    ruling: NOTE_RULINGS[Math.floor(random() * NOTE_RULINGS.length)],
    shape: 1 + Math.floor(random() * NOTE_SCRAP_SHAPES),
  };
}

/** About one untaped print in six is held down by a pin instead: one of the pin colours, at its top centre or a top corner. */
function pinFor(random, tape) {
  if (tape || random() >= PIN_SHARE) return null;
  return {
    colour: PIN_COLOURS[Math.floor(random() * PIN_COLOURS.length)],
    spot: PIN_SPOTS[Math.floor(random() * PIN_SPOTS.length)],
  };
}

/**
 * An analog photo is a film-border print; of the others, about one in six is an instant print and the rest paper prints.
 * Every print takes a number from `random`, so which photos are analog never changes another print's format.
 */
function formatFor(random, photo) {
  const instant = random() < INSTANT_SHARE;
  if (photo.format) return "film-border";
  return instant ? "instant" : "paper";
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
 * A print moves at most once, to a cell next to its own area. Note cells, piles and hero prints are never swapped.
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
      if (here.role || there.role) continue;
      if (random() >= SWAP_SHARE) continue;
      [grid[index], grid[neighbour]] = [there, here];
      swapped.add(index).add(neighbour);
    }
  }
}

/** Whether two different cells touch, side by side or corner to corner. */
function touches(cell, other) {
  return cell !== other && Math.abs(other.column - cell.column) <= 1 && Math.abs(other.row - cell.row) <= 1;
}

/** Whether `cell` touches one of `noteCells`. */
function isNextToNote(cell, noteCells) {
  return noteCells.some((noteCell) => touches(cell, noteCell));
}

function cellDistance(from, to) {
  return Math.hypot(from.column - to.column, from.row - to.row);
}

/**
 * Of an area's `printCells`, the one its hero print lies in, chosen by `random` among those right above or below
 * its note, or else the one nearest the note; with `side`, -1 above the note, 1 below it or 0 elsewhere.
 */
function heroCellOf(printCells, noteCells, random) {
  const aboveOrBelow = printCells.filter((cell) =>
    noteCells.some((noteCell) => noteCell.column === cell.column && Math.abs(noteCell.row - cell.row) === 1),
  );
  if (aboveOrBelow.length > 0) {
    const cell = aboveOrBelow[Math.floor(random() * aboveOrBelow.length)];
    return { cell, side: Math.sign(cell.row - noteCells[0].row) };
  }
  const toNote = (cell) => Math.min(...noteCells.map((noteCell) => cellDistance(cell, noteCell)));
  return { cell: printCells.reduce((best, cell) => (toNote(cell) < toNote(best) ? cell : best)), side: 0 };
}

/**
 * Of an area's `printCells`, those whose prints lie in its pile, the first being the cell the pile lies on:
 * one chosen by `random` away from the note, with the 3 to 5 cells nearest it, preferring those away from the note too.
 * The pile lies where the cells touching it, away from the note, can fill it, if it can: so the cells it empties lie
 * around it, and never cut the area in two.
 */
function pileCellsOf(printCells, noteCells, random) {
  const size = SMALLEST_PILE + Math.floor(random() * (LARGEST_PILE - SMALLEST_PILE + 1));
  const awayFromNote = printCells.filter((cell) => !isNextToNote(cell, noteCells));
  const touching = (cell) => awayFromNote.filter((other) => touches(cell, other));
  const roomy = awayFromNote.filter((cell) => touching(cell).length >= size - 1);
  const mostTouched = (cells) => cells.reduce((best, cell) => (touching(cell).length > touching(best).length ? cell : best));
  const candidates = roomy.length > 0 ? roomy : [mostTouched(awayFromNote.length > 0 ? awayFromNote : printCells)];
  const middle = candidates[Math.floor(random() * candidates.length)];
  const others = printCells
    .filter((cell) => cell !== middle)
    .sort(
      (a, b) =>
        isNextToNote(a, noteCells) - isNextToNote(b, noteCells) || cellDistance(a, middle) - cellDistance(b, middle),
    );
  return [middle, ...others.slice(0, size - 1)];
}

function modulo(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

/** How a print's jitter may move it in one direction: never towards a note cell next to it. */
function jitterRange(isNoteBefore, isNoteAfter, jitter) {
  return [isNoteBefore ? 0 : -jitter, isNoteAfter ? 0 : jitter];
}

/**
 * How far a print of `area` in the cell at `column` and `row` lies back from the cells of other areas around it,
 * by `gap` in all, so areas lie apart; never towards a note cell. A print swapped into another area so leans back
 * towards its own, into the gap. `areaAt` and `isNote` tell any cell's area and whether it is a note cell.
 */
function gapOffset(area, column, row, gap, areaAt, isNote) {
  let x = 0;
  let y = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx === 0 && dy === 0) || areaAt(column + dx, row + dy) === area) continue;
      x -= dx / Math.hypot(dx, dy);
      y -= dy / Math.hypot(dx, dy);
    }
  }
  if (isNote(column + Math.sign(x), row)) x = 0;
  if (isNote(column, row + Math.sign(y))) y = 0;
  const length = Math.hypot(x, y);
  return length === 0 ? { x: 0, y: 0 } : { x: (x / length) * gap, y: (y / length) * gap };
}

/** The height of a `width` × `height` print's outline on the table, tilted by `tilt` degrees. */
function tiltedHeight(width, height, tilt) {
  const angle = (Math.abs(tilt) * Math.PI) / 180;
  return height * Math.cos(angle) + width * Math.sin(angle);
}

/**
 * Lays out a square tile of cells, in which each gallery's prints lie together in an area of their own, one print per cell.
 * Galleries take areas in a seeded order, each as many cells next to each other as it has photos, plus two side by side
 * near its middle for its gallery note, which no print takes, plus its share of the cells the square has to spare,
 * left bare here and there within it. Where two areas meet, some prints swap with their
 * neighbour across the boundary, and prints lie back from the other area, so bare table runs between areas.
 * Each area gathers 4 to 6 of its prints in one pile away from its note, and lays one hero print, larger than the others,
 * right above or below its note, clear of it. `scale` shrinks prints and cells alike (smaller on phones).
 * Each placement's x and y are the print's centre in tile coordinates; tilt is in degrees.
 * Its elevation, from 0 to 1, is how high it lies above the table, its tone, from 0 to 1, how warm its paper is,
 * and its tape is null or the strip of tape stuck on it. They come from their own seeded sequence,
 * so they never change the positions, sizes and tilts.
 * Its crease is null or how the print was crumpled, its tear null or where a piece is torn out of it,
 * and its pin null or the pin holding it down (never with tape).
 * They come from a third seeded sequence, so they never change anything above.
 * Its format, "paper", "instant" or "film-border", is its print format, from a seeded sequence of its own,
 * so it changes nothing above but how far an instant hero print lies from its note. Its width and height are its photo
 * area's: the photo's, or a film-border print's negative, shrunk so the whole print is as long as a paper print's photo.
 * Each note gives its gallery, its centre in tile coordinates (between its two cells) and its tilt in degrees,
 * from a fourth seeded sequence, and the direction of its area's pile from it, in degrees (0 to the right, 90 down).
 * Its paper, from a fifth, is the ruling of the scrap it is written on and which of the scrap shapes it has.
 */
export function layoutTile(photos, { scale = 1 } = {}) {
  const random = createRandom(TILE_SEED);
  const depthRandom = createRandom(DEPTH_SEED);
  const wearAndPinRandom = createRandom(WEAR_AND_PIN_SEED);
  const noteRandom = createRandom(NOTE_SEED);
  const notePaperRandom = createRandom(NOTE_PAPER_SEED);
  const formatRandom = createRandom(FORMAT_SEED);
  const galleries = shuffled(galleriesOf(photos), random);
  const columns = Math.ceil(Math.sqrt(photos.length + NOTE_CELLS * galleries.length));
  const cellSize = CELL_SIZE * scale;
  const path = cellPath(columns);
  const grid = new Array(columns * columns).fill(null);
  const cellAreas = new Array(columns * columns);
  const notes = [];
  const sizes = areaSizes(galleries, path.length);

  let next = 0;
  galleries.forEach(({ gallery, photos: galleryPhotos }, area) => {
    const cells = path.slice(next, next + sizes[area]);
    next += cells.length;
    for (const cell of cells) cellAreas[cell.row * columns + cell.column] = area;
    const noteCells = noteCellsOf(cells);
    for (const cell of noteCells) grid[cell.row * columns + cell.column] = { area, note: true };
    // Cells next to the note get prints first, so a spare cell never widens the bare patch around it.
    const nextToNote = (cell) => isNextToNote(cell, noteCells);
    const otherCells = shuffled(cells.filter((cell) => !noteCells.includes(cell)), random);
    const printCells = [...otherCells.filter(nextToNote), ...otherCells.filter((cell) => !nextToNote(cell))].slice(
      0,
      galleryPhotos.length,
    );
    const [left] = noteCells;
    const note = {
      gallery,
      x: (left.column + 1) * cellSize,
      y: (left.row + 0.5) * cellSize,
      tilt: between(noteRandom, -MAX_NOTE_TILT, MAX_NOTE_TILT),
      paper: paperFor(notePaperRandom),
    };
    notes.push(note);
    const hero = heroCellOf(printCells, noteCells, random);
    const [pileMiddle, ...pileCells] = pileCellsOf(printCells.filter((cell) => cell !== hero.cell), noteCells, random);
    note.pileAngle =
      (Math.atan2((pileMiddle.row + 0.5) * cellSize - note.y, (pileMiddle.column + 0.5) * cellSize - note.x) * 180) / Math.PI;
    const roles = new Map([
      [hero.cell, { role: "hero", note, noteSide: hero.side }],
      [pileMiddle, { role: "pile", pileMiddle }],
    ]);
    for (const cell of pileCells) roles.set(cell, { role: "pile", pileMiddle });
    shuffled(galleryPhotos, random).forEach((photo, index) => {
      const cell = printCells[index];
      grid[cell.row * columns + cell.column] = { area, photo, ...roles.get(cell) };
    });
  });
  raggedEdges(grid, columns, random);

  const cellIndex = (column, row) => modulo(row, columns) * columns + modulo(column, columns);
  const isNote = (column, row) => grid[cellIndex(column, row)]?.note === true;
  const areaAt = (column, row) => cellAreas[cellIndex(column, row)];
  const size = columns * cellSize;
  const placements = [];
  grid.forEach((occupant, index) => {
    if (!occupant?.photo) return;
    const column = index % columns;
    const row = Math.floor(index / columns);
    const elevation = depthRandom();
    const tone = depthRandom();
    const tape = tapeFor(depthRandom);
    const format = formatFor(formatRandom, occupant.photo);
    const placed = placeInCell(occupant, column, row, format);
    placements.push({
      photo: occupant.photo,
      ...placed,
      // A print pushed past the tile's edge lies at the same point of the next tile, as the tile repeats.
      x: modulo(placed.x, size),
      y: modulo(placed.y, size),
      elevation,
      tone,
      tape,
      crease: creaseFor(wearAndPinRandom),
      tear: tearFor(wearAndPinRandom),
      pin: pinFor(wearAndPinRandom, tape),
      format,
    });
  });

  return { size, cellSize, placements, notes };

  /** Where and how large a print of `format` lies, and its tilt: a pile's prints close together, a hero print large by its note, clear of it. */
  function placeInCell({ photo, area, role, note, noteSide, pileMiddle }, column, row, format) {
    if (role === "pile") {
      const spread = cellSize * PILE_SPREAD;
      return {
        x: (pileMiddle.column + 0.5) * cellSize + between(random, -spread, spread),
        y: (pileMiddle.row + 0.5) * cellSize + between(random, -spread, spread),
        ...photoArea(between(random, SHORTEST_LONG_EDGE, LONGEST_LONG_EDGE) * scale, { format, photo }),
        tilt: between(random, -MAX_PILE_TILT, MAX_PILE_TILT),
      };
    }
    if (role === "hero") {
      const paper = photoArea(((HERO_SCALE * (SHORTEST_LONG_EDGE + LONGEST_LONG_EDGE)) / 2) * scale, { format, photo });
      const tilt = between(random, -MAX_TILT, MAX_TILT);
      const x = (column + 0.5) * cellSize;
      if (noteSide === 0) return { x, y: (row + 0.5) * cellSize, ...paper, tilt };
      const outline = tiltedHeight(paper.width, paper.height + extraHeight(paper.width, paper.height, { format, photo }), tilt);
      const clearance = Math.max(cellSize, outline / 2 + NOTE_HALF_HEIGHT * scale);
      return { x, y: note.y + noteSide * clearance, ...paper, tilt };
    }
    const jitter = cellSize * JITTER;
    const gap = gapOffset(area, column, row, cellSize * AREA_GAP, areaAt, isNote);
    return {
      x: (column + 0.5) * cellSize + gap.x + between(random, ...jitterRange(isNote(column - 1, row), isNote(column + 1, row), jitter)),
      y: (row + 0.5) * cellSize + gap.y + between(random, ...jitterRange(isNote(column, row - 1), isNote(column, row + 1), jitter)),
      ...photoArea(between(random, SHORTEST_LONG_EDGE, LONGEST_LONG_EDGE) * scale, { format, photo }),
      tilt: between(random, -MAX_TILT, MAX_TILT),
    };
  }
}
