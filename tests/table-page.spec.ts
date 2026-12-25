import { test, expect, type Browser, type Locator, type Page } from "@playwright/test";
import portfolio from "../_data/portfolio.json";
import { captionOf, expectSharedHeader, photoLists } from "./site";

const menuGalleries = portfolio.galleries.filter((gallery) => gallery.menu);

/** How near the start of a visit a gallery's area lies on the table: 1 in the middle, 3 farthest out; 2 unless set. */
function tierOf(slug: string) {
  const gallery: { table_tier?: number } | undefined = portfolio.galleries.find((gallery) => gallery.slug === slug);
  return gallery?.table_tier ?? 2;
}

const thumbnails = new Set(
  Object.entries(photoLists).flatMap(([slug, photos]) => photos.map((photo) => `/${slug}/images/${photo.thumb}`)),
);

const thumbnailsOnTable = new Set(
  Object.entries(photoLists).flatMap(([slug, photos]) =>
    photos.filter((photo) => photo.table !== false).map((photo) => `/${slug}/images/${photo.thumb}`),
  ),
);

type Print = { src: string; alt: string; x: number; y: number; width: number; height: number };

/** The arrangement of the table that the tests' numbers are measured on. */
const PINNED_ARRANGEMENT = 0;

/** Replaces Math.random with a fixed sequence, so visits with the same seed start the table at the same point. */
async function stubRandom(page: Page, seed: number) {
  await page.addInitScript((initialSeed) => {
    let state = initialSeed;
    Math.random = () => {
      state = (state * 16807) % 2147483647;
      return (state - 1) / 2147483646;
    };
  }, seed);
}

/** Has the table show `arrangement`, as if this tab had shown it before. A refresh still changes it. */
async function pinArrangement(page: Page, arrangement = PINNED_ARRANGEMENT) {
  await page.addInitScript((arrangement) => sessionStorage.setItem("table-arrangement", String(arrangement)), arrangement);
}

/** Opens the table in the pinned arrangement or, with `randomly`, in the one a first visit gets from `seed`. */
async function openTable(page: Page, { seed = 42, randomly = false } = {}) {
  await stubRandom(page, seed);
  if (!randomly) await pinArrangement(page);
  await page.goto("/table/");
  await expect(table(page).getByRole("img").first()).toBeVisible();
}

/** Waits until every print in the page has loaded its photo, or failed to, and has settled onto the table, its shadow too, and stopped moving. */
async function printsSettled(page: Page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll<HTMLImageElement>(".light-table .print-photo")].every((photo) => {
      const print = photo.closest(".print")!;
      const loaded = photo.complete && (photo.naturalWidth === 0 || print.classList.contains("is-loaded"));
      return loaded && print.getAnimations().length === 0;
    }),
  );
}

function table(page: Page) {
  return page.getByRole("region", { name: "Prints" });
}

/**
 * The table fills the whole viewport, edge to edge, and the page has nothing below it; the header lies over the
 * table's top, translucent, so the table shows through it while its links stay on a light ground.
 */
async function expectTableFillsViewportUnderHeader(page: Page) {
  const view = page.viewportSize()!;
  expect(await table(page).boundingBox()).toEqual({ x: 0, y: 0, width: view.width, height: view.height });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(view.height);

  const header = page.locator("header");
  expect(await header.boundingBox()).toMatchObject({ x: 0, y: 0, width: view.width });
  const logo = (await header.getByRole("link", { name: "carrels.photography home" }).boundingBox())!;
  const besideLogo = { x: logo.x + logo.width + 8, y: logo.y + logo.height / 2 };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("header") !== null, besideLogo)).toBe(true);
  const background = await header.evaluate((header) => getComputedStyle(header).backgroundColor);
  expect(background).toMatch(/^rgba\(255, 255, 255, [\d.]+\)$/);
  const alpha = Number(background.slice("rgba(255, 255, 255, ".length, -1));
  expect(alpha).toBeGreaterThan(0.4);
  expect(alpha).toBeLessThan(0.9);
}

/** The prints whose centre is inside the viewport, with their image path and on-screen box. */
async function printsInView(page: Page): Promise<Print[]> {
  return table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images
        .map((image) => {
          const box = image.getBoundingClientRect();
          return {
            src: decodeURI(new URL((image as HTMLImageElement).src).pathname),
            alt: (image as HTMLImageElement).alt,
            x: Math.round(box.x),
            y: Math.round(box.y),
            width: Math.round(box.width),
            height: Math.round(box.height),
          };
        })
        .filter(
          (print) =>
            print.x + print.width / 2 > 0 &&
            print.x + print.width / 2 < innerWidth &&
            print.y + print.height / 2 > 0 &&
            print.y + print.height / 2 < innerHeight,
        ),
    );
}

/** Where a print is on screen, also when it is rendered outside the viewport. */
async function printWithSource(page: Page, src: string) {
  const all = await table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images.map((image) => {
        const box = image.getBoundingClientRect();
        return { src: decodeURI(new URL((image as HTMLImageElement).src).pathname), x: Math.round(box.x), y: Math.round(box.y) };
      }),
    );
  return all.find((print) => print.src === src);
}

/** The prints in view once the table has stopped moving. */
async function settledPrintsInView(page: Page) {
  let previous = "";
  await expect
    .poll(
      async () => {
        const current = JSON.stringify(await printsInView(page));
        const settled = current === previous;
        previous = current;
        return settled;
      },
      { intervals: [200] },
    )
    .toBe(true);
  return JSON.parse(previous) as Print[];
}

/** Drags and holds still before letting go, so the table does not carry on moving. */
async function drag(page: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 5 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

/** Drags and lets go while still moving. */
async function fling(page: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 5 });
  await page.mouse.up();
}

/** The photo a thumbnail path shows, with its gallery's name and page. */
function photoOf(src: string) {
  const slug = src.split("/")[1];
  const photo = photoLists[slug].find((candidate) => `/${slug}/images/${candidate.thumb}` === src)!;
  const gallery = portfolio.galleries.find((candidate) => candidate.slug === slug)!;
  return { ...photo, slug, galleryName: gallery.name, grid: `/${slug}/images/${photo.grid}`, caption: captionOf(photo) };
}

/**
 * How far down its gallery the photo at `src` stands, among its photos on the table: 0 for the first, the photographer's
 * favorite, to 1 for the last. Analog's order is by film, not by favor, so its photos have no rank: null.
 */
function rankOf(src: string) {
  const slug = src.split("/")[1];
  if (slug === "analog") return null;
  const onTable = photoLists[slug].filter((photo) => photo.table !== false);
  return onTable.findIndex((photo) => `/${slug}/images/${photo.thumb}` === src) / (onTable.length - 1);
}

/** The prints of every gallery whose order ranks its photos, each with its rank, by gallery. */
function rankedPrints(prints: PlacedPrint[]) {
  const ranked = prints.flatMap((print) => {
    const rank = rankOf(print.src);
    return rank === null ? [] : [{ ...print, rank }];
  });
  return Map.groupBy(ranked, (print) => print.gallery);
}

/** A point in the view where the topmost print shows a photo matching `wanted`, and that photo. */
async function printPoint(page: Page, wanted: (photo: ReturnType<typeof photoOf>) => boolean) {
  for (const print of await printsInView(page)) {
    const point = { x: print.x + print.width / 2, y: print.y + print.height / 2 };
    const src = await page.evaluate(({ x, y }) => {
      const image = document.elementFromPoint(x, y)?.closest(".light-table img") as HTMLImageElement | null;
      return image && decodeURI(new URL(image.src).pathname);
    }, point);
    if (src && wanted(photoOf(src))) return { point, photo: photoOf(src) };
  }
  throw new Error("no matching print in view");
}

/** A point on the table, outside the lifted print, where no print or gallery note lies. */
async function emptyPoint(page: Page) {
  const point = await table(page).evaluate((table) => {
    const box = table.getBoundingClientRect();
    for (let y = box.top + 10; y < box.bottom; y += 10) {
      for (let x = box.left + 10; x < box.right; x += 10) {
        const target = document.elementFromPoint(x, y)!;
        if (table.contains(target) && !target.closest("img, a")) return { x, y };
      }
    }
  });
  if (!point) throw new Error("no empty spot on the table");
  return point;
}

async function imagePath(image: Locator) {
  return image.evaluate((image) => decodeURI(new URL((image as HTMLImageElement).src).pathname));
}

/** Waits until the lifted print has finished moving into place. */
async function liftFinished(page: Page) {
  await liftedPrint(page).evaluate((figure) =>
    Promise.all(figure.getAnimations({ subtree: true }).map((animation) => animation.finished)),
  );
}

function liftedPrint(page: Page) {
  return page.getByRole("figure");
}

/**
 * Lifts an upright print and checks that it and its caption lie clear of the header, centred in the view below it.
 * Upright prints are the tallest when lifted, so they come closest to the header.
 */
async function expectLiftedPrintClearOfHeader(
  page: Page,
  lift: (point: { x: number; y: number }) => Promise<void>,
  wanted: (photo: ReturnType<typeof photoOf>) => boolean = () => true,
) {
  const { point } = await printPoint(page, (photo) => photo.height > photo.width && wanted(photo));
  await lift(point);
  await liftFinished(page);

  const headerBottom = (await page.locator("header").boundingBox())!.height;
  const view = page.viewportSize()!;
  const photo = (await liftedPrint(page).getByRole("img").boundingBox())!;
  const caption = (await liftedPrint(page).locator("figcaption").boundingBox())!;
  expect(photo.y).toBeGreaterThanOrEqual(headerBottom + 16);
  expect(caption.y + caption.height).toBeLessThanOrEqual(view.height - 16);
  expect((photo.y - headerBottom) / (view.height - caption.y - caption.height)).toBeCloseTo(1, 1);
}

type Shadow = { layers: number; offset: number; blur: number };

/** The layers of a computed `box-shadow`, and the longest offset and widest blur among them. */
function parseShadow(boxShadow: string): Shadow {
  const layers = boxShadow === "none" ? [] : boxShadow.split(/,(?![^(]*\))/);
  const lengths = layers.map((layer) => [...layer.replace(/rgba?\([^)]*\)/, "").matchAll(/-?[\d.]+px/g)].map((match) => parseFloat(match[0])));
  return {
    layers: layers.length,
    offset: Math.max(0, ...lengths.map(([x, y]) => Math.hypot(x, y))),
    blur: Math.max(0, ...lengths.map(([, , blur]) => blur)),
  };
}

/** How the print at `point` lies once it has stopped moving: how much larger than its size it shows, its tilt in degrees and its shadow. */
async function printPose(page: Page, point: Point) {
  const pose = await page.evaluate(async ({ x, y }) => {
    const print = document.elementFromPoint(x, y)!.closest(".print")!;
    await Promise.all(print.getAnimations().map((animation) => animation.finished));
    const style = getComputedStyle(print);
    const matrix = new DOMMatrix(style.transform);
    return {
      scale: Math.hypot(matrix.a, matrix.b),
      tilt: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
      boxShadow: style.boxShadow,
    };
  }, point);
  return { scale: pose.scale, tilt: pose.tilt, shadow: parseShadow(pose.boxShadow) };
}

/** Holds back every photo the table asks for until the returned function is called, so its prints lie unloaded till then. */
async function holdPhotos(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/images/**", async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

/** How the first print in the page lies as its photo loads: before it loads and, once loaded, when it has stopped moving. */
async function settling(page: Page) {
  const release = await holdPhotos(page);
  await stubRandom(page, 42);
  await pinArrangement(page);
  await page.goto("/table/", { waitUntil: "domcontentloaded" }); // Not "load", which waits for the photos held back.
  const print = page.locator(".light-table .print").first();
  await expect(print).toBeAttached();
  const pose = () =>
    print.evaluate(async (print) => {
      const style = getComputedStyle(print);
      const matrix = new DOMMatrix(style.transform);
      return {
        loaded: print.classList.contains("is-loaded"),
        scale: Math.hypot(matrix.a, matrix.b),
        boxShadow: style.boxShadow,
        moving: print.getAnimations().some((animation) => (animation as CSSTransition).transitionProperty !== "opacity"),
      };
    });
  const unloaded = await pose();
  release();
  await expect(print).toHaveClass(/is-loaded/);
  const justLoaded = await pose();
  await print.evaluate((print) => Promise.all(print.getAnimations().map((animation) => animation.finished)));
  const settled = await pose();
  return { unloaded, justLoaded, settled, shadow: { unloaded: parseShadow(unloaded.boxShadow), settled: parseShadow(settled.boxShadow) } };
}

/** The prints in view with how they stack (within their chunk), their shadow and their tape, if any. */
async function printDepths(page: Page) {
  await printsSettled(page);
  const prints = await table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images
        .filter((image) => {
          const box = image.getBoundingClientRect();
          return box.x + box.width / 2 > 0 && box.x + box.width / 2 < innerWidth && box.y + box.height / 2 > 0 && box.y + box.height / 2 < innerHeight;
        })
        .map((image) => {
          const print = image.closest(".print")!;
          const chunks = [...document.querySelectorAll(".light-table .chunk")];
          const tape = print.querySelector(".tape") as HTMLImageElement | null;
          return {
            src: decodeURI(new URL((image as HTMLImageElement).src).pathname),
            chunk: chunks.indexOf(print.closest(".chunk")!),
            stack: Number(getComputedStyle(print).zIndex),
            negative: print.classList.contains("print-negative"),
            boxShadow: getComputedStyle(print).boxShadow,
            tape: tape && { src: decodeURI(new URL(tape.src).pathname), transform: getComputedStyle(tape).transform },
          };
        }),
    );
  return prints.map(({ boxShadow, ...print }) => ({ ...print, shadow: parseShadow(boxShadow) }));
}

/** The red, green and blue, from 0 to 255, of a computed CSS colour: `rgb()` or, as `color-mix()` computes, `color(srgb …)`. */
function rgbOf(colour: string) {
  const channels = colour.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  return colour.startsWith("color(srgb") ? channels.map((channel) => channel * 255) : channels;
}

/** The paper colour, sheen and number of shadow layers of each print in view. */
async function printPapers(page: Page) {
  const inView = new Set((await printsInView(page)).map((print) => print.src));
  const papers = await table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images.map((image) => {
        const print = image.closest(".print")!;
        const after = getComputedStyle(print, "::after");
        return {
          src: decodeURI(new URL((image as HTMLImageElement).src).pathname),
          tone: getComputedStyle(print).backgroundColor,
          sheen: after.content === "none" ? "none" : after.backgroundImage,
          boxShadow: getComputedStyle(print).boxShadow,
          negative: print.classList.contains("print-negative"),
        };
      }),
    );
  return papers
    .filter((paper) => inView.has(paper.src))
    .map(({ boxShadow, tone, ...paper }) => ({ ...paper, tone: rgbOf(tone), shadowLayers: parseShadow(boxShadow).layers }));
}

/** Every print in the page, and whether it has tape. */
async function renderedTape(page: Page) {
  return table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images.map((image) => ({
        src: decodeURI(new URL((image as HTMLImageElement).src).pathname),
        taped: image.closest(".print")!.querySelector(".tape") !== null,
      })),
    );
}

type WearAndPin = {
  src: string;
  tear: { src: string; mask: string } | null;
  /** Which edge of the print its torn paper edge lies along. */
  tornEdge: "top" | "bottom" | "left" | "right" | null;
  /** How far its torn paper edge reaches into the print, as a share of the print's width. */
  tornDepth: number | null;
  /** How long its torn paper edge is along the edge, as a share of the print's width. */
  tornLength: number | null;
  /** The print's width divided by its height, frame included. */
  aspect: number;
  /** Where the pin's head is, as fractions of the print's width and height from its top left. */
  pin: { src: string; x: number; y: number } | null;
  taped: boolean;
  negative: boolean;
};

/** Every print in the page with its wear (its tear), pin and tape, if any. */
async function renderedWearAndPins(page: Page): Promise<WearAndPin[]> {
  return table(page)
    .getByRole("img")
    .evaluateAll((images) => {
      const path = (image: Element) => decodeURI(new URL((image as HTMLImageElement).src).pathname);
      const edgeOf = (part: HTMLElement, print: HTMLElement) => {
        const at = (offset: number, position: number) => Math.abs(offset - position) <= 1;
        if (part.offsetWidth > part.offsetHeight) {
          if (at(part.offsetTop, 0)) return "top" as const;
          if (at(part.offsetTop + part.offsetHeight, print.offsetHeight)) return "bottom" as const;
        } else {
          if (at(part.offsetLeft, 0)) return "left" as const;
          if (at(part.offsetLeft + part.offsetWidth, print.offsetWidth)) return "right" as const;
        }
        return null;
      };
      return images.map((image) => {
        const print = image.closest(".print") as HTMLElement;
        const tear = print.querySelector(".tear");
        const pin = print.querySelector(".pin") as HTMLElement | null;
        return {
          src: path(image),
          tear: tear && { src: path(tear), mask: getComputedStyle(print).maskImage },
          tornEdge: tear && edgeOf(tear as HTMLElement, print),
          tornDepth: tear && Math.min((tear as HTMLElement).offsetWidth, (tear as HTMLElement).offsetHeight) / print.offsetWidth,
          tornLength: tear && Math.max((tear as HTMLElement).offsetWidth, (tear as HTMLElement).offsetHeight) / print.offsetWidth,
          aspect: print.offsetWidth / print.offsetHeight,
          pin: pin && { src: path(pin), x: pin.offsetLeft / print.offsetWidth, y: pin.offsetTop / print.offsetHeight },
          taped: print.querySelector(".tape") !== null,
          negative: print.classList.contains("print-negative"),
        };
      });
    });
}

/** What `read` tells of every print met wheeling across a good part of the tile. */
async function acrossTheTile<T extends { src: string }>(page: Page, read: (page: Page) => Promise<T[]>) {
  const seen = new Map<string, T>();
  await page.mouse.move(640, 400);
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 5; column++) {
      for (const print of await read(page)) seen.set(print.src, print);
      await page.mouse.wheel(1280, 0);
    }
    await page.mouse.wheel(-5 * 1280, 800);
  }
  return [...seen.values()];
}

/** The wear and pin of every print met wheeling across a good part of the tile. */
async function wearAndPinsAcrossTheTile(page: Page) {
  return acrossTheTile(page, renderedWearAndPins);
}

/** A print's frame around its photo on each side, as a share of the photo's width. */
type Frame = { top: number; right: number; bottom: number; left: number };

/** A photo's padding, top, right, bottom and left, and its width, padding included, as measured in the page. */
type Padded = { padding: number[]; width: number };

/** The frame of a print's photo, on the table or lifted, from its padding. */
function frameOf({ padding: [top, right, bottom, left], width }: Padded): Frame {
  const photoWidth = width - left - right;
  return { top: top / photoWidth, right: right / photoWidth, bottom: bottom / photoWidth, left: left / photoWidth };
}

/** Whether a frame is an instant print's: much thicker at the bottom than at the top. */
function isInstant(frame: Frame) {
  return frame.bottom > 2 * frame.top;
}

/** Every print in the page with its frame and the colour of its paper. */
async function renderedFrames(page: Page) {
  const prints = await table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images.map((image) => {
        const style = getComputedStyle(image);
        return {
          src: decodeURI(new URL((image as HTMLImageElement).src).pathname),
          padded: {
            padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat),
            width: (image as HTMLElement).offsetWidth,
          },
          paper: getComputedStyle(image.closest(".print")!).backgroundColor,
        };
      }),
    );
  return prints.map(({ padded, paper, ...print }) => ({ ...print, frame: frameOf(padded), paper: rgbOf(paper) }));
}

type WrittenTitle = { src: string; instant: boolean; title: string | null; hidden: boolean; clear: boolean; fontSize: number };

