// The signs of handling a print may carry: creases, a tear and a pin. All are decorative images.

import { createDecoration } from "./print.js";

/** The light and shadow of a print's creases, laid over the whole print. */
export function createCrease({ map, flipX, flipY }) {
  const crease = createDecoration("crease", `/textures/crease-${map}.webp`);
  crease.style.setProperty("--crease-x", flipX ? -1 : 1);
  crease.style.setProperty("--crease-y", flipY ? -1 : 1);
  return crease;
}
