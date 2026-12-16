// The signs of handling a print may carry: creases, a tear and a pin. All are decorative images.

import { createDecoration } from "./print.js";

/** The light and shadow of a print's creases, laid over the whole print. */
function createCrease({ map, flipX, flipY }) {
  const crease = createDecoration("crease", `/textures/crease-${map}.webp`);
  crease.style.setProperty("--crease-x", flipX ? -1 : 1);
  crease.style.setProperty("--crease-y", flipY ? -1 : 1);
  return crease;
}

/** A pushpin through the print near its top. */
export function createPin({ colour, spot }) {
  return createDecoration(`pin pin-${spot}`, `/textures/pin-${colour}.webp`);
}

/** The white, fibrous paper along a print's torn edge. */
function createTornEdge({ shape, edge }) {
  return createDecoration(`tear tear-${edge}`, `/textures/tear-${shape}-${edge}.webp`);
}

/** Cuts the torn-out piece away from `element`, a print or the layers of a lifted print, so whatever is below shows. */
export function tearAway(element, { shape, edge, along }) {
  element.classList.add("is-torn", `is-torn-${edge}`);
  element.style.setProperty("--tear-gap", `url("/textures/tear-${shape}-${edge}-gap.webp")`);
  element.style.setProperty("--tear-along", along);
}

/** Gives `element`, a print or the wear layer of a lifted print, the creases and tear of a placement on the table. */
export function addWear(element, { crease, tear }) {
  if (crease) element.append(createCrease(crease));
  if (tear) {
    tearAway(element, tear);
    element.append(createTornEdge(tear));
  }
}