/** Every print in the page with the title written on it, if any, and whether that lies whole within the frame below its photo. */
async function renderedTitles(page: Page): Promise<WrittenTitle[]> {
  return table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images.map((image) => {
        const print = image.closest(".print") as HTMLElement;
        const title = print.querySelector(".print-title") as HTMLElement | null;
        const lines = [...(title?.children ?? [])] as HTMLElement[];
        const photoBottom = print.offsetHeight - parseFloat(getComputedStyle(image).paddingBottom);
        // Tilted a little, a line reaches slightly past its own box, so each is checked by that box within its title's.
        const clear = lines.every(
          (line) =>
            title!.offsetTop >= photoBottom - 1 &&
            title!.offsetTop + title!.offsetHeight <= print.offsetHeight + 1 &&
            line.offsetTop >= 0 &&
            line.offsetTop + line.offsetHeight <= title!.offsetHeight &&
            line.scrollWidth <= title!.clientWidth,
        );
        return {
          src: decodeURI(new URL((image as HTMLImageElement).src).pathname),
          instant: print.classList.contains("print-instant"),
          title: title && lines.map((line) => line.textContent).join(" "),
          hidden: title?.getAttribute("aria-hidden") === "true",
          clear,
          fontSize: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
        };
      }),
    );
}

/** How many photos of a photo's gallery that could have their title written on them share its title. */
function sharingTitle({ slug, title }: ReturnType<typeof photoOf>) {
  return photoLists[slug].filter((photo) => photo.table !== false && !photo.format && photo.title === title).length;
}

/** Every print in the page, whether it is a negative, the shape of its photo area and what fills that area around the photo. */
async function renderedNegatives(page: Page) {
  return table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images.map((image) => {
        const style = getComputedStyle(image);
        const area = {
          width: (image as HTMLElement).offsetWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          height: (image as HTMLElement).offsetHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
        };
        return {
          src: decodeURI(new URL((image as HTMLImageElement).src).pathname),
          negative: image.closest(".print")!.classList.contains("print-negative"),
          area,
          padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat),
          outer: { width: (image as HTMLElement).offsetWidth, height: (image as HTMLElement).offsetHeight },
          areaAspect: area.width / area.height,
          fit: style.objectFit,
          behindPhoto: { colour: style.backgroundColor, clip: style.backgroundClip },
        };
      }),
    );
}

/** The film drawn on every negative in the page: its band of film base, sprocket holes and edge print, and the filters on it. */
async function renderedFilm(page: Page) {
  return table(page)
    .locator(".print-negative")
    .evaluateAll((prints) =>
      prints.map((print) => {
        const image = print.querySelector(".print-photo") as HTMLImageElement;
        const film = print.querySelector(".print-film") as HTMLElement | null;
        const style = film && getComputedStyle(film);
        const { a, b } = new DOMMatrix(style?.transform === "none" ? undefined : style?.transform);
        const edge = film?.querySelector(".film-edge");
        const photoStyle = getComputedStyle(image);
        return {
          src: decodeURI(new URL(image.src).pathname),
          area: {
            width: image.offsetWidth - parseFloat(photoStyle.paddingLeft) - parseFloat(photoStyle.paddingRight),
            height: image.offsetHeight - parseFloat(photoStyle.paddingTop) - parseFloat(photoStyle.paddingBottom),
          },
          hidden: film?.getAttribute("aria-hidden"),
          base: style && [style.borderTopColor, style.borderLeftColor],
          band: style && [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].map(parseFloat),
          negative: film && { width: film.clientWidth, height: film.clientHeight },
          turn: Math.round((Math.atan2(b, a) * 180) / Math.PI),
          paper: getComputedStyle(print).backgroundColor,
          cutOut: style?.maskImage ?? "none",
          edgePrint: edge ? getComputedStyle(edge).color : null,
          edgeSize: edge ? parseFloat(getComputedStyle(edge).fontSize) : null,
          dx: film?.querySelector(".film-dx") !== null && film?.querySelector(".film-dx") !== undefined,
          stock: film?.querySelector(".film-edge-stock")?.textContent ?? null,
          number: film?.querySelector(".film-edge-number > span")?.textContent ?? null,
          filters: { photo: photoStyle.filter, film: style?.filter ?? null },
        };
      }),
    );
}

/** The process of a film stock, as the Analog page sets it from `black_and_white_stocks` in _config.yml. */
function processOf(film: string | undefined) {
  return film?.startsWith("Ilford") ? "black-and-white" : "colour";
}

/** How many pixels a millimetre is on the table on a desktop: a 6×4 in print (152 mm) is 260 px, the prints' average long edge. */
const PIXELS_PER_MM = 260 / 152;

/**
 * A negative's film as a share of its frame's short side, as on the Analog page around a frame 180px high: a 40px rebate
 * and 10px between frames on 35mm; on 120, true to its 56 mm frame in 61.5 mm film, a 9px rebate and the Bronica's 22px.
 */
const NEGATIVE_FILM = {
  rebate: { "35mm": 40 / 180, "120": 9 / 180 },
  ends: { "35mm": 10 / 180, "120": 22 / 180 },
};

/** The aspect of the photo area of an analog photo's negative: its frame's shape, turned as the photo is. */
function negativeAspect({ format, width, height }: { format?: string; width: number; height: number }) {
  if (format === "120") return 1;
  return height > width ? 2 / 3 : 3 / 2;
}

/** Whether every image matching `selector` on the table loads, and how many there are. */
async function allLoad(page: Page, selector: string) {
  const loads = await table(page)
    .locator(selector)
    .evaluateAll((images) => Promise.all(images.map((image) => (image as HTMLImageElement).decode().then(() => true, () => false))));
  return { count: loads.length, failed: loads.filter((loaded) => !loaded).length };
}

type Placed = { x: number; y: number };
/** A centre with the size of the outline it takes on screen, tilt included. */
type Bounded = Placed & { bounds: { width: number; height: number } };
/** A print's centre, its gallery, the untilted sizes of its paper and of the photo inside its frame, and its outline on screen. */
type PlacedPrint = Bounded & {
  src: string;
  gallery: string;
  width: number;
  height: number;
  photo: { width: number; height: number };
  negative: boolean;
  /** How it stacks: a print lies on top of those with a lower one. */
  stack: number;
};

/**
 * A gallery note, with its paper's printed pattern, its torn edges (the edge and
 * the image of the fibrous paper along it), the images masked out of its paper, whether it has a pencilled arrow, its name's
 * underline (the image under it, or "none") and its doodle: the drawing it shows (null if none or not in the page), whether it is
 * hidden from assistive technology, its height, which side of the name it lies and the filter its strokes go through (null if
 * none or not in the page).
 */
type PlacedNote = Bounded & {
  path: string;
  text: string;
  font: string;
  tilt: number;
  paperPattern: string;
  tears: { edge: string; src: string }[];
  masks: string[];
  arrow: boolean;
  underline: string;
  /** Whether each line of the name gets its own underline, as it does when the name runs onto a second line. */
  underlinedPerLine: boolean;
  nameLines: number;
  doodle: { drawing: string | null; hidden: boolean; height: number; side: "left" | "right"; hand: string | null } | null;
};
/** Every print and gallery note on one tile, with their centres in table coordinates, folded into one tile of `size`. */
type TileMap = { size: number; prints: PlacedPrint[]; notes: PlacedNote[] };

