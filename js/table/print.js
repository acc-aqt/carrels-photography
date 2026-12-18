/**
 * The frame around the photo of a paper or instant print, on each side, as a share of the photo's width:
 * an even paper border, or an instant print's narrow sides and top and thick bottom.
 */
const FRAMES = {
  paper: { top: 0.04, side: 0.04, bottom: 0.04 },
  instant: { top: 0.06, side: 0.06, bottom: 0.22 },
};

/**
 * The negative a film-border print shows, by the photo's film format: its long side over its short side, and the film
 * around it in film units, 180 to the negative's short side, as on the Analog page (css/film.css): the rebate along
 * its long sides and the black between frames across its ends.
 */
const NEGATIVES = {
  "35mm": { aspect: 3 / 2, rebate: 40, end: 10 },
  120: { aspect: 1, rebate: 56, end: 10 },
};
export const FILM_UNITS_PER_SHORT_SIDE = 180;

/**
 * The frame around the photo area of `print`'s print, a placement or the format and photo of one, on each side in pixels,
 * for a `width` × `height` area. A film-border print is its film alone, without paper, whose rebate runs along
 * the negative's long sides: top and bottom on a wide or square one, left and right on a tall one.
 */
function frameOf(width, height, { format, photo }) {
  if (format !== "film-border") {
    const { top, side, bottom } = FRAMES[format];
    return { top: width * top, side: width * side, bottom: width * bottom };
  }
  const { rebate, end } = NEGATIVES[photo.format];
  const unit = Math.min(width, height) / FILM_UNITS_PER_SHORT_SIDE;
  const [across, along] = width >= height ? [rebate, end] : [end, rebate];
  return { top: across * unit, side: along * unit, bottom: across * unit };
}

/**
 * The size of the photo area of `print`'s print, a placement or the format and photo of one, whose long edge is `longEdge`.
 * A paper or instant print's area is the photo itself, its frame added around it. A film-border print's is its negative,
 * turned as the photo is, and the whole print, film included, is `longEdge` long, so it is no larger than others.
 */
export function photoArea(longEdge, print) {
  const { photo } = print;
  if (print.format !== "film-border") {
    const ratio = photo.width / photo.height;
    return ratio >= 1 ? { width: longEdge, height: longEdge / ratio } : { width: longEdge * ratio, height: longEdge };
  }
  const { aspect } = NEGATIVES[photo.format];
  const negative = photo.height > photo.width ? { width: 1, height: aspect } : { width: aspect, height: 1 };
  const paper = paperSize(negative.width, negative.height, print);
  const scale = longEdge / Math.max(paper.width, paper.height);
  return { width: negative.width * scale, height: negative.height * scale };
}

/** Sizes `element` as `print`'s print, a placement or the format and photo of one: a `width` × `height` photo area inside its frame. */
export function sizePrint(element, width, height, print) {
  const frame = frameOf(width, height, print);
  const top = Math.round(frame.top);
  const side = Math.round(frame.side);
  const bottom = Math.round(frame.bottom);
  Object.assign(element.style, {
    width: `${width + 2 * side}px`,
    height: `${height + top + bottom}px`,
    padding: `${top}px ${side}px ${bottom}px`,
  });
}

/** The size of `print`'s print, a placement or the format and photo of one, with a `width` × `height` photo area, frame included. */
function paperSize(width, height, print) {
  const { top, side, bottom } = frameOf(width, height, print);
  return { width: width + 2 * side, height: height + top + bottom };
}

/** The width of `print`'s print with a `width` × `height` photo area, frame included, divided by its height. */
export function paperAspect(width, height, print) {
  const paper = paperSize(width, height, print);
  return paper.width / paper.height;
}

/** The size of the largest photo area of `width` × `height`'s shape whose print of `print`, frame included, fits within `maxWidth` × `maxHeight`. */
export function fitPrint(width, height, print, maxWidth, maxHeight) {
  const paper = paperSize(width, height, print);
  const scale = Math.min(maxWidth / paper.width, maxHeight / paper.height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** How much taller than its photo area `print`'s print with a `width` × `height` area is than a paper print of that area. */
export function extraHeight(width, height, print) {
  const { top, bottom } = frameOf(width, height, print);
  return top + bottom - (FRAMES.paper.top + FRAMES.paper.bottom) * width;
}

/** A decorative image on a print, such as tape: hidden from assistive technology and never dragged. */
export function createDecoration(className, src) {
  const image = document.createElement("img");
  image.className = className;
  image.alt = "";
  image.setAttribute("aria-hidden", "true");
  image.draggable = false;
  image.decoding = "async";
  image.src = src;
  return image;
}
