/** The part of `table` on screen that the page's header, lying over its top, leaves in view. */
export function viewBelowHeader(table) {
  const view = table.getBoundingClientRect();
  const top = Math.max(view.top, document.querySelector("body > header").getBoundingClientRect().bottom);
  return new DOMRect(view.left, top, view.width, view.bottom - top);
}
