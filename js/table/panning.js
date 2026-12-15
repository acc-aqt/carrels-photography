// How panning feels beyond the drag itself: momentum after letting go, the scroll wheel, the arrow keys
// and a hint that the table can be dragged.

import { createMomentum } from "./momentum.js";
import { showHint } from "./hint.js";

const LINE_HEIGHT = 16;
const ARROW_STEP = 120;
const ARROW_DIRECTIONS = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

function wheelDistance(event) {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return { x: event.deltaX * LINE_HEIGHT, y: event.deltaY * LINE_HEIGHT };
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return { x: event.deltaX * innerWidth, y: event.deltaY * innerHeight };
  return { x: event.deltaX, y: event.deltaY };
}

/** Arrow keys pan only when nothing else has focus or focus is on the table, so other controls keep their keys. */
function isForTable(event, element) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  return event.target === document.body || element.contains(event.target);
}

/**
 * Adds the wheel, the arrow keys and the hint to `element`, calling `beforePan` before each of their pans.
 * Returns drag handlers for momentum and the hint, for the table's one `listenForDrags`.
 */
export function addPanningFeel(element, pan, { beforePan = () => {} } = {}) {
  const momentum = createMomentum(pan);
  const dismissHint = showHint(element);

  element.addEventListener("pointerdown", () => momentum.stop());
  element.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) return; // Pinch or Ctrl+wheel: leave zooming to the browser.
      event.preventDefault();
      momentum.stop();
      dismissHint();
      beforePan();
      const distance = wheelDistance(event);
      pan.panBy(distance.x, distance.y);
    },
    { passive: false },
  );

  document.addEventListener("keydown", (event) => {
    const direction = ARROW_DIRECTIONS[event.key];
    if (!direction || !isForTable(event, element)) return;
    event.preventDefault();
    momentum.stop();
    dismissHint();
    beforePan();
    pan.panBy(direction.x * ARROW_STEP, direction.y * ARROW_STEP);
  });

  return {
    onDragStart: dismissHint,
    onDragMove: (dx, dy) => momentum.track(dx, dy),
    onDragEnd: () => momentum.release(),
  };
}
