import { extraHeight, negativeArea, photoArea } from "./print.js";

const TILE_SEED = 35;
const DEPTH_SEED = 64;
const WEAR_AND_PIN_SEED = 66;
const NOTE_SEED = 69;
const NOTE_PAPER_SEED = 79;
const NOTE_TEAR_SEED = 83;
const NOTE_PENCIL_SEED = 89;
const FORMAT_SEED = 76;
const NEGATIVE_SEED = 97;
const MARK_SEED = 101;
const DECKLE_SEED = 127;
const STAMP_SEED = 131;
const SHORTEST_LONG_EDGE = 220;
const LONGEST_LONG_EDGE = 300;
/** The pixels to a millimetre that make the average print a 6×4 in one, 152 mm long, for negatives true to scale beside it. */
const PIXELS_PER_MM = (SHORTEST_LONG_EDGE + LONGEST_LONG_EDGE) / 2 / 152;
const CELL_SIZE = 230;
const JITTER = 0.3;
const MAX_TILT = 6;
/** Areas follow the tile's cells in bands round its middle, then round its corner, each about this many cells wide. */
const BAND_WIDTH = 5;
/** How many cells at the end of the way so far, and at the start of a band, decide which way round the band goes. */
const BAND_TURN_CELLS = 8;
/** The cells each area keeps free of prints for its gallery note, side by side. */
const NOTE_CELLS = 2;
const MAX_NOTE_TILT = 8;
const NOTE_RULINGS = ["lined", "blank"];
const NOTE_TEAR_SHAPES = 3;
/** The chance that a note's scrap is torn along two adjacent edges, a corner torn off a page, rather than along one. */
const NOTE_CORNER_SHARE = 0.5;
/** The chance that a gallery's name is underlined on its note. */
const NOTE_UNDERLINE_SHARE = 0.6;
/** The underlines drawn by css/table.css, and the `pencil-hand-<n>` filters of _includes/note-doodles.html. */
const NOTE_UNDERLINES = 4;
const NOTE_HANDS = 3;
const NOTE_ACROSS_EDGES = ["top", "bottom"];
const NOTE_DOWN_EDGES = ["left", "right"];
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
const TEAR_SHARE = 1 / 8;
/** The share of prints once creased: their draws stay in the wear sequence, so every print keeps its tear and pin. */
const FORMER_CREASE_SHARE = 1 / 6;
const TEAR_SHAPES = 3;
const TEAR_EDGES = ["top", "bottom", "left", "right"];
/** The chance that a tear takes the corner at each end of its edge, rather than a stretch of the edge between them. */
const TEAR_AT_EACH_CORNER = 0.25;
const PIN_SHARE = 1 / 6;
const PIN_COLOURS = ["red", "white", "black", "yellow"];
const PIN_SPOTS = ["top", "top-left", "top-right"];
const MARK_SHARE = 1 / 12;
/** The marks drawn by css/table.css: circles round part of the photo, and ticks and stars in a corner. */
const MARK_CIRCLES = 2;
const MARK_CORNER_SHAPES = ["tick", "star"];
const MARK_CORNERS = ["top-right", "bottom-right", "bottom-left"];
/** The chance that a mark is in red grease pencil; the rest are white on the photo, black in a corner. */
const MARK_RED_SHARE = 0.75;
const MAX_MARK_TILT = 25;
/** A circle's width, as a share of its print's, and its greatest height, as a share of its print's; it is 4:3 (css/table.css). */
const MARK_CIRCLE_WIDTH = 0.4;
const MARK_CIRCLE_MAX_HEIGHT = 0.6;
const INSTANT_SHARE = 1 / 6;
const NEGATIVE_SHARE = 1 / 3;
const DECKLE_SHARE = 1 / 7;
const STAMP_SHARE = 1 / 14;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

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

/**
 * The scrap of paper a gallery note is written on: lined or blank and, from `tearRandom`, torn by hand along one edge or
 * along two adjacent ones in one of the note tear shapes, and cut straight along the rest.
 */
