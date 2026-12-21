import { isForTable, wheelDistance } from "./panning.js";
import { viewBelowHeader } from "./view.js";

const KEY_STEP = 1.25;
const KEY_ZOOMS = { "-": 1 / KEY_STEP, _: 1 / KEY_STEP, "+": KEY_STEP, "=": KEY_STEP };
/** Wheel distance that zooms by a factor of e. A mouse wheel's notch counts as no more than `MAX_WHEEL_STEP`. */
const WHEEL_PER_E = 100;
const MAX_WHEEL_STEP = 25;

/**
 * Zooms the table out and back in: Ctrl or Cmd with the wheel, as a trackpad pinch sends, around the pointer; Safari's
 * trackpad pinch, which sends gesture events instead; and -, + and 0 (back to the usual size) around the middle of the
 * view below the header. Calls `beforeZoom` with each zoom. Returns pinch handlers for the table's one `listenForDrags`.
 */
export function addZooming(element, pan, { beforeZoom = () => {} } = {}) {
  let pinching = false;
  let gestureStart = null;

  // Zooms first, so a lifted print that `beforeZoom` puts back returns to where it lies after the zoom.
  function zoomAround(zoom, clientX, clientY) {
    const box = element.getBoundingClientRect();
    pan.zoomTo(zoom, clientX - box.left, clientY - box.top);
    beforeZoom();
  }

  function zoomAroundViewCentre(zoom) {
    const view = viewBelowHeader(element);
    zoomAround(zoom, view.left + view.width / 2, view.top + view.height / 2);
  }

  // On the page around the table, so these zoom over a lifted print too, which lies outside the table.
  const page = element.parentElement;
  page.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const step = Math.min(MAX_WHEEL_STEP, Math.max(-MAX_WHEEL_STEP, wheelDistance(event).y));
      zoomAround(pan.zoom() * Math.exp(-step / WHEEL_PER_E), event.clientX, event.clientY);
    },
    { passive: false },
  );

  // Safari also sends these for a pinch on a touch screen, which the pinch handlers below zoom by already.
  page.addEventListener("gesturestart", (event) => {
    event.preventDefault();
    gestureStart = pan.zoom();
  });
  page.addEventListener("gesturechange", (event) => {
    event.preventDefault();
    if (pinching || gestureStart === null) return;
    zoomAround(gestureStart * event.scale, event.clientX, event.clientY);
  });
  page.addEventListener("gestureend", (event) => {
    event.preventDefault();
    gestureStart = null;
  });

  document.addEventListener("keydown", (event) => {
    const isZoomKey = event.key in KEY_ZOOMS || event.key === "0";
    if (!isZoomKey || !isForTable(event, element)) return;
    event.preventDefault();
    zoomAroundViewCentre(event.key === "0" ? 1 : pan.zoom() * KEY_ZOOMS[event.key]);
  });

  return {
    onPinchStart: () => {
      pinching = true;
      beforeZoom();
    },
    onPinchMove: ({ scale, centre, dx, dy }) => {
      pan.panBy(-dx, -dy);
      zoomAround(pan.zoom() * scale, centre.x, centre.y);
    },
    onPinchEnd: () => {
      pinching = false;
    },
  };
}
