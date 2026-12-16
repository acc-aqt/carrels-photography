// js/film-strip.js: behaviour of the film-strip rolls.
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

const ROW_KEYS = { ArrowLeft: -1, ArrowRight: 1 };
const COLUMN_KEYS = { ArrowUp: -1, ArrowDown: 1 };

function enableArrowKeys(roll) {
  const strip = roll.querySelector(".film-strip");
  const links = [...roll.querySelectorAll(".film-frame-link")];

  roll.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const keys = getComputedStyle(strip).flexDirection === "column" ? COLUMN_KEYS : ROW_KEYS;
    const step = keys[event.key];
    if (!step) return;
    event.preventDefault();
    const target = links[links.indexOf(document.activeElement) + step];
    if (target) target.focus();
  });
}

function scrollFocusedFrameIntoView(roll) {
  roll.addEventListener("focusin", (event) => {
    const frame = event.target.closest(".film-frame");
    if (frame && event.target.matches(":focus-visible")) frame.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

const NEGATIVE_LAYERS = ["negative-invert", "negative-lift", "negative-orange"];

function addNegativeZone(roll) {
  for (const name of NEGATIVE_LAYERS) {
    const layer = document.createElement("div");
    layer.className = `negative-layer ${name}`;
    layer.setAttribute("aria-hidden", "true");
    roll.append(layer);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const rolls = document.querySelectorAll(".film-roll");
  if (!rolls.length) return;
  rolls.forEach(addNegativeZone);
  rolls.forEach(enableMouseDrag);
  rolls.forEach(enableArrowKeys);
  rolls.forEach(scrollFocusedFrameIntoView);
});