function paperFor(random, tearRandom) {
  const ruling = NOTE_RULINGS[Math.floor(random() * NOTE_RULINGS.length)];
  const tear = 1 + Math.floor(random() * NOTE_TEAR_SHAPES);
  const edgeOf = (edges) => edges[Math.floor(tearRandom() * edges.length)];
  const torn = tearRandom() < NOTE_CORNER_SHARE ? [edgeOf(NOTE_ACROSS_EDGES), edgeOf(NOTE_DOWN_EDGES)] : [edgeOf(TEAR_EDGES)];
  return { ruling, tear, torn };
}

/** About one untaped print in six is held down by a pin instead: one of the pin colours, at its top centre or a top corner. */
/**
 * How a note is pencilled: `underline`, null when its name is not underlined, else which of the hand-drawn underlines it
 * has, and `hand`, which wobble its doodle's strokes take.
 */
function pencilFor(random) {
  const underline = random() < NOTE_UNDERLINE_SHARE ? 1 + Math.floor(random() * NOTE_UNDERLINES) : null;
  return { underline, hand: 1 + Math.floor(random() * NOTE_HANDS) };
}

/**
 * About one print in twelve is marked in grease pencil: a loose circle round part of its photo, never on a hero print,
 * whose photo it would spoil, or a tick or star in one of its corners; mostly red, at a slant. A circle is sized by the
 * print's shorter side, as a share of its width (`size`), so it stays within a panorama too.
 */
function markFor(random, role, photo) {
  if (random() >= MARK_SHARE) return null;
  const circle = role !== "hero" && random() < 0.5;
  const red = random() < MARK_RED_SHARE;
  const tilt = between(random, -MAX_MARK_TILT, MAX_MARK_TILT);
  if (circle) {
    return {
      shape: `circle-${1 + Math.floor(random() * MARK_CIRCLES)}`,
      colour: red ? "red" : "white",
      x: between(random, 0.35, 0.65),
      y: between(random, 0.35, 0.65),
      // By the photo's shape: on a wide print, whose frame adds more to its height than to its width, it is safely smaller.
      size: Math.min(MARK_CIRCLE_WIDTH, (MARK_CIRCLE_MAX_HEIGHT * (4 / 3) * photo.height) / photo.width),
      tilt,
    };
  }
  return {
    shape: MARK_CORNER_SHAPES[Math.floor(random() * MARK_CORNER_SHAPES.length)],
    colour: red ? "red" : "black",
    corner: MARK_CORNERS[Math.floor(random() * MARK_CORNERS.length)],
    tilt,
  };
}

/**
 * About one print in fourteen whose photo is not analog carries the orange date stamp a point-and-shoot burned into its
 * corner, as the camera printed it, such as "'24 10 12": in the year its title gives, else the one its gallery's name
 * ends in, such as "Nepal '24", and in its title's month, if it gives one; no year, no stamp. A photo of `today`'s year is
 * never stamped later than `today`, unless its title gives a later month. Every print takes three numbers from
 * `random`, so which photos are analog or dated never changes another print's stamp.
 */
