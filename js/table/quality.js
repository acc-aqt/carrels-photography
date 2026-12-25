// Whether a tile laid out by chance looks as the table should: not every arrangement does.

/** A square stretch of the tile this many cells wide, looked at every half cell, is thin with fewer prints than this. */
const STRETCH_CELLS = 3;
const FEWEST_IN_STRETCH = 2;
/** How far apart, in cells, two prints of a gallery may lie without other prints of it between them. */
const LARGEST_GAP_CELLS = 2.6;
/** Two prints lie heaped when one's photo covers more than this share of the other's. */
const HEAPED_SHARE = 0.75;

function modulo(value, size) {
  return ((value % size) + size) % size;
}

/** How far `to` lies from `from` each way, the short way round the repeating tile. */
function offsetOnTile(from, to, size) {
  const along = (distance) => modulo(distance + size / 2, size) - size / 2;
  return { x: along(to.x - from.x), y: along(to.y - from.y) };
}

/** `prints` in groups: any two that are `near` each other lie in one. */
function groupsOf(prints, near) {
  const left = new Set(prints);
  const groups = [];
  for (const print of left) {
    left.delete(print);
    const group = [print];
    for (const member of group) {
      for (const other of left) {
        if (!near(member, other)) continue;
        left.delete(other);
        group.push(other);
      }
    }
    groups.push(group);
  }
  return groups;
}

function hasThinPatch({ size, cellSize, placements }) {
  const step = cellSize / 2;
  const steps = Math.round(size / step);
  const stretchSteps = STRETCH_CELLS * 2;
  const counts = new Array(steps * steps).fill(0);
  for (const { x, y } of placements) {
    const column = Math.floor(x / step);
    const row = Math.floor(y / step);
    for (let up = 0; up < stretchSteps; up++) {
      for (let left = 0; left < stretchSteps; left++) counts[modulo(row - up, steps) * steps + modulo(column - left, steps)]++;
    }
  }
  return counts.some((count) => count < FEWEST_IN_STRETCH);
}

/** Whether a gallery's `prints` lie together, none cut off from the rest. */
function liesTogether(prints, { size, cellSize }) {
  const near = (a, b) => {
    const { x, y } = offsetOnTile(a, b, size);
    return Math.hypot(x, y) < LARGEST_GAP_CELLS * cellSize;
  };
  return groupsOf(prints, near).length === 1;
}

/** Whether the prints of a gallery's pile, and no others of its `prints`, lie heaped more than two together. */
function hasOnlyItsPile(prints, { size }) {
  const heaped = (a, b) => {
    const { x, y } = offsetOnTile(a, b, size);
    const across = Math.max(0, (a.width + b.width) / 2 - Math.abs(x));
    const down = Math.max(0, (a.height + b.height) / 2 - Math.abs(y));
    return across * down > HEAPED_SHARE * Math.min(a.width * a.height, b.width * b.height);
  };
  const papers = prints.filter((print) => print.format !== "negative");
  const heaps = groupsOf(papers, heaped).filter((group) => group.length > 2);
  return heaps.length === 1 && heaps[0].every((print) => print.inPile) && heaps[0].length === papers.filter((print) => print.inPile).length;
}

/** Whether a gallery's hero print, its largest, lies right above or below its `note`, where it keeps clear of it. */
function hasHeroByNote(prints, note, { size, cellSize }) {
  const longEdge = ({ width, height }) => Math.max(width, height);
  const hero = prints.reduce((largest, print) => (longEdge(print) > longEdge(largest) ? print : largest));
  return Math.abs(offsetOnTile(hero, note, size).x) < cellSize;
}

/** Whether `tile` has no thin patch and each gallery's prints lie together, with one pile and the hero print by the note. */
export function isWellArranged(tile) {
  if (hasThinPatch(tile)) return false;
  return tile.notes.every((note) => {
    const prints = tile.placements.filter(({ photo }) => photo.gallery.slug === note.gallery.slug);
    return liesTogether(prints, tile) && hasOnlyItsPile(prints, tile) && hasHeroByNote(prints, note, tile);
  });
}
