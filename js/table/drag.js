const DRAG_THRESHOLD = 5;

/** Turns presses on `element` into drags and taps, except those `ignore(event)` leaves to the browser. */
export function listenForDrags(
  element,
  { onDragStart = () => {}, onDragMove, onDragEnd = () => {}, onTap = () => {}, ignore = () => false },
) {
  let pointer = null;

  element.addEventListener("pointerdown", (event) => {
    if (pointer || (event.pointerType === "mouse" && event.button !== 0) || ignore(event)) return;
    pointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, dragging: false };
    element.setPointerCapture(event.pointerId);
  });

  element.addEventListener("pointermove", (event) => {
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
    if (event.pointerId !== pointer?.id) return;
    const { dragging } = pointer;
    pointer = null;
    if (dragging) onDragEnd(event);
    else if (event.type === "pointerup") onTap(event);
  }

  element.addEventListener("pointerup", release);
  element.addEventListener("pointercancel", release);
}
