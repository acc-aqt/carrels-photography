// The lifted print is a copy laid over the table, so it survives its chunk being removed.

import { photoOf, placementOf, printContaining } from "./chunks.js";
import { phone, reducedMotion } from "./media.js";
import { createFilm, sizeFilm } from "./film.js";
import { createDecoration, fitPrint, sizePrint } from "./print.js";
import { createTitle, sizeTitle } from "./title.js";
import { addWear, tearAway } from "./wear.js";
import { viewBelowHeader } from "./view.js";

/** `boxShadow` with every length divided by `scale`, so it looks the same on an element scaled by `scale`. */
function unscaledShadow(boxShadow, scale) {
  return boxShadow.replace(/(-?[\d.]+)px/g, (_, length) => `${Number(length) / scale}px`);
}

/** `text` and the pipe that parts it from what follows in a caption; `unseen`, for screen readers only. */
function captionPart(text, { unseen = false } = {}) {
  const part = document.createElement("span");
  part.textContent = text;
  const separator = document.createElement("span");
  separator.textContent = " | ";
  separator.setAttribute("aria-hidden", "true");
  if (unseen) for (const span of [part, separator]) span.className = "sr-only";
  return [part, separator];
}

/** The caption below a lifted print. A title written on the print is not shown again, only told to screen readers. */
function createCaption({ photo, writing }) {
  const caption = document.createElement("figcaption");
  if (writing) {
    caption.append(...captionPart(photo.title, { unseen: true }));
    const rest = photo.caption.slice(`${photo.title} | `.length);
    if (rest) caption.append(...captionPart(rest));
  } else if (photo.caption) {
    caption.append(...captionPart(photo.caption));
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

/** The same tear as the print on the table, in a layer laid over the lifted photo. Pins and tape stay behind. */
function createWear(placement) {
  const layer = document.createElement("div");
  layer.className = "lifted-wear";
  addWear(layer, placement);
  return layer;
}

/** A lifted negative's photo and film again, turned negative, laid over its positive to fade from and back to (css/table.css). */
function createNegative(placement, src) {
  const layer = document.createElement("div");
  layer.className = "lifted-negative";
  layer.dataset.process = placement.photo.process;
  layer.setAttribute("aria-hidden", "true");
  const image = createDecoration("lifted-negative-photo", src);
  const film = createFilm(placement);
  layer.append(image, film);
  return { layer, image, film };
}

function createLiftedPrint(source) {
  const placement = placementOf(source);
  const sourcePhoto = photoOf(source);
  const figure = document.createElement("figure");
  figure.className = `lifted-print lifted-print-${placement.format}`;
  figure.style.setProperty("--tone", placement.tone);
  figure.tabIndex = -1;
  const image = document.createElement("img");
  image.className = "lifted-photo";
  image.alt = sourcePhoto.alt;
  image.src = sourcePhoto.src;
  if (placement.tear) tearAway(image, placement);
  const isNegative = placement.format === "negative";
  // Lifted, a negative shows its photo positive inside its film, which lies in the wear's layer, so it moves with the photo.
  const film = isNegative ? createFilm(placement) : null;
  const negative = isNegative ? createNegative(placement, sourcePhoto.src) : null;
  const grid = new Image();
  grid.addEventListener(
    "load",
    () => {
      image.src = grid.src;
      if (negative) negative.image.src = grid.src;
    },
    { once: true },
  );
  grid.src = placement.photo.grid;
  const paper = document.createElement("div");
  paper.className = "lifted-paper";
  const wear = createWear(placement);
  if (film) wear.prepend(film);
  // A written title lies in the wear's layer too, beneath any tear.
  const title = placement.writing ? createTitle(placement) : null;
  if (title) wear.prepend(title);
  paper.append(image, wear);
  if (negative) paper.append(negative.layer);
  figure.append(paper, createCaption(placement));
  return { figure, image, wear, film, title, negative, placement };
}

/** The height `caption` takes below its print, as wrapped: a long one runs to two lines or more on a phone. */
function captionHeight(caption) {
  return caption.offsetHeight + parseFloat(getComputedStyle(caption).marginTop);
}

/** Lifts prints off `table`, which shows at `zoom()` times its usual size. */
export function createLift(table, { zoom }) {
  const layer = document.createElement("div");
  layer.className = "lift-layer";
  table.after(layer);
  let lifted = null;

  function size() {
    const { placement } = lifted;
    const { width, height } = fitPrint(
      placement.width,
      placement.height,
      placement,
      layer.clientWidth * (phone.matches ? 0.9 : 0.8),
      viewBelowHeader(layer).height * 0.85 - captionHeight(lifted.figure.querySelector("figcaption")),
    );
    sizePrint(lifted.image, width, height, placement);
    if (lifted.film) sizeFilm(lifted.film, width, height);
    if (lifted.title) sizeTitle(lifted.title, placement, width);
    if (lifted.negative) {
      sizePrint(lifted.negative.image, width, height, placement);
      sizeFilm(lifted.negative.film, width, height);
    }
  }

  /** Moves `image` between where the source print lies on the table and where it is now. */
  function animateFromSource(liftedPrint, direction) {
    if (reducedMotion.matches || !liftedPrint.source.isConnected) return null;
    const from = liftedPrint.source.getBoundingClientRect();
    const to = liftedPrint.image.getBoundingClientRect();
    const scale = (liftedPrint.source.offsetWidth * zoom()) / liftedPrint.image.offsetWidth;
    const dx = from.x + from.width / 2 - (to.x + to.width / 2);
    const dy = from.y + from.height / 2 - (to.y + to.height / 2);
    const onTable = {
      transform: `translate(${dx}px, ${dy}px) rotate(${liftedPrint.placement.tilt}deg) scale(${scale})`,
      // The print's shadow as it shows on the table, zoomed with it.
      boxShadow: unscaledShadow(getComputedStyle(liftedPrint.source).boxShadow, scale / zoom()),
    };
    const lifted = { transform: "none", boxShadow: getComputedStyle(liftedPrint.image).boxShadow };
    const keyframes = direction === "up" ? [onTable, lifted] : [lifted, onTable];
    const movement = { duration: 300, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" };
    liftedPrint.figure.querySelector("figcaption").animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 250,
      direction: direction === "up" ? "normal" : "reverse",
      fill: "both",
    });
    liftedPrint.wear.animate(keyframes.map(({ transform }) => ({ transform })), movement);
    // A negative fades to its positive as it is lifted, and back as it is put back.
    const negativeOpacity = direction === "up" ? [1, 0] : [0, 1];
    liftedPrint.negative?.layer.animate(
      keyframes.map(({ transform }, index) => ({ transform, opacity: negativeOpacity[index] })),
      movement,
    );
    return liftedPrint.image.animate(keyframes, movement);
  }

  function finishPutBack(liftedPrint) {
    const hadFocus = liftedPrint.figure.contains(document.activeElement);
    liftedPrint.figure.remove();
    if (lifted?.source === liftedPrint.source) return;
    liftedPrint.source.classList.remove("is-lifted");
    if (hadFocus && liftedPrint.source.isConnected) photoOf(liftedPrint.source).focus({ preventScroll: true });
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
    const print = printContaining(document.elementFromPoint(event.clientX, event.clientY));
    if (print && table.contains(print)) lift(print);
    else putBack();
  }

  addEventListener("resize", () => lifted && size());
  addEventListener("keydown", (event) => {
    if (event.key === "Escape") putBack();
  });
  table.addEventListener("keydown", (event) => {
    const print = printContaining(event.target);
    if (event.key === "Enter" && print) lift(print, { focus: true });
  });

  return { putBack, tap, isLifted: () => lifted !== null };
}