function stampFor(random, photo, today) {
  const stamped = random() < STAMP_SHARE;
  const monthShare = random();
  const dayShare = random();
  const year = photo.title?.match(/\b(?:19|20)(\d\d)\b/)?.[1] ?? photo.gallery.name.match(/'(\d\d)\b/)?.[1];
  if (!stamped || photo.format || !year) return null;
  const title = photo.title?.toLowerCase() ?? "";
  const named = MONTHS.findIndex((name) => title.includes(name)) + 1;
  const numbered = Number(title.match(/\b(0[1-9]|1[0-2])\/(?:19|20)\d\d\b/)?.[1] ?? 0);
  // A photo of this year was taken by today, so its month, unless its title gives it, and day are among those gone by.
  const thisYear = Number(year) === today.getFullYear() % 100;
  const month = named || numbered || 1 + Math.floor(monthShare * (thisYear ? today.getMonth() + 1 : 12));
  const thisMonth = thisYear && month === today.getMonth() + 1;
  const day = 1 + Math.floor(dayShare * (thisMonth ? Math.min(today.getDate(), 28) : 28));
  const twoDigits = (value) => String(value).padStart(2, "0");
  return `'${year} ${twoDigits(month)} ${twoDigits(day)}`;
}

function pinFor(random, tape) {
  if (tape || random() >= PIN_SHARE) return null;
  return {
    colour: PIN_COLOURS[Math.floor(random() * PIN_COLOURS.length)],
    spot: PIN_SPOTS[Math.floor(random() * PIN_SPOTS.length)],
  };
}

/**
 * About one analog photo in three is a negative, never a hero print, and the others are paper prints; of the photos
 * that are not analog, about one in six is an instant print and the rest paper prints. About one paper print in seven,
 * analog or not, is a deckle-edge print. Every print takes a number from `random`, one from `negativeRandom` and one
 * from `deckleRandom`, so which photos are analog, or heroes, never changes another print's format.
 */
function formatFor(random, negativeRandom, deckleRandom, photo, role) {
  const instant = random() < INSTANT_SHARE;
  const negative = negativeRandom() < NEGATIVE_SHARE;
  const paper = deckleRandom() < DECKLE_SHARE ? "deckle" : "paper";
  if (!photo.format) return instant ? "instant" : paper;
  return negative && role !== "hero" ? "negative" : paper;
}

/** The galleries of `photos`, in order of their first photo, each with its photos and its tier, 2 unless set. */
function galleriesOf(photos) {
  const galleries = new Map();
  for (const photo of photos) {
    if (!galleries.has(photo.gallery.slug)) {
      galleries.set(photo.gallery.slug, { gallery: photo.gallery, tier: photo.gallery.tier ?? 2, photos: [] });
    }
    galleries.get(photo.gallery.slug).photos.push(photo);
  }
  return [...galleries.values()];
}

/**
 * Every cell of a `columns` × `columns` tile, in the order areas take them: in bands round the tile's middle, outwards, to
 * where cells lie as near its corner, the point of the endless table farthest from the middle of every tile around it,
 * then in bands round that corner, inwards. Bands are about `BAND_WIDTH` cells wide along the tile's middle lines; each starts beside
 * where the one before ended and goes back the way it came, so a run of cells along the way is one connected group,
 * also across the tile's edge.
 */
function cellPath(columns) {
  const half = columns / 2;
  const wrap = (value) => modulo(value + half, columns) - half;
  const bandsEachSide = Math.max(1, Math.round(half / BAND_WIDTH));
  const bands = [];
  for (let row = 0; row < columns; row++) {
    for (let column = 0; column < columns; column++) {
      const toMiddle = Math.hypot(column + 0.5 - half, row + 0.5 - half);
      const toCorner = Math.hypot(wrap(column + 0.5), wrap(row + 0.5));
      const towardsCorner = toMiddle / (toMiddle + toCorner);
      const nearMiddle = towardsCorner < 0.5;
      const fromItsCentre = nearMiddle ? towardsCorner * 2 : (1 - towardsCorner) * 2;
      const bandOfSide = Math.min(bandsEachSide - 1, Math.floor(fromItsCentre * bandsEachSide));
      const band = nearMiddle ? bandOfSide : 2 * bandsEachSide - 1 - bandOfSide;
      bands[band] ??= { centre: nearMiddle ? { x: half, y: half } : { x: 0, y: 0 }, cells: [] };
      bands[band].cells.push({ column, row });
    }
  }

  const path = [];
  for (const { centre, cells } of bands.filter(Boolean)) {
    const angle = ({ column, row }) => Math.atan2(wrap(row + 0.5 - centre.y), wrap(column + 0.5 - centre.x));
    const start = path.length > 0 ? angle(path.at(-1)) : 0;
    const goingRound = (way) => {
      const turned = (cell) => modulo(way * (angle(cell) - start), 2 * Math.PI);
      return [...cells].sort((a, b) => turned(a) - turned(b));
    };
    const anticlockwise = goingRound(1);
    const clockwise = goingRound(-1);
    // A band goes back the way the band before came, so an area at the turn lies in one piece, not a strip.
    const awayFromLastCells = (cells) => {
      const lastCells = path.slice(-BAND_TURN_CELLS);
      return cells
        .slice(0, BAND_TURN_CELLS)
        .reduce((sum, cell) => sum + Math.min(...lastCells.map((last) => cellsApart(cell, last, columns))), 0);
    };
    const goesBack = path.length > 0 && awayFromLastCells(clockwise) < awayFromLastCells(anticlockwise);
    path.push(...(goesBack ? clockwise : anticlockwise));
  }
  return path;
}

/** How far apart two cells of a tile `columns` wide lie, the shortest way round. */
function cellsApart(a, b, columns) {
  const apart = (from, to) => Math.abs(modulo(to - from + columns / 2, columns) - columns / 2);
  return Math.hypot(apart(a.column, b.column), apart(a.row, b.row));
}

const SIDE_BY_SIDE = [
  { column: -1, row: 0 },
  { column: 1, row: 0 },
  { column: 0, row: -1 },
  { column: 0, row: 1 },
];

/** The index of the cell at `column` and `row` of a tile `columns` wide, round its edges too. */
function indexOf(column, row, columns) {
  return modulo(row, columns) * columns + modulo(column, columns);
}

/** The four cells of a tile `columns` wide side by side with the cell at `index`, round its edges too, by index. */
function sideBySide(index, columns) {
  const column = index % columns;
  const row = Math.floor(index / columns);
  return SIDE_BY_SIDE.map((step) => indexOf(column + step.column, row + step.row, columns));
}

/** `cells`, a set of cell indices of a tile `columns` wide, in groups of cells connected side by side, largest first. */
function connectedGroups(cells, columns) {
  const seen = new Set();
  const groups = [];
  for (const cell of cells) {
    if (seen.has(cell)) continue;
    const group = [cell];
    seen.add(cell);
    for (const member of group) {
      for (const next of sideBySide(member, columns)) {
        if (cells.has(next) && !seen.has(next)) {
          seen.add(next);
          group.push(next);
        }
      }
    }
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
}

/**
 * Makes each area of `areaCells`, sets of cell indices of a tile `columns` wide, one group of cells side by side:
 * a cell cut off from the rest of its area changes places with a cell of the area beside it that touches the rest,
 * as long as that area stays one group too.
 */
function joinAreas(areaCells, columns) {
  const areaOf = new Map(areaCells.flatMap((cells, area) => [...cells].map((cell) => [cell, area])));
  for (let pass = 0; pass < areaCells.length; pass++) {
    let changed = false;
    areaCells.forEach((cells, area) => {
      const [main, ...cutOff] = connectedGroups(cells, columns);
      const mainCells = new Set(main);
      for (const cell of cutOff.flat()) {
        const swap = sideBySide(cell, columns)
          .map((next) => areaOf.get(next))
          .filter((other) => other !== area)
          .flatMap((other) =>
            [...areaCells[other]].filter((candidate) => sideBySide(candidate, columns).some((next) => mainCells.has(next))).map((candidate) => ({ other, candidate })),
          )
          .find(({ other, candidate }) => {
            const after = new Set(areaCells[other]);
            after.delete(candidate);
            after.add(cell);
            return connectedGroups(after, columns).length === 1;
          });
        if (!swap) continue;
        const { other, candidate } = swap;
        cells.delete(cell);
        cells.add(candidate);
        areaCells[other].delete(candidate);
        areaCells[other].add(cell);
        areaOf.set(cell, other);
        areaOf.set(candidate, area);
        mainCells.add(candidate);
        changed = true;
      }
    });
    if (!changed) return;
  }
}

/**
 * An area's `cells`, cell indices of a tile `columns` wide connected side by side, as columns and rows,
 * each beside the cell it was reached from, so cells round the tile's edge lie beyond it and every cell lies
 * in place for distances within the area.
 */
function unwrapped(cells, columns) {
  const [first] = cells;
  const placed = new Map([[first, { column: first % columns, row: Math.floor(first / columns) }]]);
  for (const [, cell] of placed) {
    for (const step of SIDE_BY_SIDE) {
      const next = { column: cell.column + step.column, row: cell.row + step.row };
      const index = indexOf(next.column, next.row, columns);
      if (cells.has(index) && !placed.has(index)) placed.set(index, next);
    }
  }
  return [...cells].map((index) => placed.get(index));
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
 * Galleries take areas in bands out from the tile's middle to its corner, tier by tier, those of tier 1 first, in a seeded
 * order within a tier, each as many cells next to each other as it has photos, plus two side by side
 * near its middle for its gallery note, which no print takes, plus its share of the cells the square has to spare,
 * left bare here and there within it. Where two areas meet, some prints swap with their
 * neighbour across the boundary, and prints lie back from the other area, so bare table runs between areas.
 * Each area gathers 4 to 6 of its prints in one pile away from its note, and lays one hero print, larger than the others,
 * right above or below its note, clear of it. `scale` shrinks prints and cells alike (smaller on phones).
 * Each placement's x and y are the print's centre in tile coordinates; tilt is in degrees.
 * Its elevation, from 0 to 1, is how high it lies above the table, its tone, from 0 to 1, how warm its paper is,
 * and its tape is null or the strip of tape stuck on it. They come from their own seeded sequence,
 * so they never change the positions, sizes and tilts.
 * Its tear is null or where a piece is torn out of it,
 * and its pin null or the pin holding it down (never with tape).
 * They come from a third seeded sequence, so they never change anything above.
 * Its mark, from a sequence of its own, chosen by its role, is null or the grease-pencil mark drawn on it: a circle round the point x, y
 * of the print, as shares of its width and height, as wide as `size` of its width, or a tick or star in one of its
 * corners; in a colour, at a tilt.
 * Its stamp, from a sequence of its own, is null or the date a camera burned into its photo, such as "'24 10 12"; never on an analog photo,
 * and never later than `today` unless the photo's title says so.
 * Its format, "paper", "deckle", "instant" or "negative", is its print format, from a seeded sequence of its own,
 * so it changes nothing above but how far an instant or deckle-edge hero print lies from its note, and a negative's size;
 * a negative has no tape, tear, pin or mark, and a deckle-edge print no tape or tear. Its width and height are its
 * photo area's: the photo's, or a negative's frame, true to scale beside the prints.
 * Each note gives its gallery, its centre in tile coordinates (between its two cells) and its tilt in degrees,
 * from a fourth seeded sequence.
 * Its paper, from a fifth, is the ruling of the scrap it is written on and which of the scrap shapes it has,
 * and its doodleSide, from the same, which side of the name its gallery's doodle lies.
 * Its pencil, from a sequence of its own, is whether and how its name is underlined and how its doodle wobbles.
 */
export function layoutTile(photos, { scale = 1, today = new Date() } = {}) {
  const random = createRandom(TILE_SEED);
  const depthRandom = createRandom(DEPTH_SEED);
  const wearAndPinRandom = createRandom(WEAR_AND_PIN_SEED);
  const noteRandom = createRandom(NOTE_SEED);
  const notePaperRandom = createRandom(NOTE_PAPER_SEED);
  const noteTearRandom = createRandom(NOTE_TEAR_SEED);
  const notePencilRandom = createRandom(NOTE_PENCIL_SEED);
  const formatRandom = createRandom(FORMAT_SEED);
  const negativeRandom = createRandom(NEGATIVE_SEED);
  const markRandom = createRandom(MARK_SEED);
  const deckleRandom = createRandom(DECKLE_SEED);
  const stampRandom = createRandom(STAMP_SEED);
  const galleries = shuffled(galleriesOf(photos), random).sort((a, b) => a.tier - b.tier);
  const columns = Math.ceil(Math.sqrt(photos.length + NOTE_CELLS * galleries.length));
  const cellSize = CELL_SIZE * scale;
  const path = cellPath(columns);
  const cellIndex = (column, row) => indexOf(column, row, columns);
  const grid = new Array(columns * columns).fill(null);
  const cellAreas = new Array(columns * columns);
  const notes = [];
  const sizes = areaSizes(galleries, path.length);

  let next = 0;
  const areaCells = sizes.map((areaSize) => {
    const cells = new Set(path.slice(next, next + areaSize).map(({ column, row }) => cellIndex(column, row)));
    next += areaSize;
    return cells;
  });
  joinAreas(areaCells, columns);
  galleries.forEach(({ gallery, photos: galleryPhotos }, area) => {
    const cells = unwrapped(areaCells[area], columns);
    for (const cell of cells) cellAreas[cellIndex(cell.column, cell.row)] = area;
    const noteCells = noteCellsOf(cells);
    for (const cell of noteCells) grid[cellIndex(cell.column, cell.row)] = { area, note: true };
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
      paper: paperFor(notePaperRandom, noteTearRandom),
      doodleSide: notePaperRandom() < 0.5 ? "left" : "right",
      pencil: pencilFor(notePencilRandom),
    };
    notes.push(note);
    const hero = heroCellOf(printCells, noteCells, random);
    const [pileMiddle, ...pileCells] = pileCellsOf(printCells.filter((cell) => cell !== hero.cell), noteCells, random);
    const roles = new Map([
      [hero.cell, { role: "hero", note, noteSide: hero.side }],
      [pileMiddle, { role: "pile", pileMiddle }],
    ]);
    for (const cell of pileCells) roles.set(cell, { role: "pile", pileMiddle });
    shuffled(galleryPhotos, random).forEach((photo, index) => {
      const cell = printCells[index];
      grid[cellIndex(cell.column, cell.row)] = { area, photo, ...roles.get(cell) };
    });
  });
  raggedEdges(grid, columns, random);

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
    if (wearAndPinRandom() < FORMER_CREASE_SHARE) wearAndPinRandom();
    const tear = tearFor(wearAndPinRandom);
    const pin = pinFor(wearAndPinRandom, tape);
    const format = formatFor(formatRandom, negativeRandom, deckleRandom, occupant.photo, occupant.role);
    const mark = markFor(markRandom, occupant.role, occupant.photo);
    const stamp = stampFor(stampRandom, occupant.photo, today);
    const placed = placeInCell(occupant, column, row, format);
    // Film is neither taped, pinned nor torn; it still takes its numbers, so the other prints keep theirs.
    const isNegative = format === "negative";
    placements.push({
      photo: occupant.photo,
      ...placed,
      // A print pushed past the tile's edge lies at the same point of the next tile, as the tile repeats.
      x: modulo(placed.x, size),
      y: modulo(placed.y, size),
      elevation,
      tone,
      // A deckle-edge print casts its shadow with a filter that would shadow tape hanging past it too.
      tape: isNegative || format === "deckle" ? null : tape,
      // A deckle cutter's wavy edge leaves no straight edge to tear along.
      tear: isNegative || format === "deckle" ? null : tear,
      pin: isNegative ? null : pin,
      mark: isNegative ? null : mark,
      stamp: isNegative ? null : stamp,
      format,
    });
  });

  // A note round the corner past the tile's edge lies at the same point of the next tile, as a print does.
  for (const note of notes) Object.assign(note, { x: modulo(note.x, size), y: modulo(note.y, size) });
  return { size, cellSize, placements, notes };

  /** Where and how large a print of `format` lies, and its tilt: a pile's prints close together, a hero print large by its note, clear of it. */
  function placeInCell({ photo, area, role, note, noteSide, pileMiddle }, column, row, format) {
    // A negative is as large as its film, but takes the same numbers as a print, so the prints after it lie as before.
    const areaOf = (longEdge) => (format === "negative" ? negativeArea(photo, PIXELS_PER_MM * scale) : photoArea(longEdge, photo));
    if (role === "pile") {
      const spread = cellSize * PILE_SPREAD;
      return {
        x: (pileMiddle.column + 0.5) * cellSize + between(random, -spread, spread),
        y: (pileMiddle.row + 0.5) * cellSize + between(random, -spread, spread),
        ...areaOf(between(random, SHORTEST_LONG_EDGE, LONGEST_LONG_EDGE) * scale),
        tilt: between(random, -MAX_PILE_TILT, MAX_PILE_TILT),
      };
    }
    if (role === "hero") {
      const paper = areaOf(((HERO_SCALE * (SHORTEST_LONG_EDGE + LONGEST_LONG_EDGE)) / 2) * scale);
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
      ...areaOf(between(random, SHORTEST_LONG_EDGE, LONGEST_LONG_EDGE) * scale),
      tilt: between(random, -MAX_TILT, MAX_TILT),
    };
  }
}
