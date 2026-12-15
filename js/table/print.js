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
