import { layoutTile } from "./layout.js";
import { createChunkRenderer, modulo, noteContaining } from "./chunks.js";
import { createPan } from "./pan.js";
import { listenForDrags } from "./drag.js";
import { addPanningFeel } from "./panning.js";
import { addZooming } from "./zooming.js";
import { createLift } from "./lift.js";
import { panToFocusedPrintsAndNotes } from "./focus.js";
import { phone } from "./media.js";

const PHONE_PRINT_SCALE = 0.5;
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
 * Where a visit starts: the top left of a view of `width` and `height` at a random point within the tile's `middle`,
 * a cell clear of its edges, so only the nearest tier's prints show; at the middle's centre if the view is larger.
 */
function startingPoint({ middle, cellSize }, width, height) {
  const along = (start, length, viewLength) => {
    const room = length - 2 * cellSize - viewLength;
    return room > 0 ? start + cellSize + Math.random() * room : start + (length - viewLength) / 2;
  };
  return { x: along(middle.x, middle.width, width), y: along(middle.y, middle.height, height) };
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
const start = startingPoint(table.tile, element.clientWidth, element.clientHeight);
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
    lift.putBack();
    panningFeel.onDragStart(event);
  },
  onDragMove: (dx, dy) => {
    table.pan.panBy(-dx, -dy);
    panningFeel.onDragMove(dx, dy);
  },
  onDragEnd: (event) => {
    handledPress();
    panningFeel.onDragEnd(event);
  },
  onPinchStart: zooming.onPinchStart,
  onPinchMove: zooming.onPinchMove,
  onPinchEnd: (event) => {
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
