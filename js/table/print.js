/**
 * The frame around the photo of a paper, deckle-edge or instant print, on each side, as a share of the photo's width:
 * an even paper border, a deckle-edge print's a little wider, or an instant print's narrow sides and top and thick bottom.
 */
const FRAMES = {
  paper: { top: 0.04, side: 0.04, bottom: 0.04 },
  deckle: { top: 0.055, side: 0.055, bottom: 0.055 },
  instant: { top: 0.06, side: 0.06, bottom: 0.22 },
};

/**
 * The frame a negative shows, by the photo's film format: its long side over its short side, the film around it in
 * film units, 180 to the frame's short side, as on the Analog page (css/film.css): the rebate along its long sides and
 * the black between frames across its ends; and how wide the film is, in millimetres.
 */
const NEGATIVES = {
  "35mm": { aspect: 3 / 2, rebate: 40, end: 10, filmWidth: 35 },
  120: { aspect: 1, rebate: 9, end: 22, filmWidth: 61.5 },
};
export const FILM_UNITS_PER_SHORT_SIDE = 180;

/**
 * The frame around the photo area of `print`'s print, a placement or the format and photo of one, on each side in pixels,
 * for a `width` × `height` area. A negative is its film alone, without paper, whose rebate runs along
 * its frame's long sides: top and bottom on a wide or square one, left and right on a tall one.
 */
function frameOf(width, height, { format, photo }) {
  if (format !== "negative") {
    const { top, side, bottom } = FRAMES[format];
    return { top: width * top, side: width * side, bottom: width * bottom };
  }
  const { rebate, end } = NEGATIVES[photo.format];
  const unit = Math.min(width, height) / FILM_UNITS_PER_SHORT_SIDE;
  const [across, along] = width >= height ? [rebate, end] : [end, rebate];
  return { top: across * unit, side: along * unit, bottom: across * unit };
}

/** The size of the photo area of a paper or instant print of `photo` whose long edge is `longEdge`: the photo itself. */
export function photoArea(longEdge, photo) {
  const ratio = photo.width / photo.height;
  return ratio >= 1 ? { width: longEdge, height: longEdge / ratio } : { width: longEdge * ratio, height: longEdge };
}

/**
 * The size of the photo area of a negative of `photo`, true to scale at `pixelsPerMm`: its frame, turned as the photo
 * is, so small that its film, rebate included, is as wide as the real film.
 */
export function negativeArea(photo, pixelsPerMm) {
  const { aspect, rebate, filmWidth } = NEGATIVES[photo.format];
  const short = (filmWidth * pixelsPerMm) / (1 + (2 * rebate) / FILM_UNITS_PER_SHORT_SIDE);
  return photo.height > photo.width ? { width: short, height: short * aspect } : { width: short * aspect, height: short };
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

/** A placement's grease-pencil mark, drawn by css/table.css: a circle round a point of the print, or a tick or star in a corner. */
export function createMark({ shape, colour, corner, x, y, size, tilt }) {
  const mark = document.createElement("span");
  mark.className = corner ? `mark mark-${shape} mark-${colour} mark-${corner}` : `mark mark-${shape} mark-${colour}`;
  mark.setAttribute("aria-hidden", "true");
  mark.style.setProperty("--mark-tilt", `${tilt}deg`);
  if (!corner) Object.assign(mark.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${size * 100}%` });
  return mark;
}
