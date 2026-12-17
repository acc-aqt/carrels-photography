import { createDecoration, sizePrint } from "./print.js";
import { addWear } from "./wear.js";

const CELLS_PER_CHUNK = 3;
/** Prints stack from 0 to this by elevation; `--top-stack`, one above, lifts a focused print over them all (css/home.css). */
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

function createPhoto(photo, width, height) {
  const image = document.createElement("img");
  image.className = "print-photo";
  image.alt = photo.alt || photo.title || `Photo from ${photo.gallery.name}`;
  image.draggable = false;
  image.tabIndex = 0;
  image.decoding = "async";
  sizePrint(image, width, height);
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
  print.className = "print";
  print.style.left = `${placement.x - chunkLeft}px`;
  print.style.top = `${placement.y - chunkTop}px`;
  print.style.setProperty("--tilt", `${placement.tilt}deg`);
  print.style.setProperty("--elevation", placement.elevation);
  print.style.setProperty("--tone", placement.tone);
  print.style.setProperty("--stack", Math.round(placement.elevation * STACKING_STEPS));
  const image = createPhoto(placement.photo, placement.width, placement.height);
  image.addEventListener("load", () => print.classList.add("is-loaded"), { once: true });
  image.src = placement.photo.thumb;
  print.append(image);
  addWear(print, placement);
  if (placement.tape) print.append(createTape(placement.tape));
  if (placement.pin) print.append(createPin(placement.pin));
  placements.set(print, placement);
  return print;
}

/** A gallery's name pencilled on the table, linking to the gallery. */
function createNote(note, chunkLeft, chunkTop) {
  const link = document.createElement("a");
  link.className = "gallery-note";
  link.href = note.gallery.url;
  link.textContent = note.gallery.name;
  link.draggable = false;
  link.style.left = `${note.x - chunkLeft}px`;
  link.style.top = `${note.y - chunkTop}px`;
  link.style.setProperty("--tilt", `${note.tilt}deg`);
  return link;
}

/**
 * Renders the tile repeated endlessly onto `surface`, a layer in table coordinates.
 * `render(view)` keeps exactly the chunks within the view plus one chunk of margin in the DOM.
 * Each chunk's gallery notes go in a layer of their own beneath every chunk's prints, since each chunk stacks on its own.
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

  surface.style.setProperty("--top-stack", STACKING_STEPS + 1);
  const noteLayer = document.createElement("div");
  noteLayer.className = "note-layer";
  surface.append(noteLayer);
  const rendered = new Map();

  function chunkElement(column, row) {
    const element = document.createElement("div");
    element.className = "chunk";
    element.style.transform = `translate(${column * chunkSize}px, ${row * chunkSize}px)`;
    return element;
  }

  /** A chunk's prints, and its gallery notes for the note layer. */
  function createChunk(column, row) {
    const tileColumn = modulo(column, chunksPerSide);
    const tileRow = modulo(row, chunksPerSide);
    const { notes, placements: chunkPlacements } = tileChunks[tileRow * chunksPerSide + tileColumn];
    const prints = chunkElement(column, row);
    for (const placement of chunkPlacements) prints.append(createPrint(placement, tileColumn * chunkSize, tileRow * chunkSize));
    const notesElement = chunkElement(column, row);
    for (const note of notes) notesElement.append(createNote(note, tileColumn * chunkSize, tileRow * chunkSize));
    return { prints, notes: notesElement };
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
          noteLayer.append(chunk.notes);
          surface.append(chunk.prints);
        }
      }
    }
    for (const [key, chunk] of rendered) {
      if (!wanted.has(key)) {
        chunk.prints.remove();
        chunk.notes.remove();
        rendered.delete(key);
      }
    }
  }

  return { render };
}
