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

const LOUPE_ZOOM = 3;
const LOUPE_IMAGE_STYLES = ["position", "top", "left", "width", "height", "transform", "objectFit"];

function createLoupe() {
  const loupe = document.createElement("div");
  loupe.className = "film-loupe";
  loupe.setAttribute("aria-hidden", "true");
  loupe.hidden = true;
  const view = document.createElement("div");
  view.className = "film-loupe-view";
  const image = document.createElement("img");
  image.alt = "";
  view.append(image);
  loupe.append(view);
  document.body.append(loupe);
  return loupe;
}

function showLoupe(loupe, link, event) {
  const frameImage = link.querySelector("img");
  if (!frameImage.classList.contains("is-loaded")) {
    loupe.hidden = true;
    return;
  }
  const view = loupe.firstElementChild;
  const image = view.firstElementChild;
  if (image.src !== frameImage.currentSrc) image.src = frameImage.currentSrc;
  const imageStyle = getComputedStyle(frameImage);
  LOUPE_IMAGE_STYLES.forEach((property) => {
    image.style[property] = imageStyle[property];
  });

  const frame = link.getBoundingClientRect();
  const radius = loupe.offsetWidth / 2 || 80;
  const x = event.clientX - frame.left;
  const y = event.clientY - frame.top;
  view.style.width = `${frame.width}px`;
  view.style.height = `${frame.height}px`;
  view.style.transform = `translate(${radius - x * LOUPE_ZOOM}px, ${radius - y * LOUPE_ZOOM}px) scale(${LOUPE_ZOOM})`;
  loupe.style.transform = `translate(${event.clientX - radius}px, ${event.clientY - radius}px)`;
  loupe.hidden = false;
}

function enableLoupe(sheet) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const loupe = createLoupe();
  const hide = () => {
    loupe.hidden = true;
  };

  sheet.addEventListener("pointermove", (event) => {
    const link = event.target.closest(".film-frame-link");
    const blocked = event.target.closest(".film-roll.is-dragging") || document.body.classList.contains("vbox-open");
    if (event.pointerType !== "mouse" || !link || blocked) {
      hide();
      return;
    }
    showLoupe(loupe, link, event);
  });
  sheet.addEventListener("pointerleave", hide);
  sheet.addEventListener("pointerdown", hide);
  sheet.addEventListener("click", hide);
  sheet.querySelectorAll(".film-roll").forEach((roll) => roll.addEventListener("scroll", hide));
  window.addEventListener("scroll", hide);
}

document.addEventListener("DOMContentLoaded", () => {
  const rolls = document.querySelectorAll(".film-roll");
  if (!rolls.length) return;
  rolls.forEach(enableMouseDrag);
  rolls.forEach(enableArrowKeys);
  rolls.forEach(scrollFocusedFrameIntoView);
  enableLoupe(document.querySelector(".film-sheet"));
});
