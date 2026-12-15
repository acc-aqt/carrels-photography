// Prints are focusable: when the keyboard focuses a print outside the view, the table pans to it.

function isInside(inner, outer) {
  return inner.left >= outer.left && inner.top >= outer.top && inner.right <= outer.right && inner.bottom <= outer.bottom;
}

export function panToFocusedPrints(table, pan) {
  // Focusing an element scrolls its overflow-hidden ancestor; the table pans instead.
  table.addEventListener("scroll", () => {
    pan.panBy(table.scrollLeft, table.scrollTop);
    table.scrollTo(0, 0);
  });

  table.addEventListener("focusin", (event) => {
    if (!event.target.matches(".print:focus-visible")) return;
    const view = table.getBoundingClientRect();
    const print = event.target.getBoundingClientRect();
    if (isInside(print, view)) return;
    pan.panBy(print.left + print.width / 2 - (view.left + view.width / 2), print.top + print.height / 2 - (view.top + view.height / 2));
  });
}
