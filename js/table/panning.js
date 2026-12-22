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

/**
 * Keys pan or zoom the table only when nothing else has focus or focus is on the table, so other controls keep their keys,
 * and never with Alt, Ctrl or Cmd, so the browser's shortcuts, such as its own zoom, keep theirs.
 */
export function isForTable(event, element) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return false;
  return event.target === document.body || element.contains(event.target);
}

export function wheelDistance(event) {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return { x: event.deltaX * LINE_HEIGHT, y: event.deltaY * LINE_HEIGHT };
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return { x: event.deltaX * innerWidth, y: event.deltaY * innerHeight };
  return { x: event.deltaX, y: event.deltaY };
}

/**
 * Adds the wheel, the arrow keys and the hint to `element`, calling `beforePan` before each of their pans.
 * Returns drag handlers for momentum and the hint, for the table's one `listenForDrags`, and a way to stop the momentum.
 */
export function addPanningFeel(element, pan, { beforePan = () => {} } = {}) {
  // Prints gliding under a still pointer don't rise (css/table.css), as while the table is dragged.
  const momentum = createMomentum(pan, { onGlide: (gliding) => element.classList.toggle("is-gliding", gliding) });
  const dismissHint = showHint(element);

  element.addEventListener("pointerdown", () => momentum.stop());
  element.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey || event.metaKey) return; // A trackpad pinch, or Ctrl or Cmd with the wheel, zooms (zooming.js).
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
    if (!direction || event.shiftKey || !isForTable(event, element)) return;
    event.preventDefault();
    momentum.stop();
    dismissHint();
    beforePan();
    pan.panBy(direction.x * ARROW_STEP, direction.y * ARROW_STEP);
  });

  return {
    stopMomentum: () => momentum.stop(),
    onDragStart: dismissHint,
    onDragMove: (dx, dy) => momentum.track(dx, dy),
    onDragEnd: () => momentum.release(),
  };
}
