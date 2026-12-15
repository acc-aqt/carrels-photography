// The home page's infinite table: wires the tile layout, chunk rendering, pan state and input.

import { layoutTile } from "./layout.js";
import { createChunkRenderer } from "./chunks.js";
import { createPan } from "./pan.js";
import { listenForDrags } from "./drag.js";
import { addPanningFeel } from "./panning.js";
import { createLift } from "./lift.js";
import { panToFocusedPrints } from "./focus.js";
import { phone } from "./media.js";

const PHONE_PRINT_SCALE = 0.65;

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

function createTable(element, photos) {
  const tile = layoutTile(photos, { scale: phone.matches ? PHONE_PRINT_SCALE : 1 });
  const surface = document.createElement("div");
  surface.className = "table-surface";
  element.append(surface);
  const chunks = createChunkRenderer(surface, tile);

  function render({ x, y }) {
    surface.style.transform = `translate(${-x}px, ${-y}px)`;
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
panToFocusedPrints(element, table.pan);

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
  onTap: (event) => lift.tap(event),
});
