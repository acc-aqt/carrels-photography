const SHOWN_FOR = 4000;

/** Shows the hint on the table and returns a function that fades it out. */
export function showHint(element) {
  const hint = document.createElement("p");
  hint.className = "table-hint";
  hint.textContent = "Drag to explore";
  element.append(hint);

  function dismiss() {
    hint.classList.add("is-dismissed");
  }

  setTimeout(dismiss, SHOWN_FOR);
  return dismiss;
}
