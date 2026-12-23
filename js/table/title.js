// A written title: a photo's title in felt-tip pen on the thick bottom edge of its instant print.

import { FRAMES } from "./print.js";

/** The average width of a letter of Carrels Hand as the table shrinks it (css/table.css), in em, rounded up a little. */
const LETTER_WIDTH = 0.35;
/** The largest writing of a title on one line and on two, and the longest line, as shares of the photo's width. */
const LARGEST_ON_ONE_LINE = 0.13;
const LARGEST_ON_TWO_LINES = 0.1;
const LONGEST_LINE = 1;

function longestOf(lines) {
  return Math.max(...lines.map((line) => line.length));
}

/** `title` broken at a space into two lines as even as they can be, or null if it is a single word. */
function inTwoLines(title) {
  const words = title.split(" ");
  const breaks = words.slice(1).map((_, index) => [words.slice(0, index + 1).join(" "), words.slice(index + 1).join(" ")]);
  return breaks.sort((a, b) => longestOf(a) - longestOf(b))[0] ?? null;
}

/**
 * The lines `title` is written on, one or two, and the size of its writing as a share of the photo's width: as large as
 * fits, or null if that is smaller than `smallest`. It counts letters rather than measuring them, so it never waits for
 * the font.
 */
export function fitTitle(title, smallest) {
  const sizeOf = (lines, largest) => Math.min(largest, LONGEST_LINE / (LETTER_WIDTH * longestOf(lines)));
  const one = { lines: [title], size: sizeOf([title], LARGEST_ON_ONE_LINE) };
  const broken = inTwoLines(title);
  const two = broken && { lines: broken, size: sizeOf(broken, LARGEST_ON_TWO_LINES) };
  const best = two && two.size > one.size ? two : one;
  return best.size >= smallest ? best : null;
}

/** The writing of a placement's title, hidden from assistive technology, which has it from the photo; size it with `sizeTitle`. */
export function createTitle({ writing: { lines, tilt } }) {
  const title = document.createElement("div");
  title.className = "print-title";
  title.setAttribute("aria-hidden", "true");
  title.style.setProperty("--title-tilt", `${tilt}deg`);
  for (const text of lines) {
    const line = document.createElement("span");
    line.textContent = text;
    title.append(line);
  }
  return title;
}

/** Sizes `title` for its placement's print with a photo `width` wide. */
export function sizeTitle(title, { writing }, width) {
  title.style.height = `${width * FRAMES.instant.bottom}px`;
  title.style.fontSize = `${width * writing.size}px`;
}
