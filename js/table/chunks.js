import { createFilm, sizeFilm } from "./film.js";
import { createDecoration, sizePrint } from "./print.js";
import { createTitle, sizeTitle } from "./title.js";
import { addWear } from "./wear.js";

const CELLS_PER_CHUNK = 3;
/**
 * Prints stack from 1 to one more than this by elevation, across all chunks, over the gallery notes at 0 beneath them all;
 * `--top-stack`, one above, lifts a focused print or note over them all (css/table.css).
 */
const STACKING_STEPS = 1000;

const placements = new WeakMap();

/** The tile placement a print element shows (its photo, size, tilt, elevation and tone). */
export function placementOf(print) {
  return placements.get(print);
}

/** The `<img>` of a print element's photo. */
export function photoOf(print) {
  return print.querySelector(".print-photo");
}

/** The print element that `element` is or lies within, or null. */
export function printContaining(element) {
  return element?.closest(".print") ?? null;
}

/** The gallery note that `element` is, or null. */
export function noteContaining(element) {
  return element?.closest(".gallery-note") ?? null;
}

export function modulo(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

function createPhoto(placement) {
  const { photo, width, height } = placement;
  const image = document.createElement("img");
  image.className = "print-photo";
  image.alt = photo.alt || photo.title || `Photo from ${photo.gallery.name}`;
  image.draggable = false;
  image.tabIndex = 0;
  image.decoding = "async";
  sizePrint(image, width, height, placement);
  return image;
}

/** A pushpin through the print near its top, holding it down instead of tape. */
function createPin({ colour, spot }) {
  return createDecoration(`pin pin-${spot}`, `/textures/pin-${colour}.webp`);
}

function createTape({ piece, spot, angle }) {
  const tape = createDecoration(`tape tape-${spot}`, `/textures/tape-${piece}.webp`);
  tape.style.setProperty("--tape-angle", `${angle}deg`);
  return tape;
}

function createPrint(placement, chunkLeft, chunkTop) {
  const print = document.createElement("div");
  print.className = `print print-${placement.format}`;
  print.style.left = `${placement.x - chunkLeft}px`;
  print.style.top = `${placement.y - chunkTop}px`;
  print.style.setProperty("--tilt", `${placement.tilt}deg`);
  // A negative stacks by its elevation like any print, but thin film lying flat casts the shadow of the lowest.
  print.style.setProperty("--elevation", placement.format === "negative" ? 0 : placement.elevation);
  print.style.setProperty("--tone", placement.tone);
  print.style.setProperty("--stack", 1 + Math.round(placement.elevation * STACKING_STEPS));
  const image = createPhoto(placement);
  image.addEventListener("load", () => print.classList.add("is-loaded"), { once: true });
  image.src = placement.photo.thumb;
  print.append(image);
  if (placement.format === "negative") {
    print.dataset.process = placement.photo.process;
    const film = createFilm(placement);
    sizeFilm(film, placement.width, placement.height);
    print.append(film);
  }
  if (placement.writing) {
    const title = createTitle(placement);
    sizeTitle(title, placement, placement.width);
    print.append(title);
  }
  addWear(print, placement);
  if (placement.tape) print.append(createTape(placement.tape));
  if (placement.pin) print.append(createPin(placement.pin));
  placements.set(print, placement);
  return print;
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * A scrap of lined or blank paper, beneath the note's writing, with its own shadow on the table: the strip torn off each
 * of its torn edges is masked out of it, and the white, fibrous paper along that edge lies on it.
 */
function createScrap({ ruling, tear, torn }) {
  const scrap = document.createElement("span");
  scrap.className = "note-scrap";
  const paper = document.createElement("span");
  paper.className = `note-paper note-paper-${ruling}`;
  for (const [index, edge] of torn.entries()) {
    paper.style.setProperty(`--note-tear-${index + 1}`, `url("/textures/note-tear-${tear}-${edge}-gap.webp") var(--note-tear-at-${edge})`);
    paper.append(createDecoration(`note-tear note-tear-${edge}`, `/textures/note-tear-${tear}-${edge}.webp`));
  }
  scrap.append(paper);
  return scrap;
}

/** The pencilled doodle of a gallery's topic beside its name, drawn by `_includes/note-doodles.html` in a wobbly hand. */
function createDoodle(doodle, side, hand) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", `note-doodle note-doodle-${side}`);
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG, "use");
  use.setAttribute("href", `#doodle-${doodle}`);
  use.setAttribute("filter", `url(#pencil-hand-${hand})`);
  svg.append(use);
  return svg;
}

