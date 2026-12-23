(function () {
  "use strict";

  const config = window.REORDER_GALLERY;
  const grid = document.querySelector(".p-grid-isotope");
  const items = [...grid.querySelectorAll(".p-item")];
  let dragged = null;
  let unsaved = false;
  const COLUMN_CHOICES = [5, 4, 3, 2];

  const toolbar = document.createElement("div");
  toolbar.className = "reorder-toolbar";
  toolbar.innerHTML =
    '<span class="reorder-title">Reorder mode</span>' +
    '<span class="reorder-columns" role="group" aria-label="Columns">' +
    COLUMN_CHOICES.map((count) => `<button type="button" data-columns="${count}" aria-pressed="false">${count}</button>`).join("") +
    "</span>" +
    '<button type="button" class="reorder-save">Save</button>' +
    '<span class="reorder-status" role="status"></span>';
  document.body.appendChild(toolbar);
  const titleSuggestions = document.createElement("datalist");
  titleSuggestions.id = "reorder-title-suggestions";
  document.body.appendChild(titleSuggestions);
  const saveButton = toolbar.querySelector(".reorder-save");
  const status = toolbar.querySelector(".reorder-status");
  const columnButtons = [...toolbar.querySelectorAll(".reorder-columns button")];

  function showStatus(text, isError) {
    status.textContent = text;
    status.classList.toggle("reorder-error", Boolean(isError));
  }

  function markUnsaved() {
    unsaved = true;
    showStatus("Unsaved changes");
  }

  function currentItems() {
    return [...grid.querySelectorAll(".p-item")];
  }

  function updateBadges() {
    currentItems().forEach((item, index) => {
      item.querySelector(".reorder-badge").textContent = String(index + 1);
    });
  }

  function relayout() {
    window.jQuery(grid).isotope("reloadItems").isotope({ sortBy: "original-order" });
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

  function updateTitleSuggestions() {
    const titles = new Set(currentItems().map((item) => titleField(item).value.trim()).filter(Boolean));
    titleSuggestions.replaceChildren(...[...titles].sort().map((title) => new Option(title, title)));
  }

  function editNeighbourTitle(item, step) {
    const order = currentItems();
    const neighbour = order[order.indexOf(item) + step];
    if (!neighbour) return;
    titleField(neighbour).focus();
    titleField(neighbour).select();
  }

  function addTitleField(item) {
    const field = document.createElement("input");
    field.type = "text";
    field.className = "reorder-photo-title";
    field.value = config.titles[item.dataset.full];
    field.placeholder = "No title";
    field.autocomplete = "off";
    field.setAttribute("list", titleSuggestions.id);
    field.setAttribute("aria-label", `Title of ${item.dataset.full}`);
    field.addEventListener("input", markUnsaved);
    field.addEventListener("change", updateTitleSuggestions);
    field.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      editNeighbourTitle(item, event.shiftKey ? -1 : 1);
    });
    item.appendChild(field);
    // A draggable photo would be dragged instead of text being selected in its title field.
    item.addEventListener("pointerdown", (event) => {
      item.draggable = event.target !== field;
    });
  }

  function saveBody(order) {
    return {
      order: order.map((item) => item.dataset.full),
      offTable: order.filter((item) => !item.querySelector(".reorder-table input").checked).map((item) => item.dataset.full),
      titles: Object.fromEntries(order.map((item) => [item.dataset.full, titleField(item).value])),
    };
  }

  async function save() {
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

  function prepareItem(item, index) {
    item.dataset.full = config.photos[index];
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
      if (dragged && dragged !== item) event.preventDefault();
    });
    item.addEventListener("drop", (event) => {
      event.preventDefault();
      if (dragged && dragged !== item) moveOnto(dragged, item);
    });
  }

  function loadAllImages() {
    grid.querySelectorAll("img[data-src]").forEach((img) => {
      img.src = img.dataset.src;
      img.removeAttribute("data-src");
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
  updateBadges();
  updateTitleSuggestions();
  loadAllImages();
  saveButton.addEventListener("click", save);
  columnButtons.forEach((button) => {
    button.addEventListener("click", () => showColumns(Number(button.dataset.columns)));
  });
  markShownColumns();
  window.addEventListener("resize", markShownColumns);

  document.addEventListener(
    "click",
    (event) => {
      if (event.target.closest(".p-grid-isotope a")) {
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
