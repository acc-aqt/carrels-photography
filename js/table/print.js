export const PRINT_BORDER = 0.04;

/** Sizes `element` as a print: a `width` × `height` photo inside a white border in proportion to its width. */
export function sizePrint(element, width, height) {
  const border = Math.round(width * PRINT_BORDER);
  Object.assign(element.style, {
    width: `${width + 2 * border}px`,
    height: `${height + 2 * border}px`,
    padding: `${border}px`,
  });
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
