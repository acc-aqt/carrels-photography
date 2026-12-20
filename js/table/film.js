// A negative's film around its photo, drawn as a frame on the Analog page is (css/film.css):
// the film base, sprocket holes on 35mm and the edge print with the photo's stock and frame number.

import { FILM_UNITS_PER_SHORT_SIDE } from "./print.js";

function createSpan(className, text = "") {
  const span = document.createElement("span");
  if (className) span.className = className;
  span.textContent = text;
  return span;
}

/** The frame number edge of the film: the number, and on 35mm its DX barcode and half-frame mark, as on the Analog page. */
function createNumberEdge({ format, frame }) {
  const edge = createSpan("film-edge film-edge-number");
  edge.append(createSpan("", frame));
  if (format === "35mm") {
    const dx = createSpan("film-dx");
    dx.append(createSpan("film-dx-clock"), createSpan("film-dx-data"));
    edge.append(dx, createSpan("", `▸ ${frame}A`));
  }
  return edge;
}

/** The film of a negative of `photo`, hidden from assistive technology; size it with `sizeFilm`. */
export function createFilm({ photo }) {
  const film = document.createElement("div");
  film.className = "print-film";
  film.dataset.format = photo.format;
  film.dataset.process = photo.process;
  film.setAttribute("aria-hidden", "true");
  if (photo.film) film.append(createSpan("film-edge film-edge-stock", photo.film.toUpperCase()));
  film.append(createNumberEdge(photo));
  return film;
}

/**
 * Sizes `film` around a `width` × `height` frame. It is drawn wide, as on the Analog page, and turned a quarter
 * for a tall frame, so the rebate runs down its long sides.
 */
export function sizeFilm(film, width, height) {
  const short = Math.min(width, height);
  film.style.width = `${Math.max(width, height)}px`;
  film.style.height = `${short}px`;
  film.style.setProperty("--film-unit", `${short / FILM_UNITS_PER_SHORT_SIDE}px`);
  film.classList.toggle("is-turned", height > width);
}
