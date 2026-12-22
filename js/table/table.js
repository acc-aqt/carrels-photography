import { layoutTile } from "./layout.js";
import { createChunkRenderer, modulo, noteContaining } from "./chunks.js";
import { createPan } from "./pan.js";
import { listenForDrags } from "./drag.js";
import { addPanningFeel } from "./panning.js";
import { addZooming } from "./zooming.js";
import { createLift } from "./lift.js";
import { panToFocusedPrintsAndNotes } from "./focus.js";
import { phone } from "./media.js";
import { viewBelowHeader } from "./view.js";

const PHONE_PRINT_SCALE = 0.5;
/** How far, in cells, a visit's first gallery note lies at least from the view's sides, and from its top and bottom. */
const NOTE_MARGIN_CELLS = { x: 1.5, y: 1 };
const GRAIN_SIZE = 256; // The tile size scripts/make_table_textures.py writes.

function readPhotos() {
  const galleries = JSON.parse(document.getElementById("table-galleries").textContent);
  return galleries.flatMap((gallery) =>
    gallery.photos.map((photo) => ({
      ...photo,
      gallery: { slug: gallery.slug, name: gallery.name, url: gallery.url, doodle: gallery.doodle, tier: gallery.tier },
      thumb: gallery.images + photo.thumb,
      grid: gallery.images + photo.grid,
    })),
  );
}

/** The table's grain, shrinking with the prints as the table zooms out, one texture tile larger than the table so it can shift by up to a tile as the table pans. */
function createGrain(element) {
  const grain = document.createElement("div");
  grain.className = "table-grain";
  grain.style.setProperty("--grain-size", `${GRAIN_SIZE}px`);
  element.append(grain);
  return ({ x, y, zoom }) => {
    const size = GRAIN_SIZE * zoom;
    grain.style.setProperty("--grain-size", `${size}px`);
    grain.style.transform = `translate(${-modulo(x * zoom, size)}px, ${-modulo(y * zoom, size)}px)`;
  };
}

/** The lamp's light, fixed in the view over the table and its prints while they pan beneath it. */
function createLamp() {
  const lamp = document.createElement("div");
  lamp.className = "table-lamp";
  lamp.setAttribute("aria-hidden", "true");
  return lamp;
}

/**
 * Where a visit starts: the top left of the table's view, at a random point from which a random gallery note of the
 * nearest tier lies in full view, clear of the view's edges and the header, so a visitor sees at once whose prints lie
 * around them. The view reaches from the note towards the tile's middle, where the nearest tier's other areas lie.
 * `view` is the part of the view below the header, its top measured from the table's.
 */
function startingPoint({ notes, size, cellSize }, view) {
  const nearestTier = Math.min(...notes.map((note) => note.gallery.tier));
  const candidates = notes.filter((note) => note.gallery.tier === nearestTier);
  const note = candidates[Math.floor(Math.random() * candidates.length)];
  // The note's point in the view: at least `margin` from its edges, in the half of the room nearer the tile's middle.
  const along = (noteAt, viewStart, viewLength, margin) => {
    const room = viewLength - 2 * margin;
    if (room <= 0) return noteAt - viewStart - viewLength / 2;
    const share = (noteAt < size / 2 ? 0 : 0.5) + Math.random() / 2;
    return noteAt - viewStart - margin - share * room;
  };
  return {
    x: along(note.x, 0, view.width, NOTE_MARGIN_CELLS.x * cellSize),
    y: along(note.y, view.top, view.height, NOTE_MARGIN_CELLS.y * cellSize),
  };
}

function createTable(element, photos) {
  const scale = phone.matches ? PHONE_PRINT_SCALE : 1;
  const tile = layoutTile(photos, { scale });
  const moveGrain = createGrain(element);
  const surface = document.createElement("div");
  surface.className = "table-surface";
  surface.style.setProperty("--print-scale", scale);
  element.append(surface);
  const chunks = createChunkRenderer(surface, tile);
  element.append(createLamp());

  function render({ x, y, zoom }) {
    surface.style.transform = `scale(${zoom}) translate(${-x}px, ${-y}px)`;
    moveGrain({ x, y, zoom });
    chunks.render({ x, y, width: element.clientWidth / zoom, height: element.clientHeight / zoom });
  }

  const pan = createPan(render);
  addEventListener("resize", () => pan.panBy(0, 0));
  return { element, tile, pan };
}

const element = document.querySelector(".light-table");
element.hidden = false;
element.closest(".table-page").classList.add("has-table");
const table = createTable(element, readPhotos());
const belowHeader = viewBelowHeader(element);
const start = startingPoint(table.tile, {
  top: belowHeader.top - element.getBoundingClientRect().top,
  width: belowHeader.width,
  height: belowHeader.height,
});
table.pan.panTo(start.x, start.y);

const lift = createLift(element, { zoom: table.pan.zoom });
panToFocusedPrintsAndNotes(element, table.pan);

const panningFeel = addPanningFeel(element, table.pan, { beforePan: () => lift.putBack() });
const zooming = addZooming(element, table.pan, {
  beforeZoom: () => {
    lift.putBack();
    panningFeel.stopMomentum();
  },
});

/** Whether the click that follows a press just handled as a tap or drag is still to come. */
let pressJustHandled = false;
function handledPress() {
  pressJustHandled = true;
  setTimeout(() => (pressJustHandled = false));
}

listenForDrags(element, {
  // A modified click on a gallery note opens it in a new tab or window, as on any link.
  ignore: (event) => noteContaining(event.target) !== null && (event.metaKey || event.ctrlKey || event.shiftKey),
  onDragStart: (event) => {
    element.classList.add("is-dragged");
    lift.putBack();
    panningFeel.onDragStart(event);
  },
  onDragMove: (dx, dy) => {
    table.pan.panBy(-dx, -dy);
    panningFeel.onDragMove(dx, dy);
  },
  onDragEnd: (event) => {
    element.classList.remove("is-dragged");
    handledPress();
    panningFeel.onDragEnd(event);
  },
  onPinchStart: (event) => {
    element.classList.add("is-dragged");
    zooming.onPinchStart(event);
  },
  onPinchMove: zooming.onPinchMove,
  onPinchEnd: (event) => {
    element.classList.remove("is-dragged");
    handledPress();
    zooming.onPinchEnd(event);
  },
  onTap: (event) => {
    handledPress();
    const note = noteContaining(document.elementFromPoint(event.clientX, event.clientY));
    if (note && !lift.isLifted()) location.assign(note.href);
    else lift.tap(event);
  },
});

// A press on a gallery note is a tap or a drag (above), so its click never follows the link a second time or after a drag.
// Other clicks, such as Enter or a screen reader's, follow it.
element.addEventListener("click", (event) => {
  if (pressJustHandled && noteContaining(event.target)) event.preventDefault();
});