/** The prints and gallery notes rendered in the page, with their centres on screen moved by `offset`. */
async function renderedPrintsAndNotes(page: Page, offset: Placed) {
  return table(page).evaluate((table, offset) => {
    const centre = (element: Element) => {
      const box = element.getBoundingClientRect();
      return {
        x: box.x + box.width / 2 + offset.x,
        y: box.y + box.height / 2 + offset.y,
        bounds: { width: box.width, height: box.height },
      };
    };
    const prints = [...table.querySelectorAll("img:not([aria-hidden])")].map((image) => {
      const src = decodeURI(new URL((image as HTMLImageElement).src).pathname);
      const { offsetWidth: width, offsetHeight: height } = image as HTMLElement;
      const style = getComputedStyle(image);
      const photo = {
        width: width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        height: height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
      };
      const print = image.closest(".print")!;
      const negative = print.classList.contains("print-negative");
      const stack = Number(getComputedStyle(print).zIndex);
      return { ...centre(image), src, gallery: src.split("/")[1], width, height, photo, negative, stack };
    });
    const rotation = (element: Element | null) => {
      if (!element) return NaN;
      const { a, b } = new DOMMatrix(getComputedStyle(element).transform);
      return (Math.atan2(b, a) * 180) / Math.PI;
    };
    const doodleOf = (note: Element) => {
      const doodle = note.querySelector("svg");
      const name = note.querySelector(".note-name");
      if (!doodle || !name) return null;
      const id = doodle.querySelector("use")?.getAttribute("href")?.replace(/^#/, "");
      const drawn = id ? document.getElementById(id)?.querySelector("path, circle, ellipse, rect, line, polyline") : null;
      const middle = (box: DOMRect) => box.x + box.width / 2;
      const box = doodle.getBoundingClientRect();
      const hand = doodle.querySelector("use")?.getAttribute("filter")?.match(/^url\(#(.+)\)$/)?.[1];
      return {
        drawing: drawn ? id! : null,
        hidden: doodle.getAttribute("aria-hidden") === "true",
        height: box.height,
        side: middle(box) < middle(name.getBoundingClientRect()) ? ("left" as const) : ("right" as const),
        hand: hand && document.getElementById(hand) instanceof SVGFilterElement ? hand : null,
      };
    };
    const notes = [...table.querySelectorAll("a")].map((note) => {
      const paper = note.querySelector(".note-paper");
      return {
        ...centre(note),
        path: new URL((note as HTMLAnchorElement).href).pathname,
        text: note.textContent!,
        font: getComputedStyle(note).fontFamily,
        tilt: rotation(note),
        paperPattern: paper ? getComputedStyle(paper).backgroundImage : "none",
        tears: [...note.querySelectorAll(".note-tear")].map((tear) => ({
          edge: [...tear.classList].find((name) => name.startsWith("note-tear-"))!.slice("note-tear-".length),
          src: decodeURI(new URL((tear as HTMLImageElement).src).pathname),
        })),
        masks: paper ? [...getComputedStyle(paper).maskImage.matchAll(/url\("([^"]+)"\)/g)].map((match) => new URL(match[1]).pathname) : [],
        arrow: note.querySelector(".note-arrow") !== null,
        underline: getComputedStyle(note.querySelector(".note-name-text")!).backgroundImage,
        underlinedPerLine: getComputedStyle(note.querySelector(".note-name-text")!).boxDecorationBreak === "clone",
        nameLines: new Set([...note.querySelector(".note-name-text")!.getClientRects()].map((line) => Math.round(line.top))).size,
        doodle: doodleOf(note),
      };
    });
    return { prints, notes };
  }, offset);
}

/**
 * Opens the table with `seed` and expects a tier 1 gallery's note to lie wholly in the first view, below the header,
 * with no print covering its middle, so a visitor sees at once whose prints these are.
 */
async function expectStartBesideTier1Note(page: Page, seed: number) {
  await openTable(page, { seed });
  const notesInView = await table(page).evaluate((table) => {
    const top = document.querySelector("body > header")!.getBoundingClientRect().bottom;
    return [...table.querySelectorAll("a")].flatMap((note) => {
      const box = note.getBoundingClientRect();
      const inView = box.left >= 0 && box.top >= top && box.right <= innerWidth && box.bottom <= innerHeight;
      const uncovered = note.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      return inView && uncovered ? [new URL((note as HTMLAnchorElement).href).pathname.split("/")[1]] : [];
    });
  });
  expect(notesInView.filter((gallery) => tierOf(gallery) === 1), `notes in view: ${notesInView}`).not.toEqual([]);
}

/**
 * Opens the table with `seed` and expects most prints in view to be tier 1 galleries': a visit starts beside a tier 1
 * note, and only at the edges of the view may another tier's prints show.
 */
async function expectStartAmidTier1(page: Page, seed: number) {
  await openTable(page, { seed });
  const view = page.viewportSize()!;
  const inView = ({ x, y }: Placed) => x > 0 && x < view.width && y > 0 && y < view.height;
  const { prints } = await renderedPrintsAndNotes(page, { x: 0, y: 0 });

  const galleriesInView = prints.filter(inView).map((print) => print.gallery);
  const tier1 = galleriesInView.filter((gallery) => tierOf(gallery) === 1);
  expect(tier1.length / galleriesInView.length, `galleries in view: ${galleriesInView}`).toBeGreaterThan(0.5);
}

/**
 * Wheels across more than a whole tile, recording where every print and note lies on the table.
 * The tile's size is how far apart two sightings of the same print are.
 */
async function mapTheTile(page: Page): Promise<TileMap> {
  const view = page.viewportSize()!;
  const prints: PlacedPrint[] = [];
  const notes: PlacedNote[] = [];
  await page.mouse.move(view.width / 2, view.height / 2);
  for (let row = 0; row < 9; row++) {
    for (let column = 0; column < 8; column++) {
      const seen = await renderedPrintsAndNotes(page, { x: column * view.width, y: row * view.height });
      prints.push(...seen.prints);
      notes.push(...seen.notes);
      await page.mouse.wheel(view.width, 0);
    }
    await page.mouse.wheel(-8 * view.width, view.height);
  }

  const sightings = Map.groupBy(prints, (print) => print.src);
  const repeats = [...sightings.values()].flatMap(([first, ...others]) =>
    others.flatMap((other) => {
      const dx = Math.abs(other.x - first.x);
      const dy = Math.abs(other.y - first.y);
      return dx < 1 && dy > 100 ? [dy] : dy < 1 && dx > 100 ? [dx] : [];
    }),
  );
  if (repeats.length === 0) throw new Error("the tile never repeated");
  const size = Math.min(...repeats);
  const fold = <T extends Placed>(item: T) => ({ ...item, x: modulo(item.x, size), y: modulo(item.y, size) });
  const foldedNotes: PlacedNote[] = [];
  for (const note of notes.map(fold)) {
    const seenBefore = foldedNotes.some((other) => other.path === note.path && distanceOnTile(other, note, size) < 2);
    if (!seenBefore) foldedNotes.push(note);
  }
  return { size, prints: [...sightings.values()].map(([first]) => fold(first)), notes: foldedNotes };
}

function modulo(value: number, divisor: number) {
  return ((value % divisor) + divisor) % divisor;
}

/** How far `to` lies from `from` on a tile of `size` that repeats endlessly, by the shortest way round. */
function offsetOnTile(from: Placed, to: Placed, size: number) {
  const wrap = (delta: number) => modulo(delta + size / 2, size) - size / 2;
  return { x: wrap(to.x - from.x), y: wrap(to.y - from.y) };
}

function distanceOnTile(from: Placed, to: Placed, size: number) {
  const { x, y } = offsetOnTile(from, to, size);
  return Math.hypot(x, y);
}

/**
 * How much of the smaller of two prints' photos, untilted, the other's covers, from 0 to 1. Their frames don't count, so a
 * new title, which changes a print's frame but not where it lies, never changes it.
 */
function overlapOnTile(a: PlacedPrint, b: PlacedPrint, size: number) {
  const offset = offsetOnTile(a, b, size);
  const across = Math.max(0, (a.photo.width + b.photo.width) / 2 - Math.abs(offset.x));
  const down = Math.max(0, (a.photo.height + b.photo.height) / 2 - Math.abs(offset.y));
  return (across * down) / Math.min(a.photo.width * a.photo.height, b.photo.width * b.photo.height);
}

/** Whether the outlines on screen of two things on the table overlap. */
function outlinesOverlap(a: Bounded, b: Bounded, size: number) {
  const offset = offsetOnTile(a, b, size);
  return (
    Math.abs(offset.x) < (a.bounds.width + b.bounds.width) / 2 && Math.abs(offset.y) < (a.bounds.height + b.bounds.height) / 2
  );
}

function longEdge(print: PlacedPrint) {
  return Math.max(print.photo.width, print.photo.height);
}

function mean(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * `prints` in groups that overlap: two prints lie in one group when either covers more than 75% of the other,
 * which only a pile's prints do, more than two at a time. A print overlapping no other is a group of its own.
 */
function overlappingGroupsOf(prints: PlacedPrint[], size: number) {
  const seen = new Set<PlacedPrint>();
  const groups: PlacedPrint[][] = [];
  // A negative, far smaller than a print, overlaps any print it lies on: it joins a group, but never joins two together.
  const negativesLast = [...prints.filter((print) => !print.negative), ...prints.filter((print) => print.negative)];
  for (const print of negativesLast) {
    if (seen.has(print)) continue;
    const group = [print];
    seen.add(print);
    for (const member of group) {
      if (member.negative) continue;
      for (const other of prints) {
        if (!seen.has(other) && overlapOnTile(member, other, size) > 0.75) {
          seen.add(other);
          group.push(other);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

/** The middle of `prints`, all close together on a tile of `size`. */
function middleOnTile(prints: PlacedPrint[], size: number): Placed {
  const [first] = prints;
  const offsets = prints.map((print) => offsetOnTile(first, print, size));
  return { x: first.x + mean(offsets.map(({ x }) => x)), y: first.y + mean(offsets.map(({ y }) => y)) };
}

/** The prints of `prints` nearest `print` on a tile of `size`, nearest first. */
function nearestOnTile(print: PlacedPrint, prints: PlacedPrint[], size: number, count: number) {
  return prints
    .filter((other) => other !== print)
    .sort((a, b) => distanceOnTile(print, a, size) - distanceOnTile(print, b, size))
    .slice(0, count);
}

/** A gallery note in view whose middle no print covers: its gallery's page, its text and its middle on screen. */
async function noteInView(page: Page) {
  for (let tries = 0; tries < 40; tries++) {
    const found = await table(page).evaluate((table) => {
      const bottom = table.getBoundingClientRect().bottom;
      for (const note of table.querySelectorAll("a")) {
        const box = note.getBoundingClientRect();
        const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const inView = box.left > 20 && box.top > 80 && box.right < innerWidth - 20 && box.bottom < bottom - 40;
        if (inView && note.contains(document.elementFromPoint(point.x, point.y))) {
          return { path: new URL((note as HTMLAnchorElement).href).pathname, text: note.textContent!, point };
        }
      }
      return null;
    });
    if (found) return found;
    const view = page.viewportSize()!;
    await page.mouse.move(view.width / 2, view.height / 2);
    await page.mouse.wheel(view.width / 2, view.height / 4);
  }
  throw new Error("no gallery note found in view");
}

/** How bright the page looks within `clip` on screen, from 0 (black) to 255 (white), averaged over its pixels. */
async function brightness(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const png = await page.screenshot({ clip });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    let sum = 0;
    for (let index = 0; index < pixels.length; index += 4) sum += (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
    return sum / (pixels.length / 4);
  }, png.toString("base64"));
}

type Point = { x: number; y: number };
/** A point to click or drag from, and the photo of the print it is on, or null for a point on the bare table. */
type Spot = { point: Point; src: string | null };

/** Points the visitor might use, found among the prints rendered on the table. */
type SpotFinder<S extends Spot> = (page: Page) => Promise<S[]>;

/**
 * The first spot in view that shows what it says (its print on top, or the bare table); wheels on until there is one,
 * across the table and, for things too few to be met along one band of it, `down` it too.
 */
async function searchTable<S extends Spot>(page: Page, what: string, find: SpotFinder<S>, { down = 0 } = {}): Promise<S> {
  for (let tries = 0; tries < 40; tries++) {
    const found = await firstShowing(page, await find(page));
    if (found) return found;
    await page.mouse.move(640, 400);
    await page.mouse.wheel(640, down);
  }
  throw new Error(`no ${what} found in view`);
}

/** The first of `spots` in view where the visitor sees its print on top, or the bare table, looking past tape, pins and wear. */
async function firstShowing<S extends Spot>(page: Page, spots: S[]): Promise<S | null> {
  const index = await table(page).evaluate((table, spots) => {
    return spots.findIndex(({ point, src }) => {
      const inView = point.x > 20 && point.y > 20 && point.x < innerWidth - 120 && point.y < table.getBoundingClientRect().bottom - 60;
      const under = document.elementsFromPoint(point.x, point.y).find((element) => !element.matches(".print > [aria-hidden]"));
      const photo = under?.closest(".print")?.querySelector("img");
      if (src === null) return inView && table.contains(under!) && !photo && !under!.closest("a");
      return inView && photo && decodeURI(new URL(photo.src).pathname) === src;
    });
  }, spots);
  return spots[index] ?? null;
}

/** A point on each print's tape, just inside the print. */
const onTape: SpotFinder<Spot & { src: string }> = (page) =>
  table(page).evaluate((table) =>
    [...table.querySelectorAll(".tape")].map((tape) => {
      const print = tape.closest(".print")!;
      const tapeBox = tape.getBoundingClientRect();
      const printBox = print.getBoundingClientRect();
      const centre = { x: tapeBox.x + tapeBox.width / 2, y: tapeBox.y + tapeBox.height / 2 };
      const inward = { x: printBox.x + printBox.width / 2 - centre.x, y: printBox.y + printBox.height / 2 - centre.y };
      const length = Math.hypot(inward.x, inward.y);
      const point = { x: centre.x + (inward.x / length) * 5, y: centre.y + (inward.y / length) * 5 };
      return { point, src: decodeURI(new URL(print.querySelector("img")!.src).pathname) };
    }),
  );

/** A point on each element matching `selector` on a print, such as a pin. */
function onPart(selector: string): SpotFinder<Spot & { src: string }> {
  return (page) =>
    table(page).evaluate(
      (table, selector) =>
        [...table.querySelectorAll(selector)].map((part) => {
          const box = part.getBoundingClientRect();
          const point = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 };
          return { point, src: decodeURI(new URL(part.closest(".print")!.querySelector("img")!.src).pathname) };
        }),
      selector,
    );
}

/** The centre of each print matching `selector`. */
function atCentreOf(selector: string): SpotFinder<Spot & { src: string }> {
  return (page) =>
    table(page).evaluate(
      (table, selector) =>
        [...table.querySelectorAll(selector)].map((print) => {
          const photo = print.querySelector("img")!;
          const box = photo.getBoundingClientRect();
          return { point: { x: box.x + box.width / 2, y: box.y + box.height / 2 }, src: decodeURI(new URL(photo.src).pathname) };
        }),
      selector,
    );
}

/** A point on the bare table just past the top edge of each pinned print, within its pin's image, above the head. */
const pastPinnedEdge: SpotFinder<Spot> = (page) =>
  table(page).evaluate((table) =>
    [...table.querySelectorAll(".pin")].flatMap((pin) => {
      const print = pin.closest(".print") as HTMLElement;
      const { a, b } = new DOMMatrix(getComputedStyle(print).transform);
      const angle = Math.atan2(b, a);
      const centreOf = (element: Element) => {
        const box = element.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const printCentre = centreOf(print);
      const pinCentre = centreOf(pin);
      const toPrint = (x: number, y: number) => ({
        x: Math.cos(angle) * x + Math.sin(angle) * y,
        y: -Math.sin(angle) * x + Math.cos(angle) * y,
      });
      const pinOnPrint = toPrint(pinCentre.x - printCentre.x, pinCentre.y - printCentre.y);
      const pinTop = pinOnPrint.y - (pin as HTMLElement).offsetHeight / 2;
      const printTop = -print.offsetHeight / 2;
      if (pinTop > printTop - 2) return [];
      const y = (pinTop + printTop) / 2;
      const point = {
        x: printCentre.x + Math.cos(angle) * pinOnPrint.x - Math.sin(angle) * y,
        y: printCentre.y + Math.sin(angle) * pinOnPrint.x + Math.cos(angle) * y,
      };
      return [{ point, src: null }];
    }),
  );

/** The lifted print's tear, like those of a print on the table, and whether it has a pin or tape. */
async function liftedWear(page: Page) {
  return liftedPrint(page).evaluate((figure) => {
    const tear = figure.querySelector(".tear") as HTMLImageElement | null;
    const photo = figure.querySelector("img:not([aria-hidden])")!;
    return {
      tear: tear && { src: decodeURI(new URL(tear.src).pathname), mask: getComputedStyle(photo).maskImage },
      pinned: figure.querySelector(".pin") !== null,
      taped: figure.querySelector(".tape") !== null,
    };
  });
}

function lampOf(page: Page) {
  return page.locator(".table-lamp");
}

/**
 * Which of `selectors` lie at `point`, topmost first. Layers that let the pointer through, as the lamp does,
 * are made to catch it for the moment of looking.
 */
async function layersAt(page: Page, point: Point, selectors: string[]) {
  return page.evaluate(
    ({ point, selectors }) => {
      const style = document.createElement("style");
      style.textContent = `${selectors.join(", ")} { pointer-events: auto !important; }`;
      document.head.append(style);
      const stack = document.elementsFromPoint(point.x, point.y);
      style.remove();
      const depth = (selector: string) => stack.findIndex((element) => element.closest(selector));
      return selectors.filter((selector) => depth(selector) >= 0).sort((a, b) => depth(a) - depth(b));
    },
    { point, selectors },
  );
}

/** The table's background colour, and where its grain texture lies on screen, whether its image loads and its average colour. */
async function tableTexture(page: Page) {
  return table(page).evaluate(async (table) => {
    const textured = [table, ...table.querySelectorAll("*")].find((element) =>
      getComputedStyle(element).backgroundImage.startsWith("url("),
    );
    if (!textured) throw new Error("no element on the table has a texture image");
    const style = getComputedStyle(textured);
    const image = new Image();
    image.src = style.backgroundImage.slice(5, -2);
    const loaded = await image.decode().then(
      () => image.naturalWidth > 0,
      () => false,
    );
    const context = new OffscreenCanvas(1, 1).getContext("2d")!;
    if (loaded) context.drawImage(image, 0, 0, 1, 1);
    const average = [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    const box = textured.getBoundingClientRect();
    return {
      colour: getComputedStyle(table).backgroundColor,
      texture: { loaded, average, x: Math.round(box.x), y: Math.round(box.y), size: parseFloat(style.backgroundSize) },
    };
  });
}

/** Expects each gallery's prints to form one group on the tile. */
function expectOneGroupPerGallery({ size, prints }: TileMap) {
  // Two prints are close when their centres are within about two and a half prints' width of each other.
  const close = 600;
  for (const [gallery, galleryPrints] of Map.groupBy(prints, (print) => print.gallery)) {
    const group = new Set([galleryPrints[0]]);
    for (const print of group) {
      for (const other of galleryPrints) if (distanceOnTile(print, other, size) < close) group.add(other);
    }
    expect(group.size, gallery).toBe(galleryPrints.length);
  }
}

/** Expects every stretch of the tile three prints wide and high to hold at least two. */
function expectNoThinPatch({ size, prints }: TileMap) {
  // About three prints wide and high on a desktop, so it holds about nine; a gallery note keeps two of them free,
  // and the prints around it lie a little away from it.
  const stretch = 690;
  let fewest = Infinity;
  for (let top = 0; top < size; top += stretch / 6) {
    for (let left = 0; left < size; left += stretch / 6) {
      const inside = prints.filter((print) => {
        const x = modulo(print.x - left, size);
        const y = modulo(print.y - top, size);
        return x < stretch && y < stretch;
      });
      fewest = Math.min(fewest, inside.length);
    }
  }
  expect(fewest).toBeGreaterThanOrEqual(2);
}

/** Expects each gallery to have one pile of 4 to 6 prints. */
function expectOnePilePerGallery({ size, prints }: TileMap) {
  for (const [gallery, galleryPrints] of Map.groupBy(prints, (print) => print.gallery)) {
    const piles = overlappingGroupsOf(galleryPrints, size)
      .filter((group) => group.length > 2)
      .map((pile) => pile.length);
    expect(piles.length, gallery).toBe(1);
    expect(piles[0], gallery).toBeGreaterThanOrEqual(4);
    expect(piles[0], gallery).toBeLessThanOrEqual(6);
  }
}

/** Expects each gallery to have one hero print, by its note but not covering it. */
function expectHeroByEachNote({ size, prints, notes }: TileMap) {
  for (const [gallery, galleryPrints] of Map.groupBy(prints, (print) => print.gallery)) {
    // Other prints are 220–300 px on the long edge, so a hero 1.4 times their average stands out from the largest of them.
    // Negatives, true to scale, are far smaller than any print, and never a hero.
    const [hero, ...others] = galleryPrints.filter((print) => !print.negative).sort((a, b) => longEdge(b) - longEdge(a));
    expect(longEdge(hero) / longEdge(others[0]), gallery).toBeGreaterThan(1.15);
    const scale = longEdge(hero) / mean(others.map(longEdge));
    expect(scale, gallery).toBeGreaterThan(1.25);
    expect(scale, gallery).toBeLessThan(1.55);

    const note = notes.find((candidate) => candidate.path === `/${gallery}/`)!;
    expect(distanceOnTile(hero, note, size), gallery).toBeLessThan(400);
    expect(outlinesOverlap(hero, note, size), gallery).toBe(false);
  }
}

test.describe("table page as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("a visible list links to every menu gallery and no table is shown", async ({ page }) => {
    await page.goto("/table/");
    const galleryList = page.getByRole("navigation", { name: "Galleries" });

    await expect(galleryList).toBeVisible();
    const links = await galleryList.getByRole("link").evaluateAll((links) =>
      links.map((link) => ({ name: link.textContent, path: new URL((link as HTMLAnchorElement).href).pathname })),
    );
    expect(links).toEqual(menuGalleries.map((gallery) => ({ name: gallery.name, path: `/${gallery.slug}/` })));
    await expect(page.getByRole("region", { name: "Prints" })).toBeHidden();
  });

  test("every gallery with photos names a doodle for its note that the page draws", async ({ page }) => {
    await page.goto("/table/");
    const drawn = await page.locator(".note-doodles symbol").evaluateAll((symbols) =>
      symbols.filter((symbol) => symbol.querySelector("path")).map((symbol) => symbol.id),
    );

    for (const gallery of portfolio.galleries.filter((candidate) => photoLists[candidate.slug])) {
      expect(gallery.doodle, gallery.slug).toBeTruthy();
      expect(drawn, gallery.slug).toContain(`doodle-${gallery.doodle}`);
    }
  });

  test('the table holds every photo of every gallery except those marked "table": false', async ({ page }) => {
    await page.goto("/table/");
    const galleries: { slug: string; photos: { thumb: string }[] }[] = JSON.parse(
      (await page.locator("#table-galleries").textContent())!,
    );

    const onTable = galleries.flatMap((gallery) => gallery.photos.map((photo) => `${gallery.slug}/${decodeURI(photo.thumb)}`));
    const expected = Object.entries(photoLists).flatMap(([slug, photos]) =>
      photos.filter((photo) => photo.table !== false).map((photo) => `${slug}/${photo.thumb}`),
    );
    expect(onTable.sort()).toEqual(expected.sort());
  });

  test("has the shared header and no footer", async ({ page }) => {
    await page.goto("/table/");
    await expectSharedHeader(page);
  });

  test("has its own title and description", async ({ page }) => {
    await page.goto("/table/");

    await expect(page).toHaveTitle("Table | carrels.photography");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /photo by Alexander Carrels as prints/);
  });
});

test.describe("table page on a desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("shows thumbnails with alt text on load", async ({ page }) => {
    await openTable(page);
    const prints = await printsInView(page);

    expect(prints.length).toBeGreaterThan(8);
    expect(prints.filter((print) => !thumbnails.has(print.src))).toEqual([]);
    expect(prints.filter((print) => print.alt.trim() === "")).toEqual([]);
  });

  test("visits with the same Math.random show the same prints and gallery notes in the same places, stacked, shadowed, pinned and worn alike", async ({
    page,
    context,
  }) => {
    await openTable(page);
    const secondVisit = await context.newPage();
    await openTable(secondVisit);

    expect(await printsInView(secondVisit)).toEqual(await printsInView(page));
    expect(await printDepths(secondVisit)).toEqual(await printDepths(page));
    expect(await renderedWearAndPins(secondVisit)).toEqual(await renderedWearAndPins(page));
    const { notes } = await renderedPrintsAndNotes(page, { x: 0, y: 0 });
    expect(notes.length).toBeGreaterThan(0);
    expect((await renderedPrintsAndNotes(secondVisit, { x: 0, y: 0 })).notes).toEqual(notes);
  });

  test("of two prints in the same chunk, the one lying higher casts the longer, softer shadow", async ({ page }) => {
    await openTable(page);
    // A negative, thin film lying flat, casts the shadow of the lowest print however high it lies.
    const prints = (await printDepths(page)).filter((print) => !print.negative);
    const pairs = prints.flatMap((higher) =>
      prints.filter((lower) => lower.chunk === higher.chunk && lower.stack < higher.stack).map((lower) => ({ higher, lower })),
    );

    expect(pairs.length).toBeGreaterThan(10);
    for (const { higher, lower } of pairs) {
      expect(higher.shadow.blur, `${higher.src} over ${lower.src}`).toBeGreaterThan(lower.shadow.blur);
      expect(higher.shadow.offset, `${higher.src} over ${lower.src}`).toBeGreaterThan(lower.shadow.offset);
    }
  });

  test("a refresh shows the table in a new arrangement; returning from a gallery, or opening the page again in the tab, shows the same one", async ({
    page,
  }) => {
    const placesOfPrints = async () => {
      await expect(table(page).getByRole("img").first()).toBeVisible();
      const prints = await acrossTheTile(page, (page) =>
        table(page)
          .getByRole("img")
          .evaluateAll((images) =>
            images.map((image) => {
              const { left, top } = (image.closest(".print") as HTMLElement).style;
              return { src: decodeURI(new URL((image as HTMLImageElement).src).pathname), place: `${left} ${top}` };
            }),
          ),
      );
      return new Map(prints.map(({ src, place }) => [src, place]));
    };
    /** The share of the prints met in both sweeps that lie in the same place in their chunk. */
    const shareInPlace = (before: Map<string, string>, after: Map<string, string>) => {
      const met = [...before.keys()].filter((src) => after.has(src));
      expect(met.length).toBeGreaterThan(100);
      return met.filter((src) => before.get(src) === after.get(src)).length / met.length;
    };
    await page.goto("/table/");
    const first = await placesOfPrints();

    await page.goto("/munich/");
    await page.goBack();
    expect(shareInPlace(first, await placesOfPrints())).toBe(1);
    await page.goto("/munich/");
    await page.goto("/table/");
    expect(shareInPlace(first, await placesOfPrints())).toBe(1);

    await page.reload();
    const refreshed = await placesOfPrints();
    expect(shareInPlace(first, refreshed)).toBeLessThan(0.05);
    await page.goto("/munich/");
    await page.goBack();
    expect(shareInPlace(refreshed, await placesOfPrints())).toBe(1);
  });

  test("the table still shows where the browser blocks storage", async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        },
      }),
    );
    await page.goto("/table/");
    await expect(table(page).getByRole("img").first()).toBeVisible();
  });

  for (const seed of [42, 7, 1234, 99999]) {
    test(`a random arrangement holds every photo, keeps galleries, piles and hero prints as they should lie and has no thin patch (seed ${seed})`, async ({
      page,
    }) => {
      await openTable(page, { seed, randomly: true });
      const tile = await mapTheTile(page);

      expect(await page.evaluate(() => sessionStorage.getItem("table-arrangement"))).not.toBe(String(PINNED_ARRANGEMENT));
      const onTable = Object.values(photoLists).flatMap((photos) => photos.filter((photo) => photo.table !== false));
      expect(tile.prints.length).toBe(onTable.length);
      expectOneGroupPerGallery(tile);
      expectNoThinPatch(tile);
      expectOnePilePerGallery(tile);
      expectHeroByEachNote(tile);
    });
  }

  test("each visit starts at a point on the table chosen by Math.random", async ({ page, context }) => {
    await openTable(page, { seed: 42 });
    const otherSeed = await context.newPage();
    await openTable(otherSeed, { seed: 7 });

    expect((await printsInView(otherSeed)).map((print) => print.src)).not.toEqual(
      (await printsInView(page)).map((print) => print.src),
    );
  });

  for (const seed of [42, 7, 1234, 99999]) {
    test(`a visit starts amid tier 1 galleries: most prints in view are theirs (seed ${seed})`, async ({
      page,
    }) => {
      await expectStartAmidTier1(page, seed);
    });
  }

  for (const seed of [42, 7, 1234, 99999, 31337, 2024]) {
    test(`a visit starts beside a tier 1 gallery's note, in full view below the header (seed ${seed})`, async ({ page }) => {
      await expectStartBesideTier1Note(page, seed);
    });
  }

  test("on average over visits, tier 1 galleries lie nearest where a visit starts, tier 3 galleries farthest", async ({
    page,
    context,
  }) => {
    test.slow(); // It maps the whole tile, then opens six more visits.
    await openTable(page);
    const view = page.viewportSize()!;
    const { size, prints } = await mapTheTile(page);
    const onTile = new Map(prints.map((print) => [print.src, print]));

    const starts: Placed[] = [];
    for (const seed of [42, 7, 1234, 99999, 31337, 2024]) {
      const visit = await context.newPage();
      await openTable(visit, { seed });
      const [seen] = (await renderedPrintsAndNotes(visit, { x: 0, y: 0 })).prints;
      const mapped = onTile.get(seen.src)!;
      starts.push({ x: mapped.x - seen.x + view.width / 2, y: mapped.y - seen.y + view.height / 2 });
      await visit.close();
    }

    const meanDistance = (tier: number) =>
      mean(
        starts.flatMap((start) =>
          prints.filter((print) => tierOf(print.gallery) === tier).map((print) => distanceOnTile(start, print, size)),
        ),
      );
    expect(meanDistance(1)).toBeLessThan(meanDistance(2));
    expect(meanDistance(2)).toBeLessThan(meanDistance(3));
  });

  test("each gallery's prints lie together: most of a print's nearest neighbours come from its own gallery", async ({ page }) => {
    await openTable(page);
    const { size, prints } = await mapTheTile(page);
    expect(prints.length).toBe(thumbnailsOnTable.size);

    const neighbours = 6;
    const sameGallery = prints.map((print) => {
      const nearest = prints
        .filter((other) => other !== print)
        .sort((a, b) => distanceOnTile(print, a, size) - distanceOnTile(print, b, size))
        .slice(0, neighbours);
      return nearest.filter((other) => other.gallery === print.gallery).length / neighbours;
    });
    const share = sameGallery.reduce((sum, value) => sum + value, 0) / prints.length;
    // Mixed at random, a print's neighbours would come from its gallery about 8% of the time.
    expect(share).toBeGreaterThan(0.5);
  });

  test("no print lies far from the rest of its gallery: each gallery's prints form one group on the tile", async ({ page }) => {
    await openTable(page);
    expectOneGroupPerGallery(await mapTheTile(page));
  });

  test("the table has no large empty patch: every stretch of it three prints wide and high holds some", async ({ page }) => {
    await openTable(page);
    expectNoThinPatch(await mapTheTile(page));
  });

  test("each gallery on the table has one handwritten, slightly tilted note per tile, with its menu name, amid its prints and never under one", async ({
    page,
  }) => {
    await openTable(page);
    const { size, prints, notes } = await mapTheTile(page);
    const galleriesOnTable = portfolio.galleries.filter((gallery) => prints.some((print) => print.gallery === gallery.slug));

    expect(galleriesOnTable.length).toBeGreaterThan(10);
    expect(notes.map((note) => note.path).sort()).toEqual(galleriesOnTable.map((gallery) => `/${gallery.slug}/`).sort());
    const tilts = notes.map((note) => Math.abs(note.tilt));
    expect(Math.max(...tilts)).toBeLessThanOrEqual(8);
    expect(tilts.filter((tilt) => tilt > 1).length).toBeGreaterThan(notes.length / 2);
    for (const gallery of galleriesOnTable) {
      const note = notes.find((candidate) => candidate.path === `/${gallery.slug}/`)!;
      expect(note.text, gallery.slug).toBe(gallery.name);
      expect(note.font, gallery.slug).toMatch(/^"Carrels Hand"/);

      // A note keeps two cells free of prints: 460 × 230 px on a desktop.
      const printsInItsCells = prints.filter((print) => {
        const offset = offsetOnTile(note, print, size);
        return Math.abs(offset.x) < 230 && Math.abs(offset.y) < 115;
      });
      expect(printsInItsCells.map((print) => print.src), gallery.slug).toEqual([]);

      // The note lies about as near the middle as its gallery's most central print or pile: on average no further from
      // the others. A pile counts once, at its middle, or the prints in it would seem central for lying on each other.
      const spots = overlappingGroupsOf(
        prints.filter((print) => print.gallery === gallery.slug),
        size,
      ).map((group) => middleOnTile(group, size));
      const meanDistance = (from: Placed) => mean(spots.map((spot) => distanceOnTile(from, spot, size)));
      const mostCentral = Math.min(...spots.map(meanDistance));
      expect(meanDistance(note), gallery.slug).toBeLessThan(mostCentral * 1.15);
    }
  });

  test("each gallery has one tight pile of 4 to 6 prints, overlapping far more than its other prints do", async ({ page }) => {
    await openTable(page);
    expectOnePilePerGallery(await mapTheTile(page));
  });

  test("negatives lie together, 3 to 5 loosely scattered side by side, not one to a print's place", async ({ page }) => {
    await openTable(page);
    const { size, prints } = await mapTheTile(page);
    const negatives = prints.filter((print) => print.negative);
    expect(negatives.length).toBeGreaterThan(10);

    // Two negatives lie together when their centres are within about two negatives' width, far less than a print's.
    const together = 130;
    const seen = new Set<PlacedPrint>();
    const groups: PlacedPrint[][] = [];
    for (const negative of negatives) {
      if (seen.has(negative)) continue;
      const group = [negative];
      seen.add(negative);
      for (const member of group) {
        for (const other of negatives) {
          if (!seen.has(other) && distanceOnTile(member, other, size) < together) {
            seen.add(other);
            group.push(other);
          }
        }
      }
      groups.push(group);
    }
    const sizes = groups.map((group) => group.length);
    expect(Math.min(...sizes), `group sizes: ${sizes}`).toBeGreaterThanOrEqual(3);
    expect(Math.max(...sizes), `group sizes: ${sizes}`).toBeLessThanOrEqual(5);
  });

  test("each gallery has one hero print, about 1.4 times the size of its others, by its note but not covering it", async ({
    page,
  }) => {
    await openTable(page);
    expectHeroByEachNote(await mapTheTile(page));
  });

  test("the hero print of each gallery but Analog is its first photo", async ({ page }) => {
    await openTable(page);
    const { prints } = await mapTheTile(page);

    const galleries = rankedPrints(prints);
    expect(galleries.size).toBeGreaterThan(10);
    for (const [gallery, galleryPrints] of galleries) {
      const hero = galleryPrints.reduce((largest, print) => (longEdge(print) > longEdge(largest) ? print : largest));
      expect(hero.rank, gallery).toBe(0);
    }
  });

  test("the pile of each gallery but Analog holds none of its better half, the best of them on top", async ({ page }) => {
    await openTable(page);
    const { size, prints } = await mapTheTile(page);

    for (const [gallery, galleryPrints] of rankedPrints(prints)) {
      const pile = overlappingGroupsOf(galleryPrints, size).find((group) => group.length > 2)!;
      const topmostFirst = pile.sort((a, b) => b.stack - a.stack).map((print) => rankOf(print.src)!);
      expect(Math.min(...topmostFirst), gallery).toBeGreaterThanOrEqual(0.5);
      expect(topmostFirst[0], gallery).toBe(Math.min(...topmostFirst));
    }
  });

  test("prints near a gallery's note are mostly, but not only, from its better half, Analog's aside", async ({ page }) => {
    await openTable(page);
    const { size, prints, notes } = await mapTheTile(page);

    const nearNotes = [...rankedPrints(prints)].flatMap(([gallery, galleryPrints]) => {
      const note = notes.find((candidate) => candidate.path === `/${gallery}/`)!;
      const nearestFirst = galleryPrints.sort((a, b) => distanceOnTile(note, a, size) - distanceOnTile(note, b, size));
      return nearestFirst.slice(0, Math.round(nearestFirst.length / 4));
    });
    const betterHalf = nearNotes.filter((print) => print.rank < 0.5).length / nearNotes.length;
    expect(betterHalf).toBeGreaterThan(0.68);
    expect(betterHalf).toBeLessThan(0.85);
  });

  test("better-ranked prints are gradually larger: the first tenth about 285 px on the long edge, the middle 260 px, the last 235 px", async ({ page }) => {
    await openTable(page);
    const { prints } = await mapTheTile(page);

    const ranked = [...rankedPrints(prints).values()].flat().filter((print) => print.rank > 0);
    const sizes = (wanted: (rank: number) => boolean) => ranked.filter((print) => wanted(print.rank)).map(longEdge);
    expect(Math.abs(mean(sizes((rank) => rank < 0.1)) - 283)).toBeLessThan(6);
    expect(Math.abs(mean(sizes((rank) => rank > 0.45 && rank < 0.55)) - 260)).toBeLessThan(6);
    expect(Math.abs(mean(sizes((rank) => rank > 0.9)) - 237)).toBeLessThan(6);
    expect(Math.min(...ranked.map(longEdge))).toBeGreaterThanOrEqual(219);
    expect(Math.max(...ranked.map(longEdge))).toBeLessThanOrEqual(301);
  });

  test("Analog's photos, listed by film, are not ranked: its earlier prints are no larger than its later ones", async ({ page }) => {
    await openTable(page);
    const { prints } = await mapTheTile(page);

    const inOrder = photoLists.analog.flatMap((photo) => prints.filter((print) => print.src === `/analog/images/${photo.thumb}`));
    const sizes = inOrder.filter((print) => !print.negative).map(longEdge).filter((size) => size <= 301);
    const half = Math.floor(sizes.length / 2);
    // Were they ranked, the earlier half would be about 25 px larger.
    expect(Math.abs(mean(sizes.slice(0, half)) - mean(sizes.slice(half)))).toBeLessThan(15);
  });

  test("where two prints of a gallery overlap, the better-ranked one lies on top about four times in five", async ({ page }) => {
    await openTable(page);
    const { size, prints } = await mapTheTile(page);

    let overlaps = 0;
    let betterOnTop = 0;
    for (const galleryPrints of rankedPrints(prints).values()) {
      galleryPrints.forEach((print, index) => {
        for (const other of galleryPrints.slice(index + 1)) {
          if (print.stack === other.stack || overlapOnTile(print, other, size) === 0) continue;
          overlaps++;
          if (print.rank < other.rank === print.stack > other.stack) betterOnTop++;
        }
      });
    }
    expect(overlaps).toBeGreaterThan(200);
    expect(betterOnTop / overlaps).toBeGreaterThan(0.73);
    expect(betterOnTop / overlaps).toBeLessThan(0.87);
  });

  test("no print of a gallery's best quarter is torn, Analog's aside, but some of the next quarter are", async ({ page }) => {
    await openTable(page);
    const wear = await wearAndPinsAcrossTheTile(page);

    const best = wear.filter((print) => (rankOf(print.src) ?? 1) < 0.25);
    expect(best.length).toBeGreaterThan(50);
    expect(best.filter((print) => print.tear).map((print) => print.src)).toEqual([]);
    const nextQuarter = wear.filter((print) => (rankOf(print.src) ?? 1) >= 0.25 && rankOf(print.src)! < 0.5);
    expect(nextQuarter.filter((print) => print.tear).length).toBeGreaterThan(2);
  });

  test("each gallery note lies on a scrap of lined or blank paper, never checkered, with no arrow", async ({ page }) => {
    await openTable(page);
    const { notes } = await mapTheTile(page);

    // Lined paper has one ruling of lines across it (and a margin line down it); checkered paper had a second ruling.
    const rulings = (note: PlacedNote) => note.paperPattern.split("repeating-linear-gradient(").length - 1;
    expect(new Set(notes.map(rulings)), "both lined and blank paper").toEqual(new Set([0, 1]));
    for (const note of notes) expect(note.arrow, note.path).toBe(false);
  });

  test("each gallery note's scrap is torn by hand along one edge or two adjacent ones, in different tears, and cut straight along the rest", async ({
    page,
  }) => {
    await openTable(page);
    const { notes } = await mapTheTile(page);

    const corners = new Set(["bottom left", "bottom right", "left top", "right top"]);
    for (const note of notes) {
      const edges = note.tears.map((tear) => tear.edge).sort();
      expect(edges.length === 1 || corners.has(edges.join(" ")), `${note.path}: ${edges}`).toBe(true);
      // The piece torn off each torn edge is masked out of the paper.
      for (const tear of note.tears) expect(tear.src, note.path).toMatch(new RegExp(`^/textures/note-tear-\\d-${tear.edge}\\.webp$`));
      expect([...note.masks].sort(), note.path).toEqual(note.tears.map((tear) => tear.src.replace(".webp", "-gap.webp")).sort());
    }
    const oneEdge = notes.filter((note) => note.tears.length === 1).length / notes.length;
    expect(oneEdge, "about half torn along one edge").toBeGreaterThan(0.25);
    expect(oneEdge, "about half torn along two edges").toBeLessThan(0.75);
    const tears = notes.flatMap((note) => note.tears);
    expect(new Set(tears.map((tear) => tear.edge))).toEqual(new Set(["top", "bottom", "left", "right"]));
    expect(new Set(tears.map((tear) => tear.src.match(/note-tear-(\d)/)![1])).size).toBeGreaterThanOrEqual(2);

    const gaps = [...new Set(notes.flatMap((note) => note.masks))];
    const gapLoads = await page.evaluate(
      (urls) => Promise.all(urls.map((url) => Object.assign(new Image(), { src: url }).decode().then(() => true, () => false))),
      gaps,
    );
    expect(gapLoads.filter((loaded) => !loaded)).toEqual([]);
    const loads = await allLoad(page, ".note-tear");
    expect(loads.count).toBeGreaterThan(0);
    expect(loads.failed).toBe(0);
  });

  test("each gallery note has a pencilled doodle of its gallery's topic beside its name, left or right, in a wobbly hand, hidden from assistive technology", async ({
    page,
  }) => {
    await openTable(page);
    const { notes } = await mapTheTile(page);

    expect(new Set(notes.map((note) => note.doodle?.side)), "doodles on both sides").toEqual(new Set(["left", "right"]));
    for (const note of notes) {
      const gallery = portfolio.galleries.find((candidate) => `/${candidate.slug}/` === note.path)!;
      expect(note.doodle?.drawing, note.path).toBe(`doodle-${gallery.doodle}`);
      expect(note.doodle?.hidden, note.path).toBe(true);
      // A little taller than the writing (3.2rem on a desktop), so it reads as a drawing, not a letter.
      expect(note.doodle?.height, note.path).toBeGreaterThan(55);
      expect(note.doodle?.height, note.path).toBeLessThan(85);
      expect(note.doodle?.hand, note.path).toMatch(/^pencil-hand-\d$/);
    }
    expect(new Set(notes.map((note) => note.doodle?.hand)).size, "doodles wobble differently").toBeGreaterThanOrEqual(2);
  });

  test("some gallery notes have their name underlined by hand, in different strokes, along every line, and others not", async ({ page }) => {
    await openTable(page);
    const { notes } = await mapTheTile(page);

    const underlined = notes.filter((note) => note.underline !== "none");
    for (const note of underlined) expect(note.underline, note.path).toMatch(/^url\("data:image\/svg\+xml/);
    expect(underlined.length / notes.length, "most underlined").toBeGreaterThan(0.4);
    expect(underlined.length / notes.length, "some not underlined").toBeLessThan(0.8);
    expect(new Set(underlined.map((note) => note.underline)).size, "different strokes").toBeGreaterThanOrEqual(3);
    for (const note of underlined) expect(note.underlinedPerLine, note.path).toBe(true);
    expect(notes.some((note) => note.nameLines > 1), "a name broken over two lines").toBe(true);
  });

  test("areas lie apart: neighbouring prints of two galleries lie further apart than those of one gallery", async ({ page }) => {
    await openTable(page);
    const { size, prints } = await mapTheTile(page);

    // A print most of whose nearest neighbours come from other galleries has strayed into another area where they mix.
    const settled = prints.filter(
      (print) => nearestOnTile(print, prints, size, 6).filter((other) => other.gallery === print.gallery).length >= 3,
    );
    const sameGallery: number[] = [];
    const twoGalleries: number[] = [];
    for (const print of settled) {
      for (const other of nearestOnTile(print, settled, size, 4)) {
        (other.gallery === print.gallery ? sameGallery : twoGalleries).push(distanceOnTile(print, other, size));
      }
    }
    // Spread evenly over the table, as before areas lay apart, the two came out about 1.1 times apart.
    expect(twoGalleries.length).toBeGreaterThan(50);
    expect(mean(twoGalleries) / mean(sameGallery)).toBeGreaterThan(1.4);
  });

  test("the table fills the whole viewport beneath a translucent header", async ({ page }) => {
    await openTable(page);
    await expectTableFillsViewportUnderHeader(page);
  });

  test("the table is a coloured, not white, surface with a grain made in its colour that loads", async ({ page }) => {
    await openTable(page);
    const surface = await tableTexture(page);
    const colour = rgbOf(surface.colour);

    expect(surface.colour).not.toBe("rgb(255, 255, 255)");
    expect(surface.texture.loaded).toBe(true);
    for (const [channel, value] of surface.texture.average.entries()) {
      expect(Math.abs(value - colour[channel])).toBeLessThanOrEqual(6);
    }
  });

  test("the grain moves with the prints when the table is dragged", async ({ page }) => {
    await openTable(page);
    const before = (await tableTexture(page)).texture;

    await drag(page, { x: 640, y: 400 }, { x: -37, y: -23 });

    const after = (await tableTexture(page)).texture;
    const shift = (from: number, to: number) => (((to - from) % before.size) + before.size) % before.size;
    expect(shift(before.x, after.x)).toBe(before.size - 37);
    expect(shift(before.y, after.y)).toBe(before.size - 23);
  });

  test("a lamp lights the whole table, hidden from assistive technology and letting clicks and drags through", async ({ page }) => {
    await openTable(page);
    const lamp = lampOf(page);

    await expect(lamp).toHaveAttribute("aria-hidden", "true");
    await expect(lamp).toHaveCSS("pointer-events", "none");
    expect(await lamp.boundingBox()).toEqual(await table(page).boundingBox());
  });

  test("the lamp stays where it is in the view while the table and its prints pan beneath it", async ({ page }) => {
    await openTable(page);
    const lamp = lampOf(page);
    const before = { box: await lamp.boundingBox(), light: await lamp.evaluate((lamp) => getComputedStyle(lamp).backgroundImage) };
    const print = (await printsInView(page))[0];

    await drag(page, { x: 640, y: 400 }, { x: -137, y: -83 });

    expect(await printWithSource(page, print.src)).toMatchObject({ x: print.x - 137, y: print.y - 83 });
    expect(await lamp.boundingBox()).toEqual(before.box);
    expect(await lamp.evaluate((lamp) => getComputedStyle(lamp).backgroundImage)).toBe(before.light);
  });

  test("the lamp lies over the prints and gallery notes, under the hint, the gallery index and the dimming behind a lifted print", async ({
    page,
  }) => {
    await openTable(page);
    const hint = (await table(page).getByText("Drag to explore").boundingBox())!;
    expect(await layersAt(page, { x: hint.x + hint.width / 2, y: hint.y + hint.height / 2 }, [".table-lamp", ".table-hint"])).toEqual([
      ".table-hint",
      ".table-lamp",
    ]);

    const note = await noteInView(page);
    expect(await layersAt(page, note.point, [".table-lamp", ".gallery-note"])).toEqual([".table-lamp", ".gallery-note"]);

    const print = await printPoint(page, () => true);
    expect(await layersAt(page, print.point, [".table-lamp", ".print"])).toEqual([".table-lamp", ".print"]);

    await page.mouse.click(print.point.x, print.point.y);
    await liftFinished(page);

    expect(await layersAt(page, { x: 10, y: 100 }, [".table-lamp", ".lift-layer"])).toEqual([".lift-layer", ".table-lamp"]);

    const galleryIndex = page.getByRole("navigation", { name: "Galleries" });
    await galleryIndex.getByRole("link").first().focus();
    const index = (await galleryIndex.boundingBox())!;
    expect(await layersAt(page, { x: index.x + 20, y: index.y + 20 }, [".table-lamp", ".gallery-index"])).toEqual([
      ".gallery-index",
      ".table-lamp",
    ]);
  });

  test("each print but a negative is off-white paper of its own tone, with a faint sheen and a shadow of several layers", async ({
    page,
  }) => {
    await openTable(page);
    const papers = (await printPapers(page)).filter((paper) => !paper.negative);

    for (const paper of papers) {
      expect(Math.min(...paper.tone), paper.src).toBeGreaterThanOrEqual(235);
      expect(paper.sheen, paper.src).toContain("linear-gradient");
      expect(paper.shadowLayers, paper.src).toBeGreaterThanOrEqual(3);
    }
    expect(new Set(papers.map((paper) => paper.tone.join())).size).toBeGreaterThan(papers.length / 2);
  });

  test("a titled photo is an instant print with its title written below the photo, on only one print of a gallery with the same title, up to 2 others being blank instant prints; analog photos and very long titles are never written on", async ({
    page,
  }) => {
    await openTable(page);
    await page.evaluate(() => document.fonts.ready);
    const prints = (await acrossTheTile(page, renderedTitles)).map((print) => ({ ...print, photo: photoOf(print.src) }));
    const written = prints.filter((print) => print.title !== null);

    expect(prints.length).toBeGreaterThan(300);
    expect(written.length).toBeGreaterThan(40);
    for (const { src, title, photo, instant, hidden, clear } of written) {
      expect(title, src).toBe(photo.title);
      expect(instant, src).toBe(true);
      expect(hidden, src).toBe(true);
      expect(clear, src).toBe(true);
    }
    expect(prints.filter((print) => print.photo.format && print.title)).toEqual([]);

    const timesWritten = new Map<string, number>();
    for (const { photo } of written) {
      const key = `${photo.slug}: ${photo.title}`;
      timesWritten.set(key, (timesWritten.get(key) ?? 0) + 1);
    }
    expect(Math.max(...timesWritten.values())).toBe(1);
    // The sweep misses part of the tile, so only a title whose every photo was met must have been seen written.
    const titled = prints.filter(({ photo }) => photo.title && !photo.format);
    const allMet = titled.filter(
      ({ photo }) =>
        photo.title.length <= 20 &&
        titled.filter((print) => print.photo.slug === photo.slug && print.photo.title === photo.title).length ===
          sharingTitle(photo),
    );
    const titlesMet = (prints: typeof allMet) => [...new Set(prints.map(({ photo }) => `${photo.slug}: ${photo.title}`))];
    expect(titlesMet(allMet.filter(({ photo }) => sharingTitle(photo) > 1)).length).toBeGreaterThan(5);
    expect(titlesMet(allMet).filter((key) => !timesWritten.has(key))).toEqual([]);
    for (const { photo } of allMet) {
      const instant = allMet.filter((print) => print.photo.slug === photo.slug && print.photo.title === photo.title && print.instant);
      expect(instant.length, `${photo.slug}: ${photo.title}`).toBe(Math.min(3, sharingTitle(photo)));
    }
    expect(written.filter((print) => print.title!.length > 80)).toEqual([]);
    expect(Math.min(...written.map((print) => print.fontSize))).toBeGreaterThan(13);
  });

  test("a written title is never torn or taped over", async ({ page }) => {
    await openTable(page);
    const parts = await acrossTheTile(page, (page) =>
      table(page)
        .getByRole("img")
        .evaluateAll((images) =>
          images.map((image) => {
            const print = image.closest(".print") as HTMLElement;
            const title = print.querySelector(".print-title") as HTMLElement | null;
            const tear = print.querySelector(".tear") as HTMLElement | null;
            return {
              src: decodeURI(new URL((image as HTMLImageElement).src).pathname),
              written: title !== null,
              worn: print.querySelector(".tear, .tape") !== null,
              taped: print.querySelector(".tape-bottom-left, .tape-bottom-right") !== null,
              torn: title !== null && tear !== null && tear.offsetTop + tear.offsetHeight > title.offsetTop + 1,
            };
          }),
        ),
    );
    const written = parts.filter((print) => print.written);

    expect(written.length).toBeGreaterThan(40);
    expect(written.filter((print) => print.worn).length, "worn or taped elsewhere").toBeGreaterThan(0);
    expect(written.filter((print) => print.taped || print.torn).map((print) => print.src)).toEqual([]);
  });

  test("about 1 untitled print in 6, never an analog photo, is an instant print: narrow at the sides and top, thick at the bottom, on brighter, cooler paper", async ({
    page,
  }) => {
    await openTable(page);
    const prints = await acrossTheTile(page, renderedFrames);
    const instant = prints.filter((print) => isInstant(print.frame));
    const notAnalog = prints.filter((print) => !photoOf(print.src).format);
    const isUntitled = (print: (typeof prints)[number]) => !photoOf(print.src).title;
    const untitled = notAnalog.filter(isUntitled);
    const paperPrints = notAnalog.filter((print) => !isInstant(print.frame));

    expect(prints.length).toBeGreaterThan(300);
    expect(instant.filter((print) => photoOf(print.src).format).map((print) => print.src)).toEqual([]);
    expect(instant.filter(isUntitled).length / untitled.length).toBeGreaterThan(0.11);
    expect(instant.filter(isUntitled).length / untitled.length).toBeLessThan(0.22);
    for (const { src, frame } of instant) {
      for (const side of [frame.top, frame.right, frame.left]) expect(side, src).toBeCloseTo(0.06, 1.7);
      expect(frame.bottom, src).toBeCloseTo(0.22, 1.7);
    }
    for (const { src, frame } of paperPrints) {
      for (const side of Object.values(frame)) expect(side, src).toBeCloseTo(0.04, 1.7);
    }
    const lightness = (colours: typeof prints) => mean(colours.map(({ paper: [r, g, b] }) => r + g + b));
    const isCool = ({ paper: [r, , b] }: (typeof prints)[number]) => b > r;
    expect(lightness(instant)).toBeGreaterThan(lightness(paperPrints));
    expect(instant.filter(isCool).length).toBeGreaterThan(instant.length / 2);
    expect(instant.filter(isCool).length).toBeLessThan(instant.length);
    expect(paperPrints.filter(isCool).map((print) => print.src)).toEqual([]);
  });

  test("about 1 analog photo in 3, and no other photo, is a negative: the photo whole inside its frame's shape, on black; the rest are paper prints", async ({
    page,
  }) => {
    await openTable(page);
    const prints = await acrossTheTile(page, renderedNegatives);
    const analog = prints.filter((print) => photoOf(print.src).format);
    const negatives = analog.filter((print) => print.negative);
    const positives = analog.filter((print) => !print.negative);

    expect(analog.length).toBeGreaterThan(30);
    expect(prints.filter((print) => print.negative && !photoOf(print.src).format).map((print) => print.src)).toEqual([]);
    expect(negatives.length / analog.length).toBeGreaterThan(0.2);
    expect(negatives.length / analog.length).toBeLessThan(0.47);
    expect(negatives.some((print) => photoOf(print.src).format === "120")).toBe(true);
    expect(negatives.some((print) => photoOf(print.src).height > photoOf(print.src).width)).toBe(true);
    for (const { src, areaAspect, fit, behindPhoto } of negatives) {
      expect(areaAspect, src).toBeCloseTo(negativeAspect(photoOf(src)), 1.5);
      expect(fit, src).toBe("contain");
      expect(behindPhoto, src).toEqual({ colour: "rgb(0, 0, 0)", clip: "content-box" });
    }
    for (const { src, padding, outer } of positives) {
      for (const side of Object.values(frameOf({ padding, width: outer.width }))) expect(side, src).toBeCloseTo(0.04, 1.7);
    }
  });

  test("a negative is film alone, true to scale beside 6×4 in prints: as wide as its film, 35 mm or 61.5 mm, around a 24 mm or 56 mm frame, with a rebate along its frame's long sides and a strip across its ends", async ({
    page,
  }) => {
    await openTable(page);
    const negatives = (await acrossTheTile(page, renderedNegatives)).filter((print) => print.negative);
    const { rebate, ends } = NEGATIVE_FILM;
    const filmWidth = { "35mm": 35, "120": 61.5 };
    const frameWidth = { "35mm": 24, "120": 56 };

    expect(negatives.length).toBeGreaterThan(10);
    for (const { src, area, padding: [top, right, bottom, left], outer } of negatives) {
      const photo = photoOf(src);
      const short = Math.min(area.width, area.height);
      const end = ends[photo.format!];
      const [across, along] = area.height > area.width ? [end, rebate[photo.format!]] : [rebate[photo.format!], end];
      for (const side of [top, bottom]) expect(side / short, `${src} top and bottom`).toBeCloseTo(across, 1.5);
      for (const side of [left, right]) expect(side / short, `${src} sides`).toBeCloseTo(along, 1.5);
      // Across the film is across its rebate: up and down a wide or square frame, from side to side of a tall one.
      const width = (area.height > area.width ? outer.width : outer.height) / PIXELS_PER_MM;
      expect(Math.abs(width - filmWidth[photo.format!]), `${src} is ${width} mm wide`).toBeLessThan(2);
      expect(Math.abs(short / PIXELS_PER_MM - frameWidth[photo.format!]), `${src}'s frame is ${short / PIXELS_PER_MM} mm`).toBeLessThan(2);
      // At most about half the smallest print, 220px on its long edge: a 6×6 negative is some 70 mm of film.
      expect(Math.max(outer.width, outer.height), src).toBeLessThan(220 * 0.55);
    }
  });

  test("a negative's film is drawn as on the Analog page, with sprocket holes the table shows through and a DX barcode on 35mm only, and it and its photo are inverted by their stock's process", async ({
    page,
  }) => {
    await openTable(page);
    const films = await acrossTheTile(page, renderedFilm);

    expect(films.length).toBeGreaterThan(10);
    expect(new Set(films.map((film) => processOf(photoOf(film.src).film)))).toEqual(new Set(["colour", "black-and-white"]));
    for (const film of films) {
      const { format } = photoOf(film.src);
      const { area } = film;
      expect(film.hidden, film.src).toBe("true");
      // Black-and-white film has a neutral base and edge print, so they stay grey when inverted.
      const blackAndWhite = processOf(photoOf(film.src).film) === "black-and-white";
      const base = blackAndWhite ? "rgb(20, 20, 20)" : "rgb(23, 19, 15)";
      expect(film.base, film.src).toEqual([base, base]);
      expect(film.edgePrint, film.src).toBe(blackAndWhite ? "rgb(208, 208, 208)" : "rgb(242, 163, 58)");
      // No paper behind the film, and on 35mm the rows of sprocket holes are masked out of it.
      expect(film.paper, film.src).toBe("rgba(0, 0, 0, 0)");
      expect(film.cutOut.match(/repeating-linear-gradient/g)?.length ?? 0, film.src).toBe(format === "35mm" ? 2 : 0);
      expect(film.dx, film.src).toBe(format === "35mm");
      // The film lies drawn the right way round for a wide frame, turned a quarter for a tall one.
      expect(film.turn, film.src).toBe(area.height > area.width ? 90 : 0);
      const short = Math.min(area.width, area.height);
      const rebate = NEGATIVE_FILM.rebate[format!];
      const end = NEGATIVE_FILM.ends[format!];
      expect(film.negative!.width, film.src).toBeCloseTo(Math.max(area.width, area.height), -0.5);
      expect(film.negative!.height, film.src).toBeCloseTo(short, -0.5);
      for (const width of [film.band![0], film.band![2]]) expect(width / short, film.src).toBeCloseTo(rebate, 1.5);
      // The edge print is as large on 120 as on 35mm: 10/180 of a 24 mm frame, 1.33 mm.
      expect(film.edgeSize! / PIXELS_PER_MM, film.src).toBeCloseTo(1.33, 1);
      for (const width of [film.band![1], film.band![3]]) expect(width / short, film.src).toBeCloseTo(end, 1.5);
      const filter = `url("#negative-${processOf(photoOf(film.src).film)}")`;
      expect(film.filters, film.src).toEqual({ photo: filter, film: filter });
    }
  });

  test("a colour negative's filter turns black film base orange and white dark; a black-and-white one's turns it clear grey", async ({
    page,
  }) => {
    await openTable(page);
    const through = await page.evaluate(() => {
      const apply = (id: string, [r, g, b]: number[]) => {
        const filter = document.getElementById(id)!;
        const matrix = filter.querySelector("feColorMatrix")!;
        const values = matrix.getAttribute("values")!.trim().split(/\s+/).map(Number);
        const rgb = [r, g, b].map((channel) => channel / 255);
        const row = (index: number) => values.slice(index * 5, index * 5 + 5);
        const out = [0, 1, 2].map((index) => {
          const [kr, kg, kb, , offset] = row(index);
          return Math.round(Math.min(1, Math.max(0, kr * rgb[0] + kg * rgb[1] + kb * rgb[2] + offset)) * 255);
        });
        return { out, space: filter.getAttribute("color-interpolation-filters") };
      };
      return {
        colour: { base: apply("negative-colour", [23, 19, 15]), white: apply("negative-colour", [255, 255, 255]) },
        blackAndWhite: { base: apply("negative-black-and-white", [20, 20, 20]), white: apply("negative-black-and-white", [255, 255, 255]) },
      };
    });

    for (const { base, white } of Object.values(through)) {
      expect(base.space).toBe("sRGB");
      expect(Math.max(...white.out)).toBeLessThan(90);
    }
    const [r, g, b] = through.colour.base.out;
    expect(r).toBeGreaterThan(180);
    expect(r - g).toBeGreaterThan(40);
    expect(g - b).toBeGreaterThan(30);
    const grey = through.blackAndWhite.base.out;
    expect(Math.min(...grey)).toBeGreaterThan(180);
    expect(Math.max(...grey) - Math.min(...grey)).toBeLessThan(8);
  });

  test("a negative has no tape, pin or tear, and casts the low, tight shadow of the lowest prints however high it lies", async ({
    page,
  }) => {
    await openTable(page);
    const negatives = (await wearAndPinsAcrossTheTile(page)).filter((print) => print.negative);

    expect(negatives.length).toBeGreaterThan(10);
    expect(negatives.filter((print) => print.taped || print.pin || print.tear).map((print) => print.src)).toEqual([]);
    const shadows = (await printDepths(page)).filter((print) => print.negative);
    for (const { src, shadow } of shadows) {
      expect(shadow.offset, src).toBeLessThan(2.5);
      expect(shadow.blur, src).toBeLessThanOrEqual(6);
    }
  });

  test("a negative's edge print shows the stock and frame number of its frame on the Analog page", async ({ page }) => {
    await openTable(page);
    const films = await acrossTheTile(page, renderedFilm);
    await page.goto("/analog/");
    const frames = await page.locator(".film-frame").evaluateAll((frames) =>
      frames.map((frame) => ({
        full: decodeURI(new URL(frame.querySelector("a")!.href).pathname),
        stock: frame.querySelector(".film-edge-stock")?.textContent ?? null,
        number: frame.querySelector(".film-edge-number > span")!.textContent,
      })),
    );
    const onAnalogPage = new Map(frames.map(({ full, ...edgePrint }) => [full, edgePrint]));

    expect(films.length).toBeGreaterThan(10);
    expect(new Set(films.map((film) => film.stock)).size).toBeGreaterThan(3);
    for (const film of films) {
      const { slug, full } = photoOf(film.src);
      expect({ stock: film.stock, number: film.number }, film.src).toEqual(onAnalogPage.get(`/${slug}/images/${full}`));
    }
  });

  test("about 1 print in 10 has a strip of tape, and every tape image loads", async ({ page }) => {
    await openTable(page);
    const taped = new Map<string, boolean>();
    await page.mouse.move(640, 400);
    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 5; column++) {
        for (const print of await renderedTape(page)) taped.set(print.src, print.taped);
        await page.mouse.wheel(1280, 0);
      }
      await page.mouse.wheel(-5 * 1280, 800);
    }

    const share = [...taped.values()].filter(Boolean).length / taped.size;
    expect(taped.size).toBeGreaterThan(300);
    expect(share).toBeGreaterThan(0.06);
    expect(share).toBeLessThan(0.14);
    const tapeLoads = await table(page)
      .locator(".tape")
      .evaluateAll((tapes) => Promise.all(tapes.map((tape) => (tape as HTMLImageElement).decode().then(() => true, () => false))));
    expect(tapeLoads.length).toBeGreaterThan(0);
    expect(tapeLoads.filter((loaded) => !loaded)).toEqual([]);
  });

  test("about 1 print in 6 is pinned, never also taped, and every pin image loads", async ({ page }) => {
    await openTable(page);
    const wear = await wearAndPinsAcrossTheTile(page);

    const pinned = wear.filter((print) => print.pin);
    expect(wear.length).toBeGreaterThan(300);
    expect(pinned.length / wear.length).toBeGreaterThan(0.11);
    expect(pinned.length / wear.length).toBeLessThan(0.22);
    expect(pinned.filter((print) => print.taped)).toEqual([]);
    expect(new Set(pinned.map((print) => print.pin!.src)).size).toBe(4);
    expect(new Set(pinned.map((print) => Math.round(print.pin!.x * 2)))).toEqual(new Set([0, 1, 2]));
    expect(Math.max(...pinned.map((print) => print.pin!.y))).toBeLessThan(0.15);
    const loads = await allLoad(page, ".pin");
    expect(loads.count).toBeGreaterThan(0);
    expect(loads.failed).toBe(0);
  });

  test("about 1 print in 12 is torn, on every edge and in different shapes, never deeper than a tenth of its width, with the table showing through", async ({ page }) => {
    await openTable(page);
    const wear = await wearAndPinsAcrossTheTile(page);

    const torn = wear.filter((print) => print.tear);
    expect(torn.length / wear.length).toBeGreaterThan(0.055);
    expect(torn.length / wear.length).toBeLessThan(0.135);
    expect(new Set(torn.map((print) => print.tornEdge))).toEqual(new Set(["top", "bottom", "left", "right"]));
    expect(Math.max(...torn.map((print) => print.tornDepth!))).toBeLessThan(0.105);
    expect(new Set(torn.map((print) => print.tear!.src)).size).toBeGreaterThanOrEqual(10);
    const gaps = new Set(torn.map((print) => print.tear!.mask.match(/url\("([^"]+)"\)/)?.[1]));
    expect(gaps).not.toContain(undefined);
    const gapLoads = await page.evaluate(
      (urls) => Promise.all(urls.map((url) => Object.assign(new Image(), { src: url }).decode().then(() => true, () => false))),
      [...gaps] as string[],
    );
    expect(gapLoads.filter((loaded) => !loaded)).toEqual([]);
    const loads = await allLoad(page, ".tear");
    expect(loads.count).toBeGreaterThan(0);
    expect(loads.failed).toBe(0);
  });

  test("a tear is as long on every edge of every print, instant and analog paper prints too: 0.4 of its width, but no more than 0.6 of a wide print's left or right edge", async ({ page }) => {
    await openTable(page);
    const wearAndFrames = async (page: Page) => {
      const frames = new Map((await renderedFrames(page)).map((print) => [print.src, print.frame]));
      return (await renderedWearAndPins(page)).map((print) => ({ ...print, frame: frames.get(print.src)! }));
    };
    const torn = (await acrossTheTile(page, wearAndFrames)).filter((print) => print.tear);

    const sideways = (print: WearAndPin) => print.tornEdge === "left" || print.tornEdge === "right";
    expect(torn.filter((print) => isInstant(print.frame) && sideways(print)).length).toBeGreaterThan(0);
    expect(torn.filter((print) => photoOf(print.src).format).length).toBeGreaterThan(0);
    expect(torn.filter((print) => sideways(print) && 0.6 / print.aspect < 0.4).length).toBeGreaterThan(0);
    for (const print of torn) {
      const expected = sideways(print) ? Math.min(0.4, 0.6 / print.aspect) : 0.4;
      expect(print.tornLength, `${print.src} (${print.tornEdge})`).toBeCloseTo(expected, 1.7);
    }
  });

  test("tape is hidden from assistive technology, and clicking or dragging over it still lifts or pans", async ({ page }) => {
    await openTable(page);
    const { point, src } = await searchTable(page, "tape", onTape);
    expect(await table(page).getByRole("img").count()).toBe(await table(page).locator(".print").count());

    await page.mouse.click(point.x, point.y);
    await expect.poll(() => imagePath(liftedPrint(page).getByRole("img"))).toBe(photoOf(src).grid);
    await page.keyboard.press("Escape");
    await expect(liftedPrint(page)).toBeHidden();

    const before = (await printWithSource(page, src))!;
    await drag(page, point, { x: -100, y: 40 });
    await expect(liftedPrint(page)).toBeHidden();
    expect(await printWithSource(page, src)).toMatchObject({ x: before.x - 100, y: before.y + 40 });
  });

  for (const [what, selector] of [["a pin", ".pin"]] as const) {
    test(`clicking or dragging over ${what} still lifts the print or pans`, async ({ page }) => {
      await openTable(page);
      const { point, src } = await searchTable(page, selector, onPart(selector));

      await page.mouse.click(point.x, point.y);
      await expect.poll(() => imagePath(liftedPrint(page).getByRole("img"))).toBe(photoOf(src).grid);
      await page.keyboard.press("Escape");
      await expect(liftedPrint(page)).toBeHidden();

      const before = (await printWithSource(page, src))!;
      await drag(page, point, { x: -100, y: 40 });
      await expect(liftedPrint(page)).toBeHidden();
      expect(await printWithSource(page, src)).toMatchObject({ x: before.x - 100, y: before.y + 40 });
    });
  }

  test("a pin catches no clicks past its print's edge, where the table shows", async ({ page }) => {
    await openTable(page);
    const { point } = await searchTable(page, "pin reaching past its print", pastPinnedEdge);

    await page.mouse.click(point.x, point.y);
    await expect(liftedPrint(page)).toHaveCount(0);
  });

  test("a lifted print keeps its tear, but not its pin or tape", async ({ page }) => {
    await openTable(page);

    for (const selector of [".print:has(.tear):not(:has(.pin, .tape))", ".print:has(.tear):has(.pin, .tape)"]) {
      const { point, src } = await searchTable(page, selector, atCentreOf(selector), { down: 400 });
      const onTable = (await renderedWearAndPins(page)).find((print) => print.src === src)!;
      await page.mouse.click(point.x, point.y);
      await liftFinished(page);

      expect(await liftedWear(page), src).toEqual({ tear: onTable.tear, pinned: false, taped: false });
      await page.keyboard.press("Escape");
      await expect(liftedPrint(page)).toBeHidden();
    }
  });

  test("a lifted paper or instant print keeps the colour of its paper on the table", async ({ page }) => {
    await openTable(page);

    for (const selector of [".print-paper", ".print-instant"]) {
      const { point } = await searchTable(page, selector, atCentreOf(selector), { down: 400 });
      await page.mouse.click(point.x, point.y);
      await liftFinished(page);

      const onTable = await table(page)
        .locator(".print.is-lifted")
        .evaluate((print) => getComputedStyle(print).backgroundColor);
      const lifted = await liftedPrint(page)
        .getByRole("img")
        .evaluate((image) => getComputedStyle(image).backgroundColor);
      expect(lifted, selector).toBe(onTable);
      await page.keyboard.press("Escape");
      await expect(liftedPrint(page)).toBeHidden();
    }
  });

  test("a lifted instant print keeps its frame and fits on screen with its caption, upright too", async ({ page }) => {
    await openTable(page);
    const upright = (page: Page) =>
      atCentreOf(".print-instant")(page).then((spots) => spots.filter(({ src }) => photoOf(src).height > photoOf(src).width));
    const { point, src } = await searchTable(page, "upright instant print", upright);
    const onTable = (await renderedFrames(page)).find((print) => print.src === src)!;

    await page.mouse.click(point.x, point.y);
    await liftFinished(page);

    const lifted = await liftedPrint(page)
      .getByRole("img")
      .evaluate((image) => {
        const style = getComputedStyle(image);
        return {
          padded: {
            padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat),
            width: (image as HTMLElement).offsetWidth,
          },
          box: image.getBoundingClientRect().toJSON() as DOMRect,
          captionBottom: image.closest("figure")!.querySelector("figcaption")!.getBoundingClientRect().bottom,
        };
      });
    const frame = frameOf(lifted.padded);
    for (const side of ["top", "right", "bottom", "left"] as const) expect(frame[side], side).toBeCloseTo(onTable.frame[side], 1.7);
    const viewport = page.viewportSize()!;
    expect(lifted.box.height).toBeGreaterThan(0.6 * viewport.height);
    expect(lifted.box.top).toBeGreaterThanOrEqual(0);
    expect(lifted.captionBottom).toBeLessThanOrEqual(0.95 * viewport.height);
  });

  test("a lifted negative shows its photo positive inside its film, turned as on the table, and fits on screen with its caption", async ({
    page,
  }) => {
    await openTable(page);
    const { point, src } = await searchTable(page, "negative", atCentreOf(".print-negative"), { down: 400 });
    const onTable = (await renderedFilm(page)).find((film) => film.src === src)!;

    await page.mouse.click(point.x, point.y);
    await liftFinished(page);

    const lifted = await liftedPrint(page).evaluate((figure) => {
      const image = figure.querySelector("img:not([aria-hidden])") as HTMLImageElement;
      const film = figure.querySelector(".lifted-wear .print-film") as HTMLElement | null;
      const style = getComputedStyle(image);
      const filmStyle = film && getComputedStyle(film);
      const { a, b } = new DOMMatrix(filmStyle?.transform === "none" ? undefined : filmStyle?.transform);
      const negative = figure.querySelector(".lifted-negative");
      return {
        area: {
          width: image.offsetWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          height: image.offsetHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
        },
        fit: style.objectFit,
        behindPhoto: { colour: style.backgroundColor, clip: style.backgroundClip },
        band: filmStyle && [filmStyle.borderTopWidth, filmStyle.borderRightWidth].map(parseFloat),
        turn: Math.round((Math.atan2(b, a) * 180) / Math.PI),
        stock: film?.querySelector(".film-edge-stock")?.textContent ?? null,
        number: film?.querySelector(".film-edge-number > span")?.textContent ?? null,
        filters: { photo: style.filter, film: filmStyle?.filter ?? null },
        negativeShows: negative !== null && Number(getComputedStyle(negative).opacity) > 0,
        box: image.getBoundingClientRect().toJSON() as DOMRect,
        captionBottom: figure.querySelector("figcaption")!.getBoundingClientRect().bottom,
      };
    });
    expect(lifted.area.width / lifted.area.height).toBeCloseTo(onTable.area.width / onTable.area.height, 1);
    expect(lifted.fit).toBe("contain");
    // Black fills the frame around the photo, its first background layer, over the white paper.
    expect(lifted.behindPhoto.clip.split(", ")[0]).toBe("content-box");
    expect(lifted.turn).toBe(onTable.turn);
    const short = Math.min(lifted.area.width, lifted.area.height);
    const { format } = photoOf(src);
    expect(lifted.band![0] / short).toBeCloseTo(NEGATIVE_FILM.rebate[format!], 1.7);
    expect(lifted.band![1] / short).toBeCloseTo(NEGATIVE_FILM.ends[format!], 1.7);
    expect({ stock: lifted.stock, number: lifted.number }).toEqual({ stock: onTable.stock, number: onTable.number });
    expect(lifted.filters).toEqual({ photo: "none", film: "none" });
    expect(lifted.negativeShows).toBe(false);
    const viewport = page.viewportSize()!;
    expect(lifted.box.height).toBeGreaterThan(0.6 * viewport.height);
    expect(lifted.box.top).toBeGreaterThanOrEqual(0);
    expect(lifted.captionBottom).toBeLessThanOrEqual(0.95 * viewport.height);
  });

  test("a negative fades to its positive as it is lifted, and back to the negative as it is put back", async ({ page }) => {
    await openTable(page);
    const { point } = await searchTable(page, "negative", atCentreOf(".print-negative"), { down: 400 });
    const fade = () =>
      liftedPrint(page).evaluate((figure) => {
        const negative = figure.querySelector(".lifted-negative");
        // The latest fade: the one lifting it stays, filling forwards, while the one putting it back runs.
        const keyframes = negative
          ?.getAnimations()
          .map((animation) => (animation.effect as KeyframeEffect).getKeyframes())
          .findLast((candidate) => candidate.some((keyframe) => "opacity" in keyframe));
        return {
          filters: negative && [...negative.querySelectorAll("img, .print-film")].map((part) => getComputedStyle(part).filter),
          opacity: keyframes && [Number(keyframes[0].opacity), Number(keyframes.at(-1)!.opacity)],
        };
      });

    await page.mouse.click(point.x, point.y);
    const up = await fade();
    expect(up.opacity).toEqual([1, 0]);
    expect(up.filters!.length).toBe(2);
    expect(new Set(up.filters)).toEqual(new Set([up.filters![0]]));
    expect(up.filters![0]).toMatch(/^url\("#negative-/);
    await liftFinished(page);

    await page.keyboard.press("Escape");
    expect((await fade()).opacity).toEqual([0, 1]);
    await expect(liftedPrint(page)).toBeHidden();
  });

  test("a lifted print and its caption lie clear of the header, centred in the view below it", async ({ page }) => {
    await openTable(page);
    await expectLiftedPrintClearOfHeader(page, (point) => page.mouse.click(point.x, point.y));
  });

  test("while a print is lifted the header stays bright white over the dimmed table, and goes back to translucent after", async ({
    page,
  }) => {
    await openTable(page);
    const header = page.locator("header");
    const { point } = await printPoint(page, () => true);

    await page.mouse.click(point.x, point.y);
    await liftFinished(page);
    await expect(header).toHaveCSS("background-color", "rgb(255, 255, 255)");

    await page.keyboard.press("Escape");
    await expect(header).toHaveCSS("background-color", /^rgba\(255, 255, 255, 0\.\d+\)$/);
  });

  test("a lifted print keeps its written title, larger, and its caption shows only the rest, but still tells a screen reader the title", async ({
    page,
  }) => {
    await openTable(page);
    const { point, src } = await searchTable(page, "print with a written title", atCentreOf(".print:has(.print-title)"));
    const onTable = (await renderedTitles(page)).find((print) => print.src === src)!;
    const photo = photoOf(src);

    await page.mouse.click(point.x, point.y);
    await liftFinished(page);

    const title = liftedPrint(page).locator(".print-title");
    expect((await title.locator("> *").allTextContents()).join(" ")).toBe(photo.title);
    expect(await title.evaluate((title) => parseFloat(getComputedStyle(title).fontSize))).toBeGreaterThan(1.5 * onTable.fontSize);
    const [paper, writing] = [await liftedPrint(page).getByRole("img").boundingBox(), await title.boundingBox()];
    // Its box is a little taller than the frame it lies in, as it is tilted.
    expect(writing!.y + writing!.height / 2).toBeLessThan(paper!.y + paper!.height);
    expect(writing!.y + writing!.height).toBeLessThan(paper!.y + paper!.height + 0.03 * paper!.width);
    const caption = liftedPrint(page).locator("figcaption");
    await expect(caption).toHaveText(`${photo.caption} | ${photo.galleryName} →`);
    const shown = await caption.evaluate((caption) =>
      [...caption.children].filter((part) => (part as HTMLElement).offsetWidth > 1).map((part) => part.textContent).join(""),
    );
    const rest = photo.caption.slice(photo.title.length + " | ".length);
    expect(shown).toBe(`${rest && `${rest} | `}${photo.galleryName} →`);
  });

  test("a lifted instant print keeps its tear", async ({ page }) => {
    await openTable(page);
    const selector = ".print-instant:has(.tear)";
    const { point, src } = await searchTable(page, "torn instant print", atCentreOf(selector), { down: 400 });
    const onTable = (await renderedWearAndPins(page)).find((print) => print.src === src)!;

    await page.mouse.click(point.x, point.y);
    await liftFinished(page);

    expect(await liftedWear(page)).toEqual({ tear: onTable.tear, pinned: false, taped: false });
  });

  test("wear and pins are hidden from assistive technology", async ({ page }) => {
    await openTable(page);
    await wearAndPinsAcrossTheTile(page);

    expect(await table(page).locator(".tear, .pin").count()).toBeGreaterThan(0);
    expect(await table(page).getByRole("img").count()).toBe(await table(page).locator(".print").count());
  });

  test("the portfolio menu opens over the table", async ({ page }) => {
    await openTable(page);
    await page.getByRole("button", { name: "Portfolio" }).click();

    await page.locator("header").getByRole("link", { name: "Analog", exact: true }).click();
    await expect(page).toHaveURL("/analog/");
  });

  test("dragging moves the prints with the pointer", async ({ page }) => {
    await openTable(page);
    const print = (await printsInView(page)).find((print) => print.x > 400 && print.y > 300)!;

    await drag(page, { x: 640, y: 400 }, { x: -300, y: -200 });

    const moved = (await printsInView(page)).find((candidate) => candidate.src === print.src);
    expect(moved).toMatchObject({ x: print.x - 300, y: print.y - 200 });
  });

  test("clicking a print lifts it with its grid image and a caption linking to its gallery", async ({ page }) => {
    await openTable(page);
    const { point, photo } = await printPoint(page, (photo) => photo.caption !== "");

    await page.mouse.click(point.x, point.y);

    const lifted = liftedPrint(page);
    await expect(lifted).toBeVisible();
    await expect.poll(() => imagePath(lifted.getByRole("img"))).toBe(photo.grid);
    await expect(lifted.locator("figcaption")).toHaveText(`${photo.caption} | ${photo.galleryName} →`);
    await expect(lifted.getByRole("link")).toHaveAccessibleName(photo.galleryName);
    await expect(lifted.getByRole("link")).toHaveAttribute("href", `/${photo.slug}/`);
  });

  test("a print without title, date and film shows only the link to its gallery", async ({ page }) => {
    // This seed starts with such a print in view.
    await openTable(page, { seed: 15 });
    const { point, photo } = await printPoint(page, (photo) => photo.caption === "");

    await page.mouse.click(point.x, point.y);

    await expect(liftedPrint(page).locator("figcaption")).toHaveText(`${photo.galleryName} →`);
  });

  test("gallery notes are pencilled large and dark", async ({ page }) => {
    await openTable(page);
    await noteInView(page);
    const note = await table(page).evaluate((table) => {
      const note = table.querySelector("a")!;
      return {
        fontSize: parseFloat(getComputedStyle(note).fontSize),
        colour: getComputedStyle(note).color.match(/[\d.]+/g)!.slice(0, 3).map(Number),
      };
    });

    expect(note.fontSize).toBeGreaterThanOrEqual(50);
    expect(Math.max(...note.colour)).toBeLessThan(0x40);
  });

  test("clicking a gallery note opens its gallery, and so does a movement of a few pixels", async ({ page }) => {
    await openTable(page);
    const note = await noteInView(page);

    await page.mouse.click(note.point.x, note.point.y);
    await expect(page).toHaveURL(note.path);

    await page.goBack();
    await expect(table(page).getByRole("img").first()).toBeVisible();
    const again = await noteInView(page);
    await drag(page, again.point, { x: 4, y: 0 });
    await expect(page).toHaveURL(again.path);
  });

  test("a drag that starts on a gallery note pans the table and opens nothing", async ({ page }) => {
    await openTable(page);
    const note = await noteInView(page);
    const print = (await settledPrintsInView(page)).find((print) => print.x > 250 && print.y > 150)!;

    await drag(page, note.point, { x: -200, y: -100 });
    await page.waitForTimeout(300);

    expect(new URL(page.url()).pathname).toBe("/table/");
    const moved = (await printsInView(page)).find((candidate) => candidate.src === print.src);
    expect(moved).toMatchObject({ x: print.x - 200, y: print.y - 100 });
  });

  test("a click on a gallery note without any pointer, as a screen reader sends, opens its gallery", async ({ page }) => {
    await openTable(page);
    const note = await noteInView(page);

    await table(page).evaluate((table, path) => {
      const link = [...table.querySelectorAll("a")].find((candidate) => new URL(candidate.href).pathname === path)!;
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    }, note.path);

    await expect(page).toHaveURL(note.path);
  });

  for (const [how, click] of Object.entries({
    "Ctrl- or Cmd-click": async (page: Page, point: Point) => {
      await page.keyboard.down("ControlOrMeta");
      await page.mouse.click(point.x, point.y);
      await page.keyboard.up("ControlOrMeta");
    },
    "Shift-click": async (page: Page, point: Point) => {
      await page.keyboard.down("Shift");
      await page.mouse.click(point.x, point.y);
      await page.keyboard.up("Shift");
    },
    "a middle click": (page: Page, point: Point) => page.mouse.click(point.x, point.y, { button: "middle" }),
  })) {
    test(`${how} on a gallery note opens its gallery in a new tab or window and leaves the table`, async ({ page, context }) => {
      await openTable(page);
      const note = await noteInView(page);

      const opened = context.waitForEvent("page");
      await click(page, note.point);

      await expect(await opened).toHaveURL(note.path);
      expect(new URL(page.url()).pathname).toBe("/table/");
    });
  }

  test("a gallery note is a link named after its gallery; Tab reaches it in view and Enter opens the gallery", async ({ page }) => {
    await openTable(page);
    const focusedNote = () =>
      page.evaluate(() => {
        const note = document.activeElement?.closest(".light-table a") as HTMLAnchorElement | null;
        if (!note) return null;
        const box = note.getBoundingClientRect();
        return {
          path: new URL(note.href).pathname,
          text: note.textContent,
          inView: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        };
      });
    for (let presses = 0; presses < 400 && !(await focusedNote()); presses++) await page.keyboard.press("Tab");
    const focused = await focusedNote();
    expect(focused).toMatchObject({ inView: true });
    const gallery = portfolio.galleries.find((candidate) => `/${candidate.slug}/` === focused!.path)!;
    await expect(table(page).getByRole("link", { name: gallery.name, exact: true }).first()).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(focused!.path);
  });

  test("with a print lifted, gallery notes dim with the table, and clicking one puts the print back without leaving the page", async ({
    page,
  }) => {
    await openTable(page);
    const note = await noteInView(page);
    // Move the note to the left of the view, clear of a lifted portrait print in the middle.
    await page.mouse.move(640, 400);
    await page.mouse.wheel(note.point.x - 200, note.point.y - 450);
    const noteBox = await table(page).evaluate((table) => {
      const note = document.elementFromPoint(200, 450)!.closest("a")!;
      const box = note.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    });
    const before = await brightness(page, noteBox);
    const historyLength = await page.evaluate(() => history.length);

    const { point } = await printPoint(page, (photo) => photo.height > photo.width);
    await page.mouse.click(point.x, point.y);
    await liftFinished(page);
    const liftedBox = (await liftedPrint(page).getByRole("img").boundingBox())!;
    expect(liftedBox.x).toBeGreaterThan(noteBox.x + noteBox.width);
    await expect.poll(() => brightness(page, noteBox)).toBeLessThan(before * 0.7);

    await page.mouse.click(200, 450);
    await expect(liftedPrint(page)).toBeHidden();
    expect(new URL(page.url()).pathname).toBe("/table/");
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
  });

  test("a movement of a few pixels still lifts, a longer drag does not", async ({ page }) => {
    await openTable(page);
    const { point, photo } = await printPoint(page, () => true);

    await drag(page, point, { x: 4, y: 0 });
    await expect(liftedPrint(page).getByRole("img")).toHaveAttribute("alt", photo.alt || photo.title || `Photo from ${photo.galleryName}`);
    await page.keyboard.press("Escape");
    await expect(liftedPrint(page)).toBeHidden();

    await drag(page, point, { x: 12, y: 0 });
    await page.waitForTimeout(300);
    await expect(liftedPrint(page)).toBeHidden();
  });

  test("clicking another print while one is lifted swaps to it", async ({ page }) => {
    await openTable(page);
    const first = await printPoint(page, (photo) => photo.caption !== "");
    await page.mouse.click(first.point.x, first.point.y);
    await liftFinished(page);
    const second = await printPoint(page, (photo) => photo.thumb !== first.photo.thumb);

    await page.mouse.click(second.point.x, second.point.y);

    await expect(liftedPrint(page)).toHaveCount(1);
    await expect.poll(() => imagePath(liftedPrint(page).getByRole("img"))).toBe(second.photo.grid);
  });

  for (const [way, putBack] of Object.entries({
    "pressing Esc": (page: Page) => page.keyboard.press("Escape"),
    "clicking the table": async (page: Page) => {
      const point = await emptyPoint(page);
      await page.mouse.click(point.x, point.y);
    },
    "starting a drag": (page: Page) => drag(page, { x: 20, y: 400 }, { x: 0, y: 100 }),
    "scrolling the wheel": async (page: Page) => {
      await page.mouse.move(20, 400);
      await page.mouse.wheel(0, 100);
    },
    "pressing an arrow key": (page: Page) => page.keyboard.press("ArrowDown"),
  })) {
    test(`${way} puts the lifted print back`, async ({ page }) => {
      await openTable(page);
      const { point, photo } = await printPoint(page, () => true);
      await page.mouse.click(point.x, point.y);
      await liftFinished(page);

      await putBack(page);

      await expect(liftedPrint(page)).toBeHidden();
      // Back on the table and shown, wherever the wheel or arrow keys panned it, even out of view.
      expect(await printWithSource(page, `/${photo.slug}/images/${photo.thumb}`)).toBeDefined();
      await expect(table(page).locator(".is-lifted")).toHaveCount(0);
    });
  }

  test("wheeling several screens away and back leaves no print both lifted and on the table", async ({ page }) => {
    await openTable(page);
    const { point } = await printPoint(page, () => true);
    await page.mouse.click(point.x, point.y);
    await liftFinished(page);

    await page.mouse.move(20, 400);
    for (let screens = 0; screens < 4; screens++) await page.mouse.wheel(1280, 0);
    for (let screens = 0; screens < 4; screens++) await page.mouse.wheel(-1280, 0);

    await expect(liftedPrint(page)).toBeHidden();
    await expect(table(page).locator(".is-lifted")).toHaveCount(0);
  });

  test("a drag that puts the print back also pans the table", async ({ page }) => {
    await openTable(page);
    const { point } = await printPoint(page, () => true);
    await page.mouse.click(point.x, point.y);
    const print = (await printsInView(page)).find((print) => print.x < 800 && print.y < 400)!;

    await drag(page, { x: 20, y: 400 }, { x: 200, y: 100 });

    const moved = (await printsInView(page)).find((candidate) => candidate.src === print.src);
    expect(moved).toMatchObject({ x: print.x + 200, y: print.y + 100 });
  });

  test("Tab reaches a print in view, Enter lifts it and Esc puts it back", async ({ page }) => {
    await openTable(page);
    const focusedPrint = () =>
      page.evaluate(() => {
        const print = document.activeElement?.closest(".light-table img") as HTMLImageElement | null;
        if (!print) return null;
        const box = print.getBoundingClientRect();
        return {
          src: decodeURI(new URL(print.src).pathname),
          inView: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        };
      });
    for (let presses = 0; presses < 40 && !(await focusedPrint()); presses++) await page.keyboard.press("Tab");
    const focused = await focusedPrint();
    expect(focused).toMatchObject({ inView: true });

    await page.keyboard.press("Enter");
    await expect.poll(() => imagePath(liftedPrint(page).getByRole("img"))).toBe(photoOf(focused!.src).grid);

    await page.keyboard.press("Escape");
    await expect(liftedPrint(page)).toBeHidden();
    expect(await focusedPrint()).toEqual(focused);
  });

  test("the list of galleries, shown while a link in it has keyboard focus, lies below the header", async ({ page }) => {
    await openTable(page);
    const galleryIndex = page.getByRole("navigation", { name: "Galleries" });
    const firstLink = galleryIndex.getByRole("link").first();
    await firstLink.focus();

    const headerBottom = (await page.locator("header").boundingBox())!.height;
    const link = (await firstLink.boundingBox())!;
    expect((await galleryIndex.boundingBox())!.y).toBeGreaterThanOrEqual(headerBottom);
    const linkAtCentre = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("a")?.textContent,
      { x: link.x + link.width / 2, y: link.y + link.height / 2 },
    );
    expect(linkAtCentre).toBe(menuGalleries[0].name);
  });

  test("keyboard focus on a print half under the header pans it into the view below the header", async ({ page }) => {
    await openTable(page);
    const headerBottom = (await page.locator("header").boundingBox())!.height;
    // A print wholly in the viewport, but with its top under the header.
    const focusPrintUnderHeader = () =>
      table(page).evaluate((table, headerBottom) => {
        const photo = [...table.querySelectorAll<HTMLImageElement>(".print-photo")].find((photo) => {
          const box = photo.getBoundingClientRect();
          return box.top > 0 && box.top < headerBottom - 10 && box.left > 0 && box.right < innerWidth && box.bottom < innerHeight;
        });
        photo?.focus();
        return photo !== undefined;
      }, headerBottom);
    await page.keyboard.press("Tab"); // Keyboard focus, which the table pans to, rather than a click's.

    await page.mouse.move(640, 400); // Over the table, so the wheel pans it.
    let found = await focusPrintUnderHeader();
    for (let steps = 0; steps < 60 && !found; steps++) {
      await page.mouse.wheel(0, 20);
      found = await focusPrintUnderHeader();
    }
    expect(found).toBe(true);

    const focused = await page.evaluate(() => document.activeElement!.getBoundingClientRect().toJSON() as DOMRect);
    expect(focused.top).toBeGreaterThanOrEqual(headerBottom);
    expect(focused.bottom).toBeLessThanOrEqual(page.viewportSize()!.height);
  });

  test("a print under the pointer stays as it lies on the table, its shadow and size unchanged", async ({ page }) => {
    await openTable(page);
    await printsSettled(page);
    const { point } = await printPoint(page, () => true);
    const lying = await printPose(page, point);

    await page.mouse.move(point.x, point.y);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const hovered = await printPose(page, point);

    expect(hovered).toEqual(lying);
  });

  test("a print with keyboard focus comes to the top of its chunk, so its pencilled loop shows", async ({ page }) => {
    await openTable(page);
    for (let presses = 0; presses < 40; presses++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(() => document.activeElement?.matches(".light-table img"))) break;
    }

    const stacking = await page.evaluate(() => {
      const focused = document.activeElement!.closest(".print")!;
      const others = [...focused.closest(".chunk")!.querySelectorAll(".print")].filter((print) => print !== focused);
      return { focused: Number(getComputedStyle(focused).zIndex), highestOther: Math.max(...others.map((print) => Number(getComputedStyle(print).zIndex))) };
    });
    expect(stacking.focused).toBeGreaterThan(stacking.highestOther);
  });

  test("a print or gallery note with keyboard focus is circled by a pencilled loop, reaching past its edges, instead of a visible outline", async ({
    page,
  }) => {
    await openTable(page);
    await page.keyboard.press("Tab"); // Keyboard focus, which shows the loop, rather than a click's.
    const loopRound = (selector: string) =>
      table(page).evaluate(async (table, selector) => {
        const focused = [...table.querySelectorAll<HTMLElement>(selector)].find((element) => {
          const box = element.getBoundingClientRect();
          return box.left > 0 && box.top > 80 && box.right < innerWidth && box.bottom < innerHeight;
        })!;
        focused.focus();
        // Links fade from one look to the next (css/base.css).
        await Promise.all(focused.getAnimations().map((animation) => animation.finished));
        const loop = getComputedStyle(focused.closest(".print, .gallery-note")!, "::after");
        return {
          outline: getComputedStyle(focused).outlineColor,
          drawing: loop.backgroundImage,
          reach: -parseFloat(loop.top),
        };
      }, selector);

    for (const selector of [".print-photo", ".gallery-note"]) {
      const loop = await loopRound(selector);
      expect(loop.outline, selector).toBe("rgba(0, 0, 0, 0)");
      expect(loop.drawing, selector).toContain("data:image/svg+xml");
      expect(loop.drawing, selector).toContain("2e2d2b");
      expect(loop.reach, selector).toBeGreaterThan(4);
    }
  });

  test("lifting leaves the URL and history unchanged", async ({ page }) => {
    await openTable(page);
    const historyLength = await page.evaluate(() => history.length);
    const { point } = await printPoint(page, () => true);

    await page.mouse.click(point.x, point.y);
    await expect(liftedPrint(page)).toBeVisible();

    expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe("/table/");
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
  });

  test("lifting is animated", async ({ page }) => {
    await openTable(page);
    const { point } = await printPoint(page, () => true);

    await page.mouse.click(point.x, point.y);

    expect(await liftedPrint(page).evaluate((figure) => figure.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
  });

  test("a lifted print casts the deepest shadow on the page, growing from its shadow on the table", async ({ page }) => {
    await openTable(page);
    const { point } = await printPoint(page, () => true);

    await page.mouse.click(point.x, point.y);
    const shadowAnimation = await liftedPrint(page).evaluate((figure) =>
      figure
        .getAnimations({ subtree: true })
        .map((animation) => (animation.effect as KeyframeEffect).getKeyframes())
        .find((keyframes) => keyframes.some((keyframe) => "boxShadow" in keyframe)),
    );
    await liftFinished(page);

    expect(shadowAnimation).toBeDefined();
    const [onTable, lifted] = [shadowAnimation![0], shadowAnimation!.at(-1)!].map((keyframe) => parseShadow(String(keyframe.boxShadow)));
    // The first keyframe is scaled down to the print's size on the table, and its shadow with it.
    const startScale = Number(String(shadowAnimation![0].transform).match(/scale\(([\d.]+)\)/)![1]);
    expect(lifted.blur).toBeGreaterThan(onTable.blur * startScale);
    const liftedShadow = parseShadow(await liftedPrint(page).getByRole("img").evaluate((image) => getComputedStyle(image).boxShadow));
    const onTheTable = await printDepths(page);
    expect(liftedShadow.blur).toBeGreaterThan(Math.max(...onTheTable.map((print) => print.shadow.blur)));
    expect(liftedShadow.offset).toBeGreaterThan(Math.max(...onTheTable.map((print) => print.shadow.offset)));
  });

  test("a lifting print's shadow starts out looking just like its shadow on the table", async ({ page }) => {
    await openTable(page);
    await printsSettled(page);
    const { point } = await printPoint(page, () => true);

    await page.mouse.click(point.x, point.y);
    const start = await liftedPrint(page).evaluate((figure) => {
      const keyframes = figure
        .getAnimations({ subtree: true })
        .map((animation) => (animation.effect as KeyframeEffect).getKeyframes())
        .find((candidate) => candidate.some((keyframe) => "boxShadow" in keyframe))!;
      return {
        boxShadow: String(keyframes[0].boxShadow),
        scale: Number(String(keyframes[0].transform).match(/scale\(([\d.]+)\)/)![1]),
        source: getComputedStyle(document.querySelector(".light-table .is-lifted")!).boxShadow,
      };
    });

    const onScreen = parseShadow(start.boxShadow);
    const source = parseShadow(start.source);
    expect(start.scale).toBeLessThan(1);
    expect(onScreen.blur * start.scale).toBeCloseTo(source.blur, 0);
    expect(onScreen.offset * start.scale).toBeCloseTo(source.offset, 0);
  });

  test("a print settles onto the table as its photo loads, from a little higher, its shadow tightening, but lies in its place throughout", async ({
    page,
  }) => {
    const { unloaded, justLoaded, settled, shadow } = await settling(page);

    expect(unloaded.loaded).toBe(false);
    expect(shadow.unloaded.blur).toBeGreaterThan(shadow.settled.blur);
    expect(shadow.unloaded.offset).toBeGreaterThan(shadow.settled.offset);
    expect(justLoaded.moving).toBe(true);
    expect(unloaded.scale).toBeCloseTo(1, 3);
    expect(settled.scale).toBeCloseTo(1, 3);
  });

  test.describe("with reduced motion preferred", () => {
    test.use({ reducedMotion: "reduce" });

    test("a print appears in its place as its photo loads, without settling", async ({ page }) => {
      const { justLoaded, shadow } = await settling(page);

      expect(shadow.unloaded).toEqual(shadow.settled);
      expect(justLoaded.moving).toBe(false);
    });

    test("lifting and putting back happen without animation", async ({ page }) => {
      await openTable(page);
      const { point } = await printPoint(page, () => true);

      await page.mouse.click(point.x, point.y);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);

      await page.keyboard.press("Escape");
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      await expect(liftedPrint(page)).toHaveCount(0);
    });
  });

  test("releasing a fast drag keeps the table moving in the same direction until it stops", async ({ page }) => {
    await openTable(page);
    const print = (await printsInView(page)).find((print) => print.x > 700 && print.x < 1000)!;

    await fling(page, { x: 640, y: 400 }, { x: -200, y: 0 });
    await settledPrintsInView(page);

    const moved = await printWithSource(page, print.src);
    expect(moved!.x).toBeLessThan(print.x - 300);
    expect(moved!.y).toBe(print.y);
  });

  test("pressing on the table stops it moving", async ({ page }) => {
    await openTable(page);

    await fling(page, { x: 640, y: 400 }, { x: -200, y: 0 });
    await page.mouse.down();
    const held = await printsInView(page);
    await page.waitForTimeout(300);

    expect(await printsInView(page)).toEqual(held);
    await page.mouse.up();
  });

  test("with reduced motion, the table stops as soon as a fast drag is released", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openTable(page);
    const print = (await printsInView(page)).find((print) => print.x > 400 && print.y > 300)!;

    await fling(page, { x: 640, y: 400 }, { x: -300, y: -200 });

    const moved = (await settledPrintsInView(page)).find((candidate) => candidate.src === print.src);
    expect(moved).toMatchObject({ x: print.x - 300, y: print.y - 200 });
  });

  test("the scroll wheel or trackpad pans the table and does not scroll the page", async ({ page }) => {
    await openTable(page);
    const print = (await printsInView(page)).find((print) => print.x > 400 && print.y > 300)!;

    await page.mouse.move(640, 400);
    await page.mouse.wheel(200, 150);

    await expect
      .poll(async () => (await printsInView(page)).find((candidate) => candidate.src === print.src))
      .toMatchObject({ x: print.x - 200, y: print.y - 150 });
    expect(await page.evaluate(() => [scrollX, scrollY, document.scrollingElement!.scrollTop])).toEqual([0, 0, 0]);
  });

  test("the arrow keys pan the table", async ({ page }) => {
    await openTable(page);
    const print = (await printsInView(page)).find((print) => print.x > 400 && print.y > 300)!;

    await page.keyboard.press("ArrowRight");
    const afterRight = (await settledPrintsInView(page)).find((candidate) => candidate.src === print.src)!;
    expect(afterRight.x).toBeLessThan(print.x);
    expect(afterRight.y).toBe(print.y);

    await page.keyboard.press("ArrowDown");
    const afterDown = (await settledPrintsInView(page)).find((candidate) => candidate.src === print.src)!;
    expect(afterDown.x).toBe(afterRight.x);
    expect(afterDown.y).toBeLessThan(afterRight.y);
  });

  test("the arrow keys leave the table alone while focus is outside it", async ({ page }) => {
    await openTable(page);
    const before = await printsInView(page);

    await page.locator("header").getByRole("link").first().focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");

    expect(await settledPrintsInView(page)).toEqual(before);
  });

  test("a hint to drag shows on load and goes after the first drag", async ({ page }) => {
    await openTable(page);
    const hint = table(page).getByText("Drag to explore");
    await expect(hint).toBeVisible();

    await drag(page, { x: 640, y: 400 }, { x: -100, y: 0 });

    await expect(hint).toBeHidden();
  });

  test("the hint is pencilled in Carrels Hand on a scrap of paper, like the gallery notes", async ({ page }) => {
    await openTable(page);
    const hint = table(page).getByText("Drag to explore");

    await expect(hint).toHaveCSS("font-family", /^"Carrels Hand"/);
    await expect(hint).toHaveCSS("color", "rgb(46, 45, 43)");
    expect(await hint.evaluate((element) => getComputedStyle(element, "::before").backgroundColor)).toBe("rgb(251, 250, 244)");
  });

  test("the hint does not show over a lifted print", async ({ page }) => {
    await openTable(page);
    const { point } = await printPoint(page, () => true);

    await page.mouse.click(point.x, point.y);

    // Well before the hint would go by itself.
    await expect(table(page).getByText("Drag to explore")).toHaveCSS("opacity", "0", { timeout: 1500 });
  });

  test("the hint goes after the first pan with the arrow keys", async ({ page }) => {
    await openTable(page);
    await expect(table(page).getByText("Drag to explore")).toBeVisible();

    await page.keyboard.press("ArrowLeft");

    await expect(table(page).getByText("Drag to explore")).toBeHidden();
  });

  test("the hint goes by itself after about four seconds", async ({ page }) => {
    await page.clock.install();
    await openTable(page);
    const hint = table(page).getByText("Drag to explore");
    await page.clock.runFor(3000);
    await expect(hint).toBeVisible();

    await page.clock.runFor(1500);

    await expect(hint).toBeHidden();
  });

  for (const [direction, step] of Object.entries({
    left: { x: 600, y: 0 },
    down: { x: 0, y: -400 },
    "up and to the right": { x: -500, y: 300 },
  })) {
    test(`panning several tiles ${direction} keeps showing prints with a bounded number in the page`, async ({ page }) => {
      await openTable(page);
      const counts = [];
      for (let distance = 0; distance < 25_000; distance += Math.hypot(step.x, step.y)) {
        await drag(page, { x: 640 - step.x / 2, y: 400 - step.y / 2 }, step);
        expect((await printsInView(page)).length).toBeGreaterThan(4);
        counts.push(await table(page).getByRole("img").count());
      }

      expect(Math.max(...counts)).toBeLessThan(400);
    });
  }
});

