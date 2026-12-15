// js/film-strip.js: behaviour of the film-strip rolls (drag, keyboard and loupe come here).
const DRAG_THRESHOLD = 5;

function enableMouseDrag(roll) {
  let pointerId = null;
  let startX = 0;
  let startScroll = 0;
  let dragged = false;

  roll.addEventListener("dragstart", (event) => event.preventDefault());

  roll.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startScroll = roll.scrollLeft;
    dragged = false;
  });

  roll.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointerId) return;
    const distance = event.clientX - startX;
    if (!dragged && Math.abs(distance) < DRAG_THRESHOLD) return;
    if (!dragged) {
      dragged = true;
      roll.setPointerCapture(pointerId);
      roll.classList.add("is-dragging");
    }
    roll.scrollLeft = startScroll - distance;
  });

  const endDrag = (event) => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    roll.classList.remove("is-dragging");
  };
  roll.addEventListener("pointerup", endDrag);
  roll.addEventListener("pointercancel", endDrag);

  roll.addEventListener(
    "click",
    (event) => {
      if (!dragged) return;
      dragged = false;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
}

document.addEventListener("DOMContentLoaded", () => {
  const rolls = document.querySelectorAll(".film-roll");
  if (!rolls.length) return;
  rolls.forEach(enableMouseDrag);
});
