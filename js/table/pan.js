/** How far out the table zooms, as a share of its usual size. It never zooms in past its usual size. */
const MIN_ZOOM = 0.4;

/**
 * Where the view lies on the table: `x` and `y`, the table point at its top left, and `zoom`, how large the table shows.
 * `panBy` and the point `zoomTo` zooms around are in view pixels; `panTo` takes table coordinates.
 */
export function createPan(onChange) {
  let x = 0;
  let y = 0;
  let zoom = 1;

  function panTo(newX, newY) {
    x = newX;
    y = newY;
    onChange({ x, y, zoom });
  }

  /** Zooms to `newZoom`, within its bounds, keeping the table under the view point (`atX`, `atY`) where it is. */
  function zoomTo(newZoom, atX, atY) {
    const tableX = x + atX / zoom;
    const tableY = y + atY / zoom;
    zoom = Math.min(1, Math.max(MIN_ZOOM, newZoom));
    panTo(tableX - atX / zoom, tableY - atY / zoom);
  }

  return {
    panTo,
    panBy: (dx, dy) => panTo(x + dx / zoom, y + dy / zoom),
    zoomTo,
    zoomBy: (factor, atX, atY) => zoomTo(zoom * factor, atX, atY),
    offset: () => ({ x, y }),
    zoom: () => zoom,
  };
}