test.describe("table page on a 1440 × 900 desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("panned anywhere across the tile, the view often shows a gallery note, clear of the prints", async ({ page }) => {
    await openTable(page);
    const view = page.viewportSize()!;
    await page.mouse.move(view.width / 2, view.height / 2);
    // The tile is about 6200 px wide and high: 12 × 12 steps of 520 px cover it evenly.
    const step = 520;
    let views = 0;
    let withANote = 0;
    for (let row = 0; row < 12; row++) {
      for (let column = 0; column < 12; column++) {
        const shown = await table(page).evaluate((table) => {
          const bounds = table.getBoundingClientRect();
          return [...table.querySelectorAll("a")].some((note) => {
            const box = note.getBoundingClientRect();
            const width = Math.min(box.right, bounds.right) - Math.max(box.left, bounds.left);
            const height = Math.min(box.bottom, bounds.bottom) - Math.max(box.top, bounds.top);
            const halfInView = width > 0 && height > 0 && width * height >= (box.width * box.height) / 2;
            return halfInView && note.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
          });
        });
        views++;
        if (shown) withANote++;
        await page.mouse.wheel(step, 0);
      }
      await page.mouse.wheel(-12 * step, step);
    }

    // One note per gallery, 17 of them, can show in at most about half the views: each view is about 1/35 of the tile.
    expect(withANote / views).toBeGreaterThan(0.4);
  });
});

