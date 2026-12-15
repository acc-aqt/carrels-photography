// How panning feels beyond the drag itself: momentum after letting go, and the scroll wheel.

import { listenForDrags } from "./drag.js";
import { createMomentum } from "./momentum.js";

const LINE_HEIGHT = 16;

function wheelDistance(event) {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return { x: event.deltaX * LINE_HEIGHT, y: event.deltaY * LINE_HEIGHT };
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return { x: event.deltaX * innerWidth, y: event.deltaY * innerHeight };
  return { x: event.deltaX, y: event.deltaY };
}

export function addPanningFeel(element, pan) {
  const momentum = createMomentum(pan);

  element.addEventListener("pointerdown", () => momentum.stop());
  listenForDrags(element, {
    onDragMove: (dx, dy) => momentum.track(dx, dy),
    onDragEnd: () => momentum.release(),
  });

  element.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) return; // Pinch or Ctrl+wheel: leave zooming to the browser.
      event.preventDefault();
      momentum.stop();
      const distance = wheelDistance(event);
      pan.panBy(distance.x, distance.y);
    },
    { passive: false },
  );
}
