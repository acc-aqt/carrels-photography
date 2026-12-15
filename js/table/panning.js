// How panning feels beyond the drag itself: momentum after letting go.

import { listenForDrags } from "./drag.js";
import { createMomentum } from "./momentum.js";

export function addPanningFeel(element, pan) {
  const momentum = createMomentum(pan);

  element.addEventListener("pointerdown", () => momentum.stop());
  listenForDrags(element, {
    onDragMove: (dx, dy) => momentum.track(dx, dy),
    onDragEnd: () => momentum.release(),
  });
}