test.describe("table page on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const seed of [42, 7]) {
    test(`a visit starts amid tier 1 galleries: most prints in view are theirs (seed ${seed})`, async ({
      page,
    }) => {
      await expectStartAmidTier1(page, seed);
    });
  }

  for (const seed of [42, 7, 1234]) {
    test(`a visit starts beside a tier 1 gallery's note, in full view below the header (seed ${seed})`, async ({ page }) => {
      await expectStartBesideTier1Note(page, seed);
    });
  }

  test("the table fills the whole viewport beneath a translucent header", async ({ page }) => {
    await openTable(page);
    await expectTableFillsViewportUnderHeader(page);
  });

  test("the menu opens over the table, on an opaque ground, and its links and portfolio menu work", async ({ page }) => {
    await openTable(page);
    await page.getByRole("button", { name: "Menu" }).tap();
    const menu = page.locator("#main-menu");
    await expect(menu).toBeVisible();
    await expect(menu).toHaveCSS("background-color", "rgb(255, 255, 255)");

    const clients = (await menu.getByRole("link", { name: "Clients", exact: true }).boundingBox())!;
    const atClients = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("a")?.textContent,
      { x: clients.x + clients.width / 2, y: clients.y + clients.height / 2 },
    );
    expect(atClients).toBe("Clients");

    await menu.getByRole("button", { name: "Portfolio" }).tap();
    await menu.getByRole("link", { name: "Analog", exact: true }).tap();
    await expect(page).toHaveURL("/analog/");
  });

  test("one-finger drag pans the table and the page does not scroll", async ({ page }) => {
    await openTable(page);
    const print = (await printsInView(page)).find((print) => print.x > 150 && print.y > 450)!;
    const touch = await page.context().newCDPSession(page);
    const touchAt = (type: string, x: number, y: number) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });

    await touchAt("touchStart", 200, 600);
    for (let step = 1; step <= 5; step++) await touchAt("touchMove", 200 - step * 20, 600 - step * 60);
    await page.waitForTimeout(150);
    await touchAt("touchEnd", 100, 300);

    const moved = (await printsInView(page)).find((candidate) => candidate.src === print.src);
    expect(moved).toMatchObject({ x: print.x - 100, y: print.y - 300 });
    expect(await page.evaluate(() => [scrollX, scrollY, document.scrollingElement!.scrollTop])).toEqual([0, 0, 0]);
  });

  test("a tapped print and its caption lie clear of the header, centred in the view below it", async ({ page }) => {
    await openTable(page);
    await expectLiftedPrintClearOfHeader(page, (point) => page.touchscreen.tap(point.x, point.y));
  });

  test("the same photos have their title written on their print as on a desktop", async ({ page }) => {
    await openTable(page);
    const onPhone = await renderedTitles(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await page.goto("/table/");
    const onDesktop = new Map((await acrossTheTile(page, renderedTitles)).map((print) => [print.src, print.title]));

    const onBoth = onPhone.filter((print) => onDesktop.has(print.src));
    expect(onBoth.filter((print) => print.title).length).toBeGreaterThan(5);
    for (const { src, title } of onBoth) expect(title, src).toBe(onDesktop.get(src));
  });

  test("on a narrow phone, a tapped print with a long caption lies clear of the header with its caption on two lines", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    // Without titles none is written on a print, which would leave it out of the caption: every caption shows whole.
    await page.route("/table/", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(/"title": "(?:[^"\\]|\\.)*"/g, '"title": ""') });
    });
    // This seed starts with an upright print with a long caption in view.
    await openTable(page, { seed: 7 });
    await expectLiftedPrintClearOfHeader(page, (point) => page.touchscreen.tap(point.x, point.y), (photo) => photo.caption.length > 40);
    const caption = liftedPrint(page).locator("figcaption");
    // Two lines at least as tall as its text, as a line is.
    const fontSize = await caption.evaluate((caption) => parseFloat(getComputedStyle(caption).fontSize));
    expect((await caption.boundingBox())!.height).toBeGreaterThanOrEqual(2 * fontSize);
  });

  test("on a narrow phone, the hint lies on one line, in full view", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openTable(page);
    const hint = table(page).getByText("Drag to explore");
    // Its height untilted, in lines of its text.
    const lines = await hint.evaluate((hint) => hint.offsetHeight / parseFloat(getComputedStyle(hint).fontSize));
    expect(lines).toBeLessThan(1.75);

    const box = (await hint.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(8);
    expect(box.x + box.width).toBeLessThanOrEqual(320 - 8);
  });

  test("tapping a print lifts it to about the width of the screen", async ({ page }) => {
    await openTable(page);
    const { point, photo } = await printPoint(page, (photo) => photo.width > photo.height);

    await page.touchscreen.tap(point.x, point.y);

    const image = liftedPrint(page).getByRole("img");
    await expect.poll(() => imagePath(image)).toBe(photo.grid);
    await liftFinished(page);
    const box = (await image.boundingBox())!;
    expect(box.width / 390).toBeGreaterThan(0.85);
    expect(box.width / 390).toBeLessThan(0.95);
    expect(box.x + box.width / 2).toBeCloseTo(195, 0);
  });

  test("visits with the same Math.random show the same prints, stacked, shadowed, taped, pinned and worn alike", async ({ page, context }) => {
    await openTable(page);
    const secondVisit = await context.newPage();
    await openTable(secondVisit);

    expect(await printsInView(secondVisit)).toEqual(await printsInView(page));
    expect(await printDepths(secondVisit)).toEqual(await printDepths(page));
    expect(await renderedWearAndPins(secondVisit)).toEqual(await renderedWearAndPins(page));
  });

  test("prints have a lighter shadow of at most two layers and no sheen", async ({ page }) => {
    await openTable(page);
    const papers = await printPapers(page);

    expect(papers.length).toBeGreaterThan(4);
    for (const paper of papers) {
      expect(paper.shadowLayers, paper.src).toBeGreaterThanOrEqual(1);
      expect(paper.shadowLayers, paper.src).toBeLessThanOrEqual(2);
      expect(paper.sheen, paper.src).toBe("none");
    }
  });

  /** The width of every print in view, the gallery notes' font size and the tape's width, on the phone and on a desktop. */
  async function sizesOnPhoneAndDesktop(page: Page, browser: Browser) {
    const sizes = async (visit: Page) => {
      await openTable(visit);
      await noteInView(visit);
      return table(visit).evaluate((table) => ({
        note: parseFloat(getComputedStyle(table.querySelector("a")!).fontSize),
        tape: (table.querySelector(".tape") as HTMLElement | null)?.offsetWidth ?? 0,
        prints: Object.fromEntries(
          [...table.querySelectorAll("img:not([aria-hidden])")].map((image) => [(image as HTMLImageElement).src, (image as HTMLElement).offsetWidth]),
        ),
      }));
    };
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const onDesktop = await sizes(await desktop.newPage());
    const onPhone = await sizes(page);
    await desktop.close();
    return { onPhone, onDesktop };
  }

  test("prints are about half their desktop size, all by the same factor, hero prints too", async ({ page, browser }) => {
    const { onPhone, onDesktop } = await sizesOnPhoneAndDesktop(page, browser);

    const onBoth = Object.keys(onPhone.prints).filter((src) => src in onDesktop.prints);
    expect(onBoth.length).toBeGreaterThan(5);
    // Widths are whole pixels, and so are the frames within them, so a print may stray from half its size by 2 px.
    for (const src of onBoth) expect(Math.abs(onPhone.prints[src] - onDesktop.prints[src] / 2), src).toBeLessThanOrEqual(2);
  });

  test("gallery notes are scaled down along with the prints", async ({ page, browser }) => {
    const { onPhone, onDesktop } = await sizesOnPhoneAndDesktop(page, browser);

    const shared = Object.keys(onPhone.prints).filter((src) => src in onDesktop.prints);
    expect(shared.length).toBeGreaterThan(0);
    const printScale = onPhone.prints[shared[0]] / onDesktop.prints[shared[0]];
    expect(printScale).toBeCloseTo(0.5, 1);
    expect(onPhone.note / onDesktop.note).toBeCloseTo(printScale, 1);
  });

  test("tape is scaled down along with the prints", async ({ page, browser }) => {
    const { onPhone, onDesktop } = await sizesOnPhoneAndDesktop(page, browser);

    expect(onDesktop.tape).toBe(96);
    expect(onPhone.tape / onDesktop.tape).toBeCloseTo(0.5, 1);
  });

  test("two or three prints of typical width fit across the screen", async ({ page }) => {
    await openTable(page);
    const widths = (await printsInView(page)).map((print) => print.width).sort((a, b) => a - b);
    expect(widths.length).toBeGreaterThan(5);

    const printsAcross = page.viewportSize()!.width / widths[Math.floor(widths.length / 2)];
    expect(printsAcross).toBeGreaterThan(2.5);
    expect(printsAcross).toBeLessThan(3.5);
  });
});

