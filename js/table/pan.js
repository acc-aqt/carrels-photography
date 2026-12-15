// Pan state: where the viewport's top-left corner is on the table. Every pan goes through here.

export function createPan(onChange) {
  let x = 0;
  let y = 0;

  function panTo(newX, newY) {
    x = newX;
    y = newY;
    onChange({ x, y });
  }

  return {
    panTo,
    panBy: (dx, dy) => panTo(x + dx, y + dy),
    offset: () => ({ x, y }),
  };
}
