(function () {
  "use strict";

  const config = window.REORDER_GALLERY;
  const grid = document.querySelector(".p-grid-isotope");
  const sheet = document.querySelector(".film-sheet");
  const container = grid || sheet;
  const itemSelector = grid ? ".p-item" : ".film-frame";
  const items = [...container.querySelectorAll(itemSelector)];
  let dragged = null;
  let unsaved = false;
  const COLUMN_CHOICES = [5, 4, 3, 2];

  const toolbar = document.createElement("div");
  toolbar.className = "reorder-toolbar";
  toolbar.innerHTML =
    '<span class="reorder-title">Reorder mode</span>' +
    (grid
      ? '<span class="reorder-columns" role="group" aria-label="Columns">' +
        COLUMN_CHOICES.map((count) => `<button type="button" data-columns="${count}" aria-pressed="false">${count}</button>`).join("") +
        "</span>"
      : "") +
    '<button type="button" class="reorder-save">Save</button>' +
    '<span class="reorder-status" role="status"></span>';
  document.body.appendChild(toolbar);
  const titleSuggestions = addSuggestions("reorder-title-suggestions");
  const dateSuggestions = addSuggestions("reorder-date-suggestions");
  const saveButton = toolbar.querySelector(".reorder-save");
  const status = toolbar.querySelector(".reorder-status");
  const columnButtons = [...toolbar.querySelectorAll(".reorder-columns button")];

  function addSuggestions(id) {
    const suggestions = document.createElement("datalist");
    suggestions.id = id;
    document.body.appendChild(suggestions);
    return suggestions;
  }

  function showStatus(text, isError) {
    status.textContent = text;
    status.classList.toggle("reorder-error", Boolean(isError));
  }

  function markUnsaved() {
    unsaved = true;
    showStatus("Unsaved changes");
  }

  function currentItems() {
    return [...container.querySelectorAll(itemSelector)];
  }

  function currentRolls() {
    return [...sheet.querySelectorAll(".film-roll")];
  }

  /** A photo's badge is its position in the photo list, or on a film strip its frame number on its roll. */
  function updateBadges() {
    for (const rollOrGrid of sheet ? currentRolls() : [grid]) {
      rollOrGrid.querySelectorAll(itemSelector).forEach((item, index) => {
        item.querySelector(".reorder-badge").textContent = String(index + 1);
      });
    }
  }

  function relayout() {
    if (grid) window.jQuery(grid).isotope("reloadItems").isotope({ sortBy: "original-order" });
  }

  function shownColumns() {
    const sizer = grid.querySelector(".grid-sizer");
    return Math.round(grid.getBoundingClientRect().width / sizer.getBoundingClientRect().width);
  }

  function markShownColumns() {
    const shown = shownColumns();
    columnButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(Number(button.dataset.columns) === shown));
    });
  }

  function showColumns(count) {
    document.body.dataset.reorderColumns = String(count);
    window.jQuery(grid).isotope("layout");
    markShownColumns();
  }

  /** Grid photos share one parent; a frame of film stays on its roll, as another roll is another film. */
  function canMoveOnto(item, target) {
    return item !== target && item.parentElement === target.parentElement;
  }

  function moveOnto(item, target) {
    const order = currentItems();
    if (order.indexOf(item) < order.indexOf(target)) {
      target.after(item);
    } else {
      target.before(item);
    }
    updateBadges();
    relayout();
    markUnsaved();
  }

  function titleField(item) {
    return item.querySelector(".reorder-photo-title");
  }

  function dateField(item) {
    return item.querySelector(".reorder-photo-date");
  }

  function updateSuggestions(suggestions, fieldOf) {
    const texts = new Set(currentItems().map((item) => fieldOf(item).value.trim()).filter(Boolean));
    suggestions.replaceChildren(...[...texts].sort().map((text) => new Option(text, text)));
  }

  function editNeighbour(item, step, fieldOf) {
    const order = currentItems();
    const neighbour = order[order.indexOf(item) + step];
    if (!neighbour) return;
    fieldOf(neighbour).focus();
    fieldOf(neighbour).select();
  }

  function addField(item, { className, value, placeholder, label, suggestions, fieldOf }) {
    const field = document.createElement("input");
    field.type = "text";
    field.className = `reorder-photo-field ${className}`;
    field.value = value;
    field.placeholder = placeholder;
    field.autocomplete = "off";
    field.setAttribute("list", suggestions.id);
    field.setAttribute("aria-label", `${label} of ${item.dataset.full}`);
    field.addEventListener("input", markUnsaved);
    field.addEventListener("change", () => updateSuggestions(suggestions, fieldOf));
    field.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      editNeighbour(item, event.shiftKey ? -1 : 1, fieldOf);
    });
    item.appendChild(field);
    return field;
  }

  function addTitleField(item) {
    addField(item, {
      className: "reorder-photo-title",
      value: config.titles[item.dataset.full],
      placeholder: "No title",
      label: "Title",
      suggestions: titleSuggestions,
      fieldOf: titleField,
    });
  }

  function addDateField(item) {
    const field = addField(item, {
      className: "reorder-photo-date",
      value: config.dates[item.dataset.full],
      placeholder: "No date (2026, 2026-08 or 2026-08-12)",
      label: "Date",
      suggestions: dateSuggestions,
      fieldOf: dateField,
    });
    field.addEventListener("input", () => markDateValidity(field));
    markDateValidity(field);
  }

  function markDateValidity(field) {
    const text = field.value.trim();
    field.setAttribute("aria-invalid", String(text !== "" && !isDate(text)));
  }

  /** Whether `text` is a real year, month or day in ISO form; Save checks it again in photo_list.py. */
  function isDate(text) {
    if (!/^\d{4}(-\d{2}){0,2}$/.test(text)) return false;
    const date = new Date(`${text}T00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
  }

  function saveBody(order) {
    return {
      order: order.map((item) => item.dataset.full),
      offTable: order.filter((item) => !item.querySelector(".reorder-table input").checked).map((item) => item.dataset.full),
      titles: Object.fromEntries(order.map((item) => [item.dataset.full, titleField(item).value])),
      dates: Object.fromEntries(order.map((item) => [item.dataset.full, dateField(item).value])),
    };
  }

  async function save() {
    const invalid = currentItems().find((item) => dateField(item).getAttribute("aria-invalid") === "true");
    if (invalid) {
      const field = dateField(invalid);
      showStatus(`Not saved: "${field.value}" is not a date like 2026, 2026-08 or 2026-08-12 (${invalid.dataset.full})`, true);
      field.focus();
      return;
    }
    saveButton.disabled = true;
    const body = JSON.stringify(saveBody(currentItems()));
    const hadUnsaved = unsaved;
    let saved = false;
    unsaved = false;
    showStatus("Saving and rebuilding ...");
    try {
      const response = await fetch(config.saveUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Reorder-Token": config.token },
        body,
      });
      const result = await response.json();
      saved = Boolean(result.saved);
      if (response.ok) {
        showStatus(
          unsaved
            ? `Saved ${result.saved} photos. Changes made since are unsaved.`
            : `Saved ${result.saved} photos. Reload to see the rebuilt page.`,
        );
      } else if (result.saved) {
        showStatus(`Saved ${result.saved} photos, but the page was not rebuilt. ${result.error}`, true);
      } else {
        throw new Error(result.error || `Save failed (${response.status})`);
      }
    } catch (error) {
      showStatus(`Not saved: ${error.message}`, true);
    } finally {
      if (!saved && hadUnsaved) unsaved = true;
      saveButton.disabled = false;
    }
  }

  function fullNameOf(item, index) {
    if (grid) return config.photos[index];
    return decodeURIComponent(item.querySelector("a").getAttribute("href").split("/").pop());
  }

  function rollButton(roll, text, label, step) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.setAttribute("aria-label", `Move ${roll.getAttribute("aria-label")} ${label}`);
    button.addEventListener("click", () => {
      moveRoll(roll, step);
      const enabled = [...roll.querySelectorAll(".reorder-roll-bar button")].filter((other) => !other.disabled);
      (enabled.includes(button) ? button : enabled[0])?.focus();
    });
    return button;
  }

  function addRollBar(roll) {
    const bar = document.createElement("div");
    bar.className = "reorder-roll-bar";
    const label = document.createElement("span");
    const frames = roll.querySelectorAll(itemSelector).length;
    label.textContent = [roll.dataset.film || "No film", roll.dataset.format, frames === 1 ? "1 frame" : `${frames} frames`].join(" · ");
    bar.append(label, rollButton(roll, "▲", "up", -1), rollButton(roll, "▼", "down", 1));
    roll.prepend(bar);
    shieldFromRollHandlers(bar);
  }

  function updateRollButtons() {
    const rolls = currentRolls();
    rolls.forEach((roll, index) => {
      const [up, down] = roll.querySelectorAll(".reorder-roll-bar button");
      up.disabled = index === 0;
      down.disabled = index === rolls.length - 1;
    });
  }

  function moveRoll(roll, step) {
    const rolls = currentRolls();
    const neighbour = rolls[rolls.indexOf(roll) + step];
    if (!neighbour) return;
    if (step < 0) {
      neighbour.before(roll);
    } else {
      neighbour.after(roll);
    }
    updateRollButtons();
    markUnsaved();
  }

  /** js/film-strip.js scrolls a roll on a mouse drag, moves between frames on arrow keys and cancels every drag inside a roll. */
  function shieldFromRollHandlers(element) {
    for (const type of ["pointerdown", "keydown", "dragstart"]) {
      element.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  function prepareItem(item, index) {
    item.dataset.full = fullNameOf(item, index);
    item.draggable = true;
    item.querySelectorAll("a, img").forEach((element) => element.setAttribute("draggable", "false"));
    const badge = document.createElement("span");
    badge.className = "reorder-badge";
    item.appendChild(badge);

    const tableLabel = document.createElement("label");
    tableLabel.className = "reorder-table";
    tableLabel.innerHTML = '<input type="checkbox" /> Show on table';
    const checkbox = tableLabel.querySelector("input");
    checkbox.checked = !config.offTable.includes(item.dataset.full);
    checkbox.addEventListener("change", () => {
      item.classList.toggle("reorder-off-table", !checkbox.checked);
      markUnsaved();
    });
    item.classList.toggle("reorder-off-table", !checkbox.checked);
    item.appendChild(tableLabel);
    addTitleField(item);
    addDateField(item);
    // A draggable photo would be dragged instead of text being selected in its title or date field.
    item.addEventListener("pointerdown", (event) => {
      item.draggable = !event.target.matches(".reorder-photo-field");
    });

    item.addEventListener("dragstart", (event) => {
      if (event.target !== item) {
        event.preventDefault();
        return;
      }
      dragged = item;
      item.classList.add("reorder-dragging");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", item.dataset.full);
    });
    item.addEventListener("dragend", () => {
      item.classList.remove("reorder-dragging");
      dragged = null;
    });
    item.addEventListener("dragover", (event) => {
      if (dragged && canMoveOnto(dragged, item)) event.preventDefault();
    });
    item.addEventListener("drop", (event) => {
      event.preventDefault();
      if (dragged && canMoveOnto(dragged, item)) moveOnto(dragged, item);
    });
    if (sheet) shieldFromRollHandlers(item);
  }

  function loadAllImages() {
    container.querySelectorAll("img[data-src]").forEach((img) => {
      img.src = img.dataset.src;
      img.removeAttribute("data-src");
      img.classList.add("is-loaded");
    });
  }

  if (items.length !== config.photos.length) {
    saveButton.disabled = true;
    showStatus(
      `The page shows ${items.length} photos but the photo list has ${config.photos.length}. Restart reorder mode.`,
      true,
    );
    return;
  }

  document.body.classList.add("reorder-mode");
  items.forEach(prepareItem);
  if (sheet) {
    currentRolls().forEach(addRollBar);
    updateRollButtons();
  }
  updateBadges();
  updateSuggestions(titleSuggestions, titleField);
  updateSuggestions(dateSuggestions, dateField);
  loadAllImages();
  saveButton.addEventListener("click", save);
  columnButtons.forEach((button) => {
    button.addEventListener("click", () => showColumns(Number(button.dataset.columns)));
  });
  if (grid) {
    markShownColumns();
    window.addEventListener("resize", markShownColumns);
  }

  document.addEventListener(
    "click",
    (event) => {
      if (container.contains(event.target) && event.target.closest("a")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );

  window.addEventListener("beforeunload", (event) => {
    if (unsaved) event.preventDefault();
  });
})();
