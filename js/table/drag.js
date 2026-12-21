const DRAG_THRESHOLD = 5;

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Turns presses on `element` into drags and taps, and two fingers on it into pinches, except presses `ignore(event)`
 * leaves to the browser. A drag in progress gives way to a pinch, and the finger left after a pinch does nothing.
 */
export function listenForDrags(
  element,
  {
    onDragStart = () => {},
    onDragMove,
    onDragEnd = () => {},
    onTap = () => {},
    onPinchStart = () => {},
    onPinchMove = () => {},
    onPinchEnd = () => {},
    ignore = () => false,
  },
) {
  const down = new Map();
  let pointer = null;
  let pinch = null;

  function pinchState() {
    const [a, b] = down.values();
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), centre: midpoint(a, b) };
  }

  element.addEventListener("pointerdown", (event) => {
    if (down.size >= 2 || (event.pointerType === "mouse" && event.button !== 0) || ignore(event)) return;
    down.set(event.pointerId, { x: event.clientX, y: event.clientY });
    element.setPointerCapture(event.pointerId);
    if (down.size === 1) {
      pointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, dragging: false };
      return;
    }
    pointer = null;
    pinch = pinchState();
    onPinchStart(event);
  });

  element.addEventListener("pointermove", (event) => {
    if (!down.has(event.pointerId)) return;
    down.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch) {
      const next = pinchState();
      onPinchMove({
        scale: pinch.distance > 0 ? next.distance / pinch.distance : 1,
        centre: next.centre,
        dx: next.centre.x - pinch.centre.x,
        dy: next.centre.y - pinch.centre.y,
      });
      pinch = next;
      return;
    }
    if (event.pointerId !== pointer?.id) return;
    if (!pointer.dragging) {
      if (Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) <= DRAG_THRESHOLD) return;
      pointer.dragging = true;
      onDragStart(event);
    }
    onDragMove(event.clientX - pointer.x, event.clientY - pointer.y);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });

  function release(event) {
    if (!down.delete(event.pointerId)) return;
    if (pinch) {
      pinch = null;
      onPinchEnd(event);
      return;
    }
    if (event.pointerId !== pointer?.id) return;
    const { dragging } = pointer;
    pointer = null;
    if (dragging) onDragEnd(event);
    else if (event.type === "pointerup") onTap(event);
  }

  element.addEventListener("pointerup", release);
  element.addEventListener("pointercancel", release);
}