/** An iPhone's safe areas in portrait: the status bar above, the home indicator below (iPhone 16 Pro, in CSS px). */
const iPhoneInsets = { top: 59, bottom: 34 };

/** Makes Chromium report an iPhone's safe-area insets to `env(safe-area-inset-*)`, as Safari does. */
async function emulateIPhoneInsets(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: iPhoneInsets });
}

test.describe("table page on a phone with a status bar and home indicator", () => {
  test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });

  test("the table runs on to the screen's bottom edge, under the home indicator, and the status bar's band is white", async ({
    page,
  }) => {
    await emulateIPhoneInsets(page);
    await openTable(page);
    const view = page.viewportSize()!;

    const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewport).toContain("viewport-fit=cover");
    expect(await table(page).boundingBox()).toEqual({ x: 0, y: 0, width: view.width, height: view.height + iPhoneInsets.bottom });

    const header = page.locator("header");
    await expect(header).toHaveCSS("border-top-width", `${iPhoneInsets.top}px`);
    await expect(header).toHaveCSS("border-top-color", "rgb(255, 255, 255)");
    expect(await page.evaluate((y) => document.elementFromPoint(200, y)?.closest("header") !== null, iPhoneInsets.top / 2)).toBe(true);
    const logo = (await header.getByRole("link", { name: "carrels.photography home" }).boundingBox())!;
    expect(logo.y).toBeGreaterThanOrEqual(iPhoneInsets.top);
    expect((await header.boundingBox())!.height).toBe(iPhoneInsets.top + 60);
  });

  test("a tapped print and its caption lie clear of the header, beneath the status bar, centred in the view below it", async ({
    page,
  }) => {
    await emulateIPhoneInsets(page);
    await openTable(page);
    await expectLiftedPrintClearOfHeader(page, (point) => page.touchscreen.tap(point.x, point.y));
  });

  test("the drag hint lies above the home indicator", async ({ page }) => {
    await emulateIPhoneInsets(page);
    await openTable(page);
    const hint = (await page.getByText("Drag to explore").boundingBox())!;
    expect(hint.y + hint.height).toBeLessThanOrEqual(page.viewportSize()!.height - iPhoneInsets.bottom - 16);
  });

  test("with a print lifted, the dimming runs on under the home indicator with the table", async ({ page }) => {
    await emulateIPhoneInsets(page);
    await openTable(page);
    const { point } = await printPoint(page, () => true);
    await page.touchscreen.tap(point.x, point.y);
    await liftFinished(page);

    const dimming = await page.locator(".lift-layer").evaluate((layer) => {
      const box = layer.getBoundingClientRect();
      const below = getComputedStyle(layer, "::after");
      return { bottom: box.bottom + parseFloat(below.height), colour: below.backgroundColor, layer: getComputedStyle(layer).backgroundColor };
    });
    expect(dimming.bottom).toBe(page.viewportSize()!.height + iPhoneInsets.bottom);
    expect(dimming.colour).toBe(dimming.layer);
    expect(dimming.colour).not.toBe("rgba(0, 0, 0, 0)");
  });
});

