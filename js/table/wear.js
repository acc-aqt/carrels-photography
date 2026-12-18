// A print's wear: its creases and its tear, drawn with decorative images and a mask.

import { createDecoration, paperAspect } from "./print.js";

/** The light and shadow of a print's creases, laid over the whole print. */
function createCrease({ map }) {
  return createDecoration("crease", `/textures/crease-${map}.webp`);
}

/** The white, fibrous paper along a print's torn edge. */
function createTornEdge({ shape, edge }) {
  return createDecoration(`tear tear-${edge}`, `/textures/tear-${shape}-${edge}.webp`);
}

/** Masks the torn-out piece of a placement's tear out of `element`, a print or the layers of a lifted print, so whatever is below shows. */
export function tearAway(element, { tear: { shape, edge, along }, width, height, format, photo }) {
  element.classList.add("is-torn", `is-torn-${edge}`);
  element.style.setProperty("--tear-gap", `url("/textures/tear-${shape}-${edge}-gap.webp")`);
  element.style.setProperty("--tear-along", along);
  element.style.setProperty("--paper-aspect", paperAspect(width, height, { format, photo }));
}

/** Gives `element`, a print or the wear layer of a lifted print, the creases and tear of a placement on the table. */
export function addWear(element, placement) {
  if (placement.crease) element.append(createCrease(placement.crease));
  if (placement.tear) {
    tearAway(element, placement);
    element.append(createTornEdge(placement.tear));
  }
}
