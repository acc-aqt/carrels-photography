import { test, expect, type Page } from "@playwright/test";
import portfolio from "../_data/portfolio.json";
import { expectSharedFooter, expectSharedHeader, photoLists } from "./site";

const menuGalleries = portfolio.galleries.filter((gallery) => gallery.menu);

const thumbnails = new Set(
  Object.entries(photoLists).flatMap(([slug, photos]) => photos.map((photo) => `/${slug}/images/${photo.thumb}`)),
);

type Print = { src: string; alt: string; x: number; y: number; width: number; height: number };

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

async function openTable(page: Page, { seed = 42 } = {}) {
  await stubRandom(page, seed);
  await page.goto("/");
  await expect(table(page).getByRole("img").first()).toBeVisible();
}

function table(page: Page) {
  return page.getByRole("region", { name: "Prints" });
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

function galleryOf(print: Print) {
  return print.src.split("/")[1];
}

test.describe("home page as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("a visible list links to every menu gallery and no table is shown", async ({ page }) => {
    await page.goto("/");
    const galleryList = page.getByRole("navigation", { name: "Galleries" });

    await expect(galleryList).toBeVisible();
    const links = await galleryList.getByRole("link").evaluateAll((links) =>
      links.map((link) => ({ name: link.textContent, path: new URL((link as HTMLAnchorElement).href).pathname })),
    );
    expect(links).toEqual(menuGalleries.map((gallery) => ({ name: gallery.name, path: `/${gallery.slug}/` })));
    await expect(page.getByRole("region", { name: "Prints" })).toBeHidden();
  });

  test("has the shared header and footer", async ({ page }) => {
    await page.goto("/");
    await expectSharedHeader(page);
    await expectSharedFooter(page);
  });

  test("has its own title and description", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle("carrels.photography");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /photography by Alexander Carrels/);
  });
});

test.describe("home page on a desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("shows thumbnails from many galleries with alt text on load", async ({ page }) => {
    await openTable(page);
    const prints = await printsInView(page);

    expect(prints.length).toBeGreaterThan(8);
    expect(prints.filter((print) => !thumbnails.has(print.src))).toEqual([]);
    expect(prints.filter((print) => print.alt.trim() === "")).toEqual([]);
    expect(new Set(prints.map(galleryOf)).size).toBeGreaterThanOrEqual(5);
  });

  test("visits with the same Math.random show the same prints in the same places", async ({ page, context }) => {
    await openTable(page);
    const secondVisit = await context.newPage();
    await openTable(secondVisit);

    expect(await printsInView(secondVisit)).toEqual(await printsInView(page));
  });

  test("each visit starts at a point on the table chosen by Math.random", async ({ page, context }) => {
    await openTable(page, { seed: 42 });
    const otherSeed = await context.newPage();
    await openTable(otherSeed, { seed: 7 });

    expect((await printsInView(otherSeed)).map((print) => print.src)).not.toEqual(
      (await printsInView(page)).map((print) => print.src),
    );
  });

  test("the table fills the space between header and footer", async ({ page }) => {
    await openTable(page);
    const header = await page.locator("header").boundingBox();
    const footer = await page.locator("footer").boundingBox();
    const tableBox = await table(page).boundingBox();

    expect(tableBox).toEqual({ x: 0, y: header!.height, width: 1280, height: footer!.y - header!.height });
    expect(footer!.y + footer!.height).toBe(800);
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

test.describe("home page on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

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

  test("prints are smaller than on a desktop", async ({ page }) => {
    await openTable(page);
    const longEdges = (await printsInView(page)).map((print) => Math.max(print.width, print.height));

    // The smallest desktop print is 220 px plus its border; tilt widens the boxes measured here a little.
    expect(Math.max(...longEdges)).toBeLessThan(237);
  });
});