type Centres = Map<string, { x: number; y: number }>;

/** The centre on screen of every print rendered, by its image path; a print's tilt turns it about its centre. */
async function printCentres(page: Page): Promise<Centres> {
  const centres = await table(page)
    .getByRole("img")
    .evaluateAll((images) =>
      images.map((image) => {
        const box = image.getBoundingClientRect();
        return [decodeURI(new URL((image as HTMLImageElement).src).pathname), { x: box.x + box.width / 2, y: box.y + box.height / 2 }] as const;
      }),
    );
  return new Map(centres);
}

/** How large the table shows in `after` compared with `before`: how far apart two prints rendered in both lie, in each. */
function zoomBetween(before: Centres, after: Centres) {
  const shared = [...before.keys()].filter((src) => after.has(src));
  const first = shared[0];
  const distance = (centres: Centres, a: string, b: string) =>
    Math.hypot(centres.get(a)!.x - centres.get(b)!.x, centres.get(a)!.y - centres.get(b)!.y);
  const farthest = shared.reduce((best, src) => (distance(before, first, src) > distance(before, first, best) ? src : best));
  return distance(after, first, farthest) / distance(before, first, farthest);
}

/** Waits for the table to show at `expected` times its usual size, from `before` at its usual size, and returns the prints' centres. */
async function expectZoom(page: Page, before: Centres, expected: number) {
  let after: Centres = new Map();
  await expect
    .poll(async () => {
      after = await printCentres(page);
      return zoomBetween(before, after);
    })
    .toBeCloseTo(expected, 2);
  return after;
}

