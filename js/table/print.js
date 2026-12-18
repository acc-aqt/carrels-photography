/**
 * The frame around the photo of each print format, on each side, as a share of the photo's width:
 * an even paper border, or an instant print's narrow sides and top and thick bottom.
 */
const FRAMES = {
  paper: { top: 0.04, side: 0.04, bottom: 0.04 },
  instant: { top: 0.06, side: 0.06, bottom: 0.22 },
};

/** The frame of a print of `format` around a `width`-wide photo, in pixels on each side. */
function frameOf(format, width) {
  const { top, side, bottom } = FRAMES[format];
  return { top: Math.round(width * top), side: Math.round(width * side), bottom: Math.round(width * bottom) };
}

/** Sizes `element` as a print of `format`: a `width` × `height` photo inside its frame, in proportion to its width. */
export function sizePrint(element, width, height, format) {
  const frame = frameOf(format, width);
  Object.assign(element.style, {
    width: `${width + 2 * frame.side}px`,
    height: `${height + frame.top + frame.bottom}px`,
    padding: `${frame.top}px ${frame.side}px ${frame.bottom}px`,
  });
}

/** The size of a `width` × `height` photo's print of `format`, frame included. */
function paperSize(width, height, format) {
  const { top, side, bottom } = FRAMES[format];
  return { width: (1 + 2 * side) * width, height: height + (top + bottom) * width };
}

/** The width of a `width` × `height` photo's print of `format`, frame included, divided by its height. */
export function paperAspect(width, height, format) {
  const paper = paperSize(width, height, format);
  return paper.width / paper.height;
}

/** The size of the largest photo of `width` × `height`'s shape whose print of `format`, frame included, fits within `maxWidth` × `maxHeight`. */
export function fitPrint(width, height, format, maxWidth, maxHeight) {
  const paper = paperSize(width, height, format);
  const scale = Math.min(maxWidth / paper.width, maxHeight / paper.height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** How much taller than its photo a print of `format` of a `width`-wide photo is than a paper print of it. */
export function extraHeight(format, width) {
  const { top, bottom } = FRAMES[format];
  return (top + bottom - FRAMES.paper.top - FRAMES.paper.bottom) * width;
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
