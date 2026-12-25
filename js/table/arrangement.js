// Which of its endless arrangements the table has: a new one on each refresh, the same one while browsing to a gallery and back.
import { layoutTile } from "./layout.js";
import { isWellArranged } from "./quality.js";

const STORAGE_KEY = "table-arrangement";
/** About half of all arrangements are well arranged, so this many tries all but never run out. */
const MOST_TRIES = 20;

/** The tile of `photos` in a random arrangement, well arranged unless no try is. */
export function randomTile(photos, { scale }) {
  for (let tries = 1; ; tries++) {
    const arrangement = Math.floor(Math.random() * 2 ** 32);
    const tile = layoutTile(photos, { scale, arrangement });
    if (tries === MOST_TRIES || isWellArranged(tile)) return { arrangement, tile };
  }
}

function isRefresh() {
  return performance.getEntriesByType("navigation")[0]?.type === "reload";
}

/** The arrangement this tab last showed, or null: also where the browser blocks storage. */
function storedArrangement() {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    return stored === null ? null : Number(stored);
  } catch {
    return null;
  }
}

function storeArrangement(arrangement) {
  try {
    sessionStorage.setItem(STORAGE_KEY, arrangement);
  } catch {
    // Without storage every visit gets a new arrangement.
  }
}

/** The tile this visit shows: as this tab last showed it, or in a new arrangement on a first visit or a refresh. */
export function tileForVisit(photos, { scale }) {
  const stored = isRefresh() ? null : storedArrangement();
  if (stored !== null) return layoutTile(photos, { scale, arrangement: stored });
  const { arrangement, tile } = randomTile(photos, { scale });
  storeArrangement(arrangement);
  return tile;
}