/** Every print rendered both times lies where zooming by `zoom` around `at` takes it. */
function expectZoomedAround(before: Centres, after: Centres, at: { x: number; y: number }, zoom: number) {
  for (const [src, centre] of before) {
    const moved = after.get(src);
    if (!moved) continue;
    expect(Math.abs(moved.x - (at.x + (centre.x - at.x) * zoom))).toBeLessThan(1.5);
    expect(Math.abs(moved.y - (at.y + (centre.y - at.y) * zoom))).toBeLessThan(1.5);
  }
}

async function ctrlWheel(page: Page, at: { x: number; y: number }, deltaY: number, times = 1) {
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down("Control");
  for (let time = 0; time < times; time++) await page.mouse.wheel(0, deltaY);
  await page.keyboard.up("Control");
}

/** The centre of the view below the header, which the keys zoom around. */
async function viewCentre(page: Page) {
  const header = (await page.locator("header").boundingBox())!;
  const view = page.viewportSize()!;
  const top = header.y + header.height;
  return { x: view.width / 2, y: top + (view.height - top) / 2 };
}

const pageZoom = (page: Page) => page.evaluate(() => visualViewport!.scale);

test.describe("zooming the table on a desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("Ctrl and the wheel, as a trackpad pinch sends, zoom the table out and back in around the pointer, not the page", async ({
    page,
  }) => {
    await openTable(page);
    const before = await printCentres(page);
    const at = { x: 500, y: 450 };

    await ctrlWheel(page, at, 100);
    let after = await printCentres(page);
    await expect.poll(async () => zoomBetween(before, (after = await printCentres(page)))).toBeLessThan(0.9);
    const zoom = zoomBetween(before, after);
    expect(zoom).toBeGreaterThan(0.6);
    expectZoomedAround(before, after, at, zoom);
    expect(await pageZoom(page)).toBe(1);

    await ctrlWheel(page, at, -100);
    expectZoomedAround(before, await expectZoom(page, before, 1), at, 1);
  });

  test("Cmd and the wheel zoom around the pointer too, without panning the table", async ({ page }) => {
    await openTable(page);
    const before = await printCentres(page);
    const at = { x: 500, y: 450 };

    await page.mouse.move(at.x, at.y);
    await page.keyboard.down("Meta");
    await page.mouse.wheel(0, 100);
    await page.keyboard.up("Meta");

    let after = await printCentres(page);
    await expect.poll(async () => zoomBetween(before, (after = await printCentres(page)))).toBeLessThan(0.9);
    expectZoomedAround(before, after, at, zoomBetween(before, after));
  });

  test("the table zooms out to 40% of its usual size and no further, and never in past its usual size", async ({ page }) => {
    await openTable(page);
    const before = await printCentres(page);

    await ctrlWheel(page, { x: 640, y: 400 }, -100, 3);
    await page.waitForTimeout(200);
    expect(zoomBetween(before, await printCentres(page))).toBeCloseTo(1, 2);

    await ctrlWheel(page, { x: 640, y: 400 }, 100, 12);
    await expectZoom(page, before, 0.4);
  });

  test("- zooms out and + back in around the middle of the view below the header, and 0 returns to the usual size", async ({ page }) => {
    await openTable(page);
    const before = await printCentres(page);
    const centre = await viewCentre(page);

    await page.keyboard.press("-");
    const after = await printCentres(page);
    const zoom = zoomBetween(before, after);
    expect(zoom).toBeLessThan(0.9);
    expect(zoom).toBeGreaterThan(0.6);
    expectZoomedAround(before, after, centre, zoom);

    await page.keyboard.press("+");
    await expectZoom(page, before, 1);

    await page.keyboard.press("-");
    await page.keyboard.press("-");
    await page.keyboard.press("0");
    expectZoomedAround(before, await expectZoom(page, before, 1), centre, 1);
  });

  test("the zoom keys leave the table alone while focus is outside it, and Ctrl or Cmd with them leaves zooming to the browser", async ({
    page,
  }) => {
    await openTable(page);
    const before = await printsInView(page);

    await page.locator("header").getByRole("link").first().focus();
    await page.keyboard.press("-");
    await page.locator("body").evaluate((body) => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press("Control+-");
    await page.keyboard.press("Meta+-");

    expect(await settledPrintsInView(page)).toEqual(before);
  });

  test("zoomed all the way out, many more prints show, out to every corner of the view", async ({ page }) => {
    await openTable(page);
    const atUsualSize = (await printsInView(page)).length;

    await ctrlWheel(page, { x: 640, y: 400 }, 100, 12);
    await expect.poll(async () => (await printsInView(page)).length).toBeGreaterThan(4 * atUsualSize);

    const centres = [...(await printCentres(page)).values()];
    const view = page.viewportSize()!;
    // Any stretch of the table three prints across holds prints (see the bare-patch test), 276 px at 40%.
    for (const corner of [
      { x: 0, y: 0 },
      { x: view.width - 320, y: 0 },
      { x: 0, y: view.height - 320 },
      { x: view.width - 320, y: view.height - 320 },
    ]) {
      expect(centres.some(({ x, y }) => x > corner.x && x < corner.x + 320 && y > corner.y && y < corner.y + 320)).toBe(true);
    }
  });

  test("zoomed out, dragging and the wheel still move the prints just as far as the pointer or wheel", async ({ page }) => {
    await openTable(page);
    await ctrlWheel(page, { x: 640, y: 400 }, 100, 12);
    await page.waitForTimeout(200);
    const before = await printCentres(page);

    await drag(page, { x: 640, y: 400 }, { x: -137, y: -83 });
    const dragged = await printCentres(page);
    for (const [src, centre] of before) {
      if (!dragged.has(src)) continue;
      expect(Math.abs(dragged.get(src)!.x - (centre.x - 137))).toBeLessThan(1.5);
      expect(Math.abs(dragged.get(src)!.y - (centre.y - 83))).toBeLessThan(1.5);
    }

    await page.mouse.wheel(200, 150);
    await expect
      .poll(async () => {
        const wheeled = await printCentres(page);
        const [src, centre] = [...dragged].find(([src]) => wheeled.has(src))!;
        return [Math.round(wheeled.get(src)!.x - centre.x), Math.round(wheeled.get(src)!.y - centre.y)];
      })
      .toEqual([-200, -150]);
  });

  test("zoomed out, the grain shrinks with the prints while the lamp stays as it is", async ({ page }) => {
    await openTable(page);
    const lamp = lampOf(page);
    const lampBefore = { box: await lamp.boundingBox(), light: await lamp.evaluate((lamp) => getComputedStyle(lamp).backgroundImage) };
    const grainBefore = (await tableTexture(page)).texture.size;

    await ctrlWheel(page, { x: 640, y: 400 }, 100, 12);
    await expect.poll(async () => (await tableTexture(page)).texture.size).toBeCloseTo(grainBefore * 0.4, 1);

    expect(await lamp.boundingBox()).toEqual(lampBefore.box);
    expect(await lamp.evaluate((lamp) => getComputedStyle(lamp).backgroundImage)).toBe(lampBefore.light);
  });

  test("zoomed out, a print lifts to the same size as at the usual size, its shadow starting out just like its shadow on the table", async ({
    page,
  }) => {
    await openTable(page);
    const before = await printCentres(page);
    const { point, photo } = await printPoint(page, () => true);
    const src = `/${photo.slug}/images/${photo.thumb}`;
    await page.mouse.click(point.x, point.y);
    await liftFinished(page);
    const usualSize = await liftedPrint(page).getByRole("img").boundingBox();
    await page.keyboard.press("Escape");
    await expect(liftedPrint(page)).toBeHidden();

    await page.keyboard.press("-");
    await page.keyboard.press("-");
    const zoom = zoomBetween(before, await printCentres(page));
    expect(zoom).toBeLessThan(0.8);
    const onTable = (await printCentres(page)).get(src)!;
    await printsSettled(page);
    await page.mouse.click(onTable.x, onTable.y);
    const start = await liftedPrint(page).evaluate((figure) => {
      const keyframes = figure
        .getAnimations({ subtree: true })
        .map((animation) => (animation.effect as KeyframeEffect).getKeyframes())
        .find((candidate) => candidate.some((keyframe) => "boxShadow" in keyframe))!;
      const source = document.querySelector(".light-table .is-lifted") as HTMLElement;
      return {
        boxShadow: String(keyframes[0].boxShadow),
        scale: Number(String(keyframes[0].transform).match(/scale\(([\d.]+)\)/)![1]),
        source: getComputedStyle(source).boxShadow,
        sourceWidth: source.offsetWidth,
        liftedWidth: (figure.querySelector(".lifted-photo") as HTMLElement).offsetWidth,
      };
    });
    await liftFinished(page);

    expect(await liftedPrint(page).getByRole("img").boundingBox()).toEqual(usualSize);
    expect(start.scale * start.liftedWidth).toBeCloseTo(start.sourceWidth * zoom, 0);
    const onScreen = parseShadow(start.boxShadow);
    const source = parseShadow(start.source);
    expect(onScreen.blur * start.scale).toBeCloseTo(source.blur * zoom, 0);
    expect(onScreen.offset * start.scale).toBeCloseTo(source.offset * zoom, 0);
  });

  test("zooming puts back a lifted print", async ({ page }) => {
    await openTable(page);
    const { point } = await printPoint(page, () => true);
    await page.mouse.click(point.x, point.y);
    await liftFinished(page);

    await ctrlWheel(page, { x: 640, y: 400 }, 100);

    await expect(liftedPrint(page)).toBeHidden();
    await expect(table(page).locator(".is-lifted")).toHaveCount(0);
  });

  test("zoomed out, the table stays zoomed out when the window is resized, and a new visit starts at the usual size", async ({ page }) => {
    await openTable(page);
    const before = await printCentres(page);
    const startView = await printsInView(page);

    await page.keyboard.press("-");
    const zoomed = zoomBetween(before, await printCentres(page));
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.waitForTimeout(200);
    expect(zoomBetween(before, await printCentres(page))).toBeCloseTo(zoomed, 2);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.goto("/table/");
    await expect(table(page).getByRole("img").first()).toBeVisible();
    expect(await printsInView(page)).toEqual(startView);
  });
});

test.describe("zooming the table on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  /** Touches two fingers down at `from`, moves them in steps to `to` and lifts them, as a pinch. */
  async function pinch(page: Page, from: [Point, Point], to: [Point, Point]) {
    const touch = await page.context().newCDPSession(page);
    const at = (progress: number) =>
      from.map((start, finger) => ({
        x: start.x + (to[finger].x - start.x) * progress,
        y: start.y + (to[finger].y - start.y) * progress,
      }));
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
    for (let step = 1; step <= 8; step++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(step / 8) });
    await page.waitForTimeout(150);
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  test("pinching two fingers together zooms the table out around them, not the page, and apart zooms back in", async ({ page }) => {
    await openTable(page);
    const before = await printCentres(page);

    await pinch(page, [{ x: 135, y: 450 }, { x: 255, y: 450 }], [{ x: 165, y: 450 }, { x: 225, y: 450 }]);
    const after = await expectZoom(page, before, 0.5);
    expectZoomedAround(before, after, { x: 195, y: 450 }, 0.5);
    expect(await pageZoom(page)).toBe(1);

    await pinch(page, [{ x: 165, y: 450 }, { x: 225, y: 450 }], [{ x: 135, y: 450 }, { x: 255, y: 450 }]);
    await expectZoom(page, before, 1);
  });

  test("a pinch zooms out to 40% of the table's usual size on a phone and no further", async ({ page }) => {
    await openTable(page);
    const before = await printCentres(page);

    await pinch(page, [{ x: 95, y: 450 }, { x: 295, y: 450 }], [{ x: 185, y: 450 }, { x: 205, y: 450 }]);

    await expectZoom(page, before, 0.4);
  });

  test("moving two fingers together pans the table with them", async ({ page }) => {
    await openTable(page);
    const before = await printCentres(page);

    await pinch(page, [{ x: 135, y: 500 }, { x: 255, y: 500 }], [{ x: 85, y: 400 }, { x: 205, y: 400 }]);

    const after = await printCentres(page);
    for (const [src, centre] of before) {
      if (!after.has(src)) continue;
      expect(Math.abs(after.get(src)!.x - (centre.x - 50))).toBeLessThan(1.5);
      expect(Math.abs(after.get(src)!.y - (centre.y - 100))).toBeLessThan(1.5);
    }
  });
});