/** A gallery's name pencilled, and on some notes underlined, on a scrap of paper lying on the table, linking to the gallery. */
function createNote(note, chunkLeft, chunkTop) {
  const link = document.createElement("a");
  link.className = "gallery-note";
  link.href = note.gallery.url;
  link.draggable = false;
  link.style.left = `${note.x - chunkLeft}px`;
  link.style.top = `${note.y - chunkTop}px`;
  link.style.setProperty("--tilt", `${note.tilt}deg`);
  const { underline, hand } = note.pencil;
  const name = document.createElement("span");
  name.className = "note-name";
  // Inline, so a name broken over two lines is underlined along each.
  const text = document.createElement("span");
  text.className = underline ? `note-name-text note-underline-${underline}` : "note-name-text";
  text.textContent = note.gallery.name;
  name.append(text);
  link.append(createScrap(note.paper), name);
  if (note.gallery.doodle) link.append(createDoodle(note.gallery.doodle, note.doodleSide, hand));
  return link;
}

/**
 * Renders the tile repeated endlessly onto `surface`, a layer in table coordinates.
 * `render(view)` keeps exactly the chunks within the view plus one chunk of margin in the DOM.
 */
export function createChunkRenderer(surface, tile) {
  const chunksPerSide = Math.max(1, Math.round(tile.size / (tile.cellSize * CELLS_PER_CHUNK)));
  const chunkSize = tile.size / chunksPerSide;
  const tileChunks = Array.from({ length: chunksPerSide * chunksPerSide }, () => ({ notes: [], placements: [] }));
  const chunkAt = ({ x, y }) => {
    const column = Math.min(chunksPerSide - 1, Math.floor(x / chunkSize));
    const row = Math.min(chunksPerSide - 1, Math.floor(y / chunkSize));
    return tileChunks[row * chunksPerSide + column];
  };
  for (const note of tile.notes) chunkAt(note).notes.push(note);
  for (const placement of tile.placements) chunkAt(placement).placements.push(placement);

  surface.style.setProperty("--top-stack", STACKING_STEPS + 2);
  const rendered = new Map();

  function createChunk(column, row) {
    const tileColumn = modulo(column, chunksPerSide);
    const tileRow = modulo(row, chunksPerSide);
    const chunk = document.createElement("div");
    chunk.className = "chunk";
    // Placed without a transform, so a chunk doesn't stack on its own: notes lie beneath the prints of every chunk.
    chunk.style.left = `${column * chunkSize}px`;
    chunk.style.top = `${row * chunkSize}px`;
    const { notes, placements: chunkPlacements } = tileChunks[tileRow * chunksPerSide + tileColumn];
    for (const note of notes) chunk.append(createNote(note, tileColumn * chunkSize, tileRow * chunkSize));
    for (const placement of chunkPlacements) chunk.append(createPrint(placement, tileColumn * chunkSize, tileRow * chunkSize));
    return chunk;
  }

  function render(view) {
    const first = { column: Math.floor(view.x / chunkSize) - 1, row: Math.floor(view.y / chunkSize) - 1 };
    const last = {
      column: Math.floor((view.x + view.width) / chunkSize) + 1,
      row: Math.floor((view.y + view.height) / chunkSize) + 1,
    };
    const wanted = new Set();
    for (let row = first.row; row <= last.row; row++) {
      for (let column = first.column; column <= last.column; column++) {
        const key = `${column},${row}`;
        wanted.add(key);
        if (!rendered.has(key)) {
          const chunk = createChunk(column, row);
          rendered.set(key, chunk);
          surface.append(chunk);
        }
      }
    }
    for (const [key, chunk] of rendered) {
      if (!wanted.has(key)) {
        chunk.remove();
        rendered.delete(key);
      }
    }
  }

  return { render };
}
