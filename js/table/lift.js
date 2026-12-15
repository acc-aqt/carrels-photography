// Lifting: bringing one print forward, straight and enlarged with its grid image and a caption.
// The lifted print is a copy laid over the table, so it survives its chunk being removed.

import { placementOf } from "./chunks.js";

const BORDER = 0.04;
const CAPTION_HEIGHT = 48;

function fitWithin(placement, maxWidth, maxHeight) {
  const scale = Math.min(maxWidth / placement.width, maxHeight / placement.height);
  return { width: Math.round(placement.width * scale), height: Math.round(placement.height * scale) };
}

function createCaption(photo) {
  const caption = document.createElement("figcaption");
  if (photo.title) {
    const title = document.createElement("span");
    title.textContent = photo.title;
    const separator = document.createElement("span");
    separator.textContent = " · ";
    separator.setAttribute("aria-hidden", "true");
    caption.append(title, separator);
  }
  const link = document.createElement("a");
  link.href = photo.gallery.url;
  link.textContent = photo.gallery.name;
  const arrow = document.createElement("span");
  arrow.textContent = " →";
  arrow.setAttribute("aria-hidden", "true");
  link.append(arrow);
  caption.append(link);
  return caption;
}

function createLiftedPrint(source) {
  const placement = placementOf(source);
  const figure = document.createElement("figure");
  figure.className = "lifted-print";
  figure.tabIndex = -1;
  const image = document.createElement("img");
  image.alt = source.alt;
  image.src = source.src;
  const grid = new Image();
  grid.addEventListener("load", () => (image.src = grid.src), { once: true });
  grid.src = placement.photo.grid;
  figure.append(image, createCaption(placement.photo));
  return { figure, image, placement };
}

export function createLift(table) {
  const layer = document.createElement("div");
  layer.className = "lift-layer";
  table.after(layer);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let lifted = null;

  function size() {
    const isPhone = matchMedia("(max-width: 767px)").matches;
    const { width, height } = fitWithin(
      lifted.placement,
      layer.clientWidth * (isPhone ? 0.9 : 0.8) / (1 + 2 * BORDER),
      (layer.clientHeight * 0.85 - CAPTION_HEIGHT) / (1 + 2 * BORDER),
    );
    const border = Math.round(width * BORDER);
    Object.assign(lifted.image.style, {
      width: `${width + 2 * border}px`,
      height: `${height + 2 * border}px`,
      padding: `${border}px`,
    });
  }

  /** Moves `image` between where the source print lies on the table and where it is now. */
  function animateFromSource(liftedPrint, direction) {
    if (reduceMotion.matches || !liftedPrint.source.isConnected) return null;
    const from = liftedPrint.source.getBoundingClientRect();
    const to = liftedPrint.image.getBoundingClientRect();
    const scale = liftedPrint.source.offsetWidth / liftedPrint.image.offsetWidth;
    const dx = from.x + from.width / 2 - (to.x + to.width / 2);
    const dy = from.y + from.height / 2 - (to.y + to.height / 2);
    const onTable = { transform: `translate(${dx}px, ${dy}px) rotate(${liftedPrint.placement.tilt}deg) scale(${scale})` };
    const keyframes = direction === "up" ? [onTable, { transform: "none" }] : [{ transform: "none" }, onTable];
    liftedPrint.figure.querySelector("figcaption").animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 250,
      direction: direction === "up" ? "normal" : "reverse",
      fill: "both",
    });
    return liftedPrint.image.animate(keyframes, { duration: 300, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" });
  }

  function finishPutBack(liftedPrint) {
    const hadFocus = liftedPrint.figure.contains(document.activeElement);
    liftedPrint.figure.remove();
    if (lifted?.source === liftedPrint.source) return;
    liftedPrint.source.classList.remove("is-lifted");
    if (hadFocus && liftedPrint.source.isConnected) liftedPrint.source.focus({ preventScroll: true });
  }

  function lift(source, { focus = false } = {}) {
    const previous = lifted;
    lifted = { source, ...createLiftedPrint(source) };
    if (previous) {
      previous.figure.remove();
      previous.source.classList.remove("is-lifted");
    }
    layer.append(lifted.figure);
    layer.classList.add("is-active");
    source.classList.add("is-lifted");
    size();
    if (focus) lifted.figure.focus({ preventScroll: true });
    animateFromSource(lifted, "up");
  }

  function putBack() {
    if (!lifted) return;
    const liftedPrint = lifted;
    lifted = null;
    layer.classList.remove("is-active");
    const animation = animateFromSource(liftedPrint, "down");
    if (animation) animation.finished.then(() => finishPutBack(liftedPrint));
    else finishPutBack(liftedPrint);
  }

  /** A click or tap on the table: lifts the print under the pointer, or puts the lifted one back. */
  function tap(event) {
    const print = document.elementFromPoint(event.clientX, event.clientY)?.closest(".print");
    if (print && table.contains(print)) lift(print);
    else putBack();
  }

  addEventListener("resize", () => lifted && size());
  addEventListener("keydown", (event) => {
    if (event.key === "Escape") putBack();
  });
  table.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.matches(".print")) lift(event.target, { focus: true });
  });

  return { putBack, tap };
}
