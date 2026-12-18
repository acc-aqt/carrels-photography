import { viewBelowHeader } from "./view.js";

function isInside(inner, outer) {
  return inner.left >= outer.left && inner.top >= outer.top && inner.right <= outer.right && inner.bottom <= outer.bottom;
}

export function panToFocusedPrintsAndNotes(table, pan) {
  // Focusing an element scrolls its overflow-hidden ancestor; the table pans instead.
  table.addEventListener("scroll", () => {
    pan.panBy(table.scrollLeft, table.scrollTop);
    table.scrollTo(0, 0);
  });

  table.addEventListener("focusin", (event) => {
    if (!event.target.matches(".print-photo:focus-visible, .gallery-note:focus-visible")) return;
    const view = viewBelowHeader(table);
    const focused = event.target.getBoundingClientRect();
    if (isInside(focused, view)) return;
    pan.panBy(focused.left + focused.width / 2 - (view.left + view.width / 2), focused.top + focused.height / 2 - (view.top + view.height / 2));
  });
}
