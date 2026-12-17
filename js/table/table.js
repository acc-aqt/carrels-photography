import { layoutTile } from "./layout.js";
import { createChunkRenderer, modulo, noteContaining } from "./chunks.js";
import { createPan } from "./pan.js";
import { listenForDrags } from "./drag.js";
import { addPanningFeel } from "./panning.js";
import { createLift } from "./lift.js";
import { panToFocusedPrintsAndNotes } from "./focus.js";
import { phone } from "./media.js";

const PHONE_PRINT_SCALE = 0.65;
const GRAIN_SIZE = 256; // The tile size make_table_textures.py writes.

function readPhotos() {
  const galleries = JSON.parse(document.getElementById("table-galleries").textContent);
  return galleries.flatMap((gallery) =>
    gallery.photos.map((photo) => ({
      ...photo,
      gallery: { slug: gallery.slug, name: gallery.name, url: gallery.url },
      thumb: gallery.images + photo.thumb,
      grid: gallery.images + photo.grid,
    })),
  );
}

/** The table's grain, one texture tile larger than the table so it can shift by up to a tile as the table pans. */
function createGrain(element) {
  const grain = document.createElement("div");
  grain.className = "table-grain";
  grain.style.setProperty("--grain-size", `${GRAIN_SIZE}px`);
  element.append(grain);
  return ({ x, y }) => {
    grain.style.transform = `translate(${-modulo(x, GRAIN_SIZE)}px, ${-modulo(y, GRAIN_SIZE)}px)`;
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

  function render({ x, y }) {
    surface.style.transform = `translate(${-x}px, ${-y}px)`;
    moveGrain({ x, y });
    chunks.render({ x, y, width: element.clientWidth, height: element.clientHeight });
  }

  const pan = createPan(render);
  addEventListener("resize", () => render(pan.offset()));
  return { element, tile, pan };
}

const element = document.querySelector(".light-table");
element.hidden = false;
element.closest(".table-page").classList.add("has-table");
const table = createTable(element, readPhotos());
table.pan.panTo(Math.random() * table.tile.size, Math.random() * table.tile.size);

const lift = createLift(element);
panToFocusedPrintsAndNotes(element, table.pan);

const panningFeel = addPanningFeel(element, table.pan, { beforePan: () => lift.putBack() });

listenForDrags(element, {
  onDragStart: (event) => {
    lift.putBack();
    panningFeel.onDragStart(event);
  },
  onDragMove: (dx, dy) => {
    table.pan.panBy(-dx, -dy);
    panningFeel.onDragMove(dx, dy);
  },
  onDragEnd: (event) => panningFeel.onDragEnd(event),
  onTap: (event) => {
    const note = noteContaining(document.elementFromPoint(event.clientX, event.clientY));
    if (note && !lift.isLifted()) location.assign(note.href);
    else lift.tap(event);
  },
});

// A pointer's clicks on a gallery note are taps or drags (above), so a drag never follows its link; Enter still does.
element.addEventListener("click", (event) => {
  if (event.detail > 0 && noteContaining(event.target)) event.preventDefault();
});
