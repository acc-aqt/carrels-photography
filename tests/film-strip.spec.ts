import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { displayOrder, galleryLayout, photoLists } from "./site";

/** Analog's film stocks, one roll each, in the order each first appears in the photo list. */
const analogRolls = [...new Set(photoLists.analog.map((photo) => photo.film!))];

const blackAndWhiteStocks = ["Ilford FP4+", "Ilford HP5+"];

test("Analog uses the film-strip layout and every other gallery keeps the grid", () => {
  for (const slug of Object.keys(photoLists)) {
    expect(galleryLayout(slug), slug).toBe(slug === "analog" ? "film-strip" : "gallery");
  }
});

test.describe("/analog/ as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("shows one roll per film stock in order of first appearance", async ({ page }) => {
    await page.goto("/analog/");
    const rolls = page.getByRole("group");
    await expect(rolls).toHaveCount(analogRolls.length);
    for (const [index, film] of analogRolls.entries()) {
      await expect(rolls.nth(index)).toHaveAccessibleName(new RegExp(`^${film.replace("+", "\\+")}`));
    }
  });

  test("each roll holds its stock's photos in list order", async ({ page }) => {
    await page.goto("/analog/");
    for (const film of analogRolls) {
      const roll = page.getByRole("group", { name: film });
      const hrefs = await roll
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => decodeURI(new URL((link as HTMLAnchorElement).href).pathname)));
      const expected = photoLists.analog
        .filter((photo) => photo.film === film)
        .map((photo) => `/analog/images/${photo.full}`);
      expect(hrefs, film).toEqual(expected);
    }
  });

  test("edge print shows each roll's stock and frame numbers restarting at 1, hidden from assistive technology", async ({
    page,
  }) => {
    await page.goto("/analog/");
    for (const film of ["Kodak Portra 160", "Kodak Portra 400"]) {
      const roll = page.getByRole("group", { name: film });
      const frameCount = photoLists.analog.filter((photo) => photo.film === film).length;
      await expect(roll).toContainText(film.toUpperCase());
      await expect(roll).toContainText("▸ 1A");
      await expect(roll).toContainText(`▸ ${frameCount}A`);
      await expect(roll).not.toContainText(`▸ ${frameCount + 1}A`);

      const accessibleTree = await roll.ariaSnapshot();
      expect(accessibleTree).not.toContain(film.toUpperCase());
      expect(accessibleTree).not.toContain("▸");
    }
  });

  test("the stock name runs along the edge of every frame, as it is printed all along a real roll", async ({ page }) => {
    await page.goto("/analog/");
    const frames = page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }).locator(".film-frame");
    expect(await frames.count()).toBeGreaterThan(3);
    for (const frame of await frames.all()) {
      await expect(frame.locator(".film-edge-stock")).toHaveText("KODAK PORTRA 160");
    }
  });

  test("35mm frames carry a DX barcode between the frame number and its half-frame mark", async ({ page }) => {
    await page.goto("/analog/");
    const numberEdge = page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }).locator(".film-edge-number").first();
    await expect(numberEdge.locator(":scope > *")).toHaveText(["1", "", "▸ 1A"]);
    await expect(numberEdge.locator(".film-dx")).toBeVisible();
  });

  test("120 frames carry only their frame number, with no DX barcode or half-frame mark", async ({ page }) => {
    await page.goto("/analog/");
    const numberEdges = page.getByRole("group", { name: "Ilford HP5+, 120 film" }).locator(".film-edge-number");
    expect(await numberEdges.count()).toBeGreaterThan(1);
    for (const [index, numberEdge] of (await numberEdges.all()).entries()) {
      await expect(numberEdge).toHaveText(String(index + 1));
      await expect(numberEdge.locator(".film-dx")).toBeHidden();
    }
  });

  test("marks FP4+ and HP5+ rolls black and white and every other roll colour", async ({ page }) => {
    await page.goto("/analog/");
    const rolls = page.getByRole("group");
    await expect(rolls).toHaveCount(analogRolls.length);
    for (const [index, film] of analogRolls.entries()) {
      const process = blackAndWhiteStocks.includes(film) ? "black-and-white" : "colour";
      await expect(rolls.nth(index), film).toHaveAttribute("data-process", process);
    }
  });

  test("shows no negative zone, only positives", async ({ page }) => {
    await page.goto("/analog/");
    await expect(page.getByRole("group")).toHaveCount(analogRolls.length);
    await expect(page.locator(".negative-layer")).toHaveCount(0);
  });

  for (const path of ["/analog/", "/film-strip-fixture/"]) {
    test(`every roll on ${path} ends in a blank tail with no edge print`, async ({ page }) => {
      await page.goto(path);
      const rolls = page.getByRole("group");
      expect(await rolls.count()).toBeGreaterThan(0);
      for (const roll of await rolls.all()) {
        const tail = roll.locator(".film-strip > :last-child");
        await expect(tail).toHaveClass(/\bfilm-tail\b/);
        await expect(tail).toHaveText("");
      }
    });
  }
});

test.describe("/analog/ on a desktop", () => {
  test.describe("seen up close", () => {
    test.use({ deviceScaleFactor: 4 });

    test("the half-frame arrow points along the strip to the next frame, to the right", async ({ page }) => {
      await page.goto("/analog/", { waitUntil: "load" });
      const roll = page.getByRole("group", { name: "Kodak Portra 160, 35mm film" });
      expect(await halfFrameArrowDirection(page, roll)).toBe("right");
    });
  });

  test("the DX clock track runs beside the photo and the data track along the film edge", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const { clock, data } = await dxTrackDistances(page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }));
    expect(clock).toBeLessThan(data);
  });

  test("each handwritten note sits under or over the strip by its own frame, in plain view, outside the film and its negative zone", async ({
    page,
  }) => {
    await page.goto("/film-strip-fixture/", { waitUntil: "load" });
    const notes = await notePlacements(page);
    expect(notes.map((note) => note.text)).toEqual(["portra notes", "first untitled", "square one"]);
    expect(notes.map((note) => note.side)).toEqual(["below", "above", "above"]);
    for (const note of notes) {
      expect(note.overlapsFrameAlongStrip, note.text).toBe(true);
      expect(note.inPlainView, note.text).toBe(true);
      expect(note.touchesNegativeZone, note.text).toBe(false);
    }
  });

  test("rolls scroll sideways on their own", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const [first, second] = [page.getByRole("group").nth(0), page.getByRole("group").nth(1)];
    const firstBox = (await first.boundingBox())!;
    const secondBox = (await second.boundingBox())!;
    expect(secondBox.y).toBeGreaterThanOrEqual(firstBox.y + firstBox.height);

    await page.mouse.move(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2);
    await page.mouse.wheel(600, 0);

    await expect.poll(() => first.evaluate((roll) => roll.scrollLeft)).toBeGreaterThan(0);
    expect(await second.evaluate((roll) => roll.scrollLeft)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );
  });

  test("frames lie lengthwise along the strip and portrait photos are all turned the same way", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: "Kodak Portra 160" });
    const photos = photoLists.analog.filter((photo) => photo.film === "Kodak Portra 160");
    const frames = await roll.getByRole("link").evaluateAll((links) =>
      links.map((link) => {
        const box = link.getBoundingClientRect();
        const img = link.querySelector("img")!;
        const imgBox = img.getBoundingClientRect();
        const turn = new DOMMatrix(getComputedStyle(img).transform);
        return { width: box.width, height: box.height, imgWide: imgBox.width >= imgBox.height, turn: [turn.a, turn.b] };
      }),
    );

    for (const frame of frames) {
      expect(frame.width / frame.height).toBeCloseTo(1.5, 1);
      expect(frame.height).toBeGreaterThan(160);
      expect(frame.height).toBeLessThan(200);
      expect(frame.imgWide).toBe(true);
    }
    const portraitTurns = frames.filter((_, index) => photos[index].height > photos[index].width).map((f) => f.turn);
    expect(portraitTurns.length).toBeGreaterThan(0);
    for (const [a, b] of portraitTurns) {
      expect(a).toBeCloseTo(0);
      expect(b).toBeCloseTo(-1);
    }
  });

  test("frames further along a roll load once scrolled into view", async ({ page }) => {
    const requestedImages: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "image") requestedImages.push(decodeURI(new URL(request.url()).pathname));
    });
    const rollPhotos = photoLists.analog.filter((photo) => photo.film === "Kodak Portra 160");
    const lastFrame = `/analog/images/${rollPhotos.at(-1)!.grid}`;

    await page.goto("/analog/", { waitUntil: "networkidle" });
    expect(requestedImages).toContain(`/analog/images/${rollPhotos[0].grid}`);
    expect(requestedImages).not.toContain(lastFrame);

    await page.getByRole("group", { name: "Kodak Portra 160" }).evaluate((roll) => {
      roll.scrollLeft = roll.scrollWidth;
    });
    await expect.poll(() => requestedImages).toContain(lastFrame);
  });

  for (const path of ["/analog/", "/film-strip-fixture/"]) {
    test(`scrolled to the end, each roll on ${path} pulls its last frame fully left of the 40% line`, async ({
      page,
    }) => {
      await page.goto(path, { waitUntil: "load" });
      const rolls = await page.getByRole("group").all();
      expect(rolls.length).toBeGreaterThan(0);
      for (const roll of rolls) {
        const { lastFrameRight, zoneLine } = await roll.evaluate((rollElement) => {
          rollElement.scrollLeft = rollElement.scrollWidth;
          const rollBox = rollElement.getBoundingClientRect();
          const frames = rollElement.querySelectorAll(".film-frame");
          return {
            lastFrameRight: frames[frames.length - 1].getBoundingClientRect().right,
            zoneLine: rollBox.left + rollElement.clientWidth * 0.7,
          };
        });
        expect(lastFrameRight).toBeLessThanOrEqual(zoneLine);
      }
    });
  }

  for (const { path, width } of [
    { path: "/film-strip-fixture/", width: 1280 },
    { path: "/analog/", width: 2560 },
  ]) {
    test(`on ${path} at ${width}px wide, film runs under the whole negative zone of every roll, however few frames it holds`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(path, { waitUntil: "load" });
      const rolls = await page.getByRole("group").all();
      expect(rolls.length).toBeGreaterThan(0);
      for (const roll of rolls) {
        const { stripRight, rollRight } = await roll.evaluate((rollElement) => ({
          stripRight: rollElement.querySelector(".film-strip")!.getBoundingClientRect().right,
          rollRight: rollElement.getBoundingClientRect().left + rollElement.clientWidth,
        }));
        expect(stripRight, await roll.getAttribute("aria-label")).toBeGreaterThanOrEqual(rollRight);
      }
    });
  }

  test("each roll's negative zone covers the right 30% of the strip in view and stays put as the roll scrolls", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const rolls = await page.getByRole("group").all();
    expect(rolls).toHaveLength(analogRolls.length);
    for (const roll of rolls) {
      const zoneAt = (scrollLeft: number) =>
        roll.evaluate((rollElement, scrollLeft) => {
          rollElement.scrollLeft = scrollLeft;
          const view = rollElement.getBoundingClientRect();
          const strip = rollElement.querySelector(".film-strip")!.getBoundingClientRect();
          const layers = [...rollElement.querySelectorAll(".negative-layer")]
            .filter((layer) => layer.checkVisibility())
            .map((layer) => {
            const box = layer.getBoundingClientRect();
            return {
              hidden: layer.getAttribute("aria-hidden"),
              pointerEvents: getComputedStyle(layer).pointerEvents,
              left: (box.left - view.left) / rollElement.clientWidth,
              right: (box.right - view.left) / rollElement.clientWidth,
              top: box.top - strip.top,
              bottom: box.bottom - strip.bottom,
            };
          });
          return { layers, scrolled: rollElement.scrollLeft };
        }, scrollLeft);

      const atStart = await zoneAt(0);
      const scrolled = await zoneAt(400);
      expect(scrolled.scrolled).toBeGreaterThan(200);
      expect(atStart.layers.length).toBeGreaterThanOrEqual(2);
      for (const layer of atStart.layers) {
        expect(layer.hidden).toBe("true");
        expect(layer.pointerEvents).toBe("none");
        expect(layer.left).toBeCloseTo(0.7, 2);
        expect(layer.right).toBeCloseTo(1, 2);
        expect(layer.top).toBeCloseTo(0, 0);
        expect(layer.bottom).toBeCloseTo(0, 0);
      }
      expect(scrolled.layers).toEqual(atStart.layers);
    }
  });

  test("only colour rolls have the orange layer; FP4+ and HP5+ show plain inverted grey film", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const rolls = page.getByRole("group");
    await expect(rolls).toHaveCount(analogRolls.length);
    for (const [index, film] of analogRolls.entries()) {
      const roll = rolls.nth(index);
      await expect(roll.locator(".negative-invert"), film).toBeVisible();
      await expect(roll.locator(".negative-lift"), film).toBeVisible();
      const orange = roll.locator(".negative-orange");
      if (blackAndWhiteStocks.includes(film)) await expect(orange, film).toBeHidden();
      else await expect(orange, film).toBeVisible();
    }
  });

  test("sprocket holes stay white inside the negative zone and line up with the holes outside it", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: "Kodak Portra 160, 35mm film" });
    await roll.scrollIntoViewIfNeeded();
    const spots = await roll.evaluate((rollElement) => {
      const view = rollElement.getBoundingClientRect();
      const strip = rollElement.querySelector(".film-strip")!.getBoundingClientRect();
      const holeCentre = (k: number) => strip.left + 36 * k + 30;
      const zoneStart = view.left + rollElement.clientWidth * 0.7 + 40;
      const inZone = Math.ceil((zoneStart - strip.left - 30) / 36);
      return {
        top: strip.top + 24,
        bottom: strip.bottom - 24,
        holeInZone: holeCentre(inZone),
        holeOutside: holeCentre(2),
        betweenHolesOutside: holeCentre(2) - 18,
      };
    });

    for (const y of [spots.top, spots.bottom]) {
      expect(await pixelAt(page, spots.holeInZone, y)).toEqual(white);
      expect(await pixelAt(page, spots.holeOutside, y)).toEqual(white);
      expect(await pixelAt(page, spots.betweenHolesOutside, y)).toEqual(filmBase);
    }
  });

  test("a frame opens its photo upright in the lightbox, and next follows the sheet order", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const firstRoll = photoLists.analog.filter((photo) => photo.film === analogRolls[0]);
    const secondRoll = photoLists.analog.filter((photo) => photo.film === analogRolls[1]);
    const portraitIndex = firstRoll.findIndex((photo) => photo.height > photo.width);
    const rollLinks = page.getByRole("group", { name: analogRolls[0] }).getByRole("link");
    const lightboxImage = page.locator(".vbox-overlay img");
    const shownPhoto = async () => decodeURI(new URL((await lightboxImage.getAttribute("src"))!, page.url()).pathname);

    await rollLinks.nth(portraitIndex).click();
    await expect(lightboxImage).toBeVisible();
    expect(await shownPhoto()).toBe(`/analog/images/${firstRoll[portraitIndex].full}`);
    const box = (await lightboxImage.boundingBox())!;
    expect(box.height).toBeGreaterThan(box.width);
    await page.locator(".vbox-close").click();

    await rollLinks.last().click();
    await expect(lightboxImage).toBeVisible();
    await page.locator(".vbox-next").click();
    await expect.poll(shownPhoto).toBe(`/analog/images/${secondRoll[0].full}`);
  });
});

const frameAlts = (roll: Locator) => roll.locator("img").evaluateAll((imgs) => imgs.map((img) => img.getAttribute("alt")));

test.describe("rolls with missing film or format (test fixture, JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("the fixture page is never published", () => {
    const frontMatter = readFileSync(join(__dirname, "..", "film-strip-fixture", "index.html"), "utf8");
    expect(frontMatter).toMatch(/^published:\s*false$/m);
  });

  test("photos without film share one numbered roll with no stock name, placed where the first of them appears", async ({
    page,
  }) => {
    await page.goto("/film-strip-fixture/");
    const rolls = page.getByRole("group");
    await expect(rolls).toHaveCount(3);
    await expect(rolls.nth(0)).toHaveAccessibleName("Kodak Portra 400, 35mm film");
    await expect(rolls.nth(1)).toHaveAccessibleName("35mm film");
    await expect(rolls.nth(2)).toHaveAccessibleName("Ilford HP5+, 120 film");

    const filmless = rolls.nth(1);
    expect(await frameAlts(filmless)).toEqual(["First frame without film", "Second frame without film"]);
    await expect(filmless).toContainText("▸ 1A");
    await expect(filmless).toContainText("▸ 2A");
    await expect(filmless.locator(".film-edge-stock")).toHaveCount(0);
  });

  test("a roll without a stock is marked colour", async ({ page }) => {
    await page.goto("/film-strip-fixture/");
    const rolls = page.getByRole("group");
    await expect(rolls).toHaveCount(3);
    await expect(rolls.nth(0)).toHaveAttribute("data-process", "colour");
    await expect(rolls.nth(1)).toHaveAttribute("data-process", "colour");
    await expect(rolls.nth(2)).toHaveAttribute("data-process", "black-and-white");
  });

  test("a photo without format lands on the 35mm roll of its film", async ({ page }) => {
    await page.goto("/film-strip-fixture/");
    expect(await frameAlts(page.getByRole("group", { name: "Kodak Portra 400, 35mm film" }))).toEqual([
      "Portra frame with format",
      "Portra frame without format",
    ]);
  });

  test("a handwritten note describes its own frame to assistive technology, with <3 drawn as a heart", async ({
    page,
  }) => {
    await page.goto("/film-strip-fixture/");
    await expect(frameLink(page, "Portra frame with format")).toHaveAccessibleDescription(
      "portra notes love",
    );
    await expect(frameLink(page, "First frame without film")).toHaveAccessibleDescription(
      "first untitled",
    );
    await expect(frameLink(page, "Landscape on 120")).toHaveAccessibleDescription("square one");
    await expect(frameLink(page, "Portra frame without format")).toHaveAccessibleDescription("");
    await expect(page.locator(".film-sheet")).not.toContainText("<3");
  });
});

type NotePlacement = {
  text: string;
  side: "above" | "below" | "left" | "right" | "on the film";
  overlapsFrameAlongStrip: boolean;
  inPlainView: boolean;
  touchesNegativeZone: boolean;
};

/** Where each handwritten note that shows lies against its own frame's strip, after scrolling it into view. */
async function notePlacements(page: Page): Promise<NotePlacement[]> {
  const notes = await page.locator(".film-note").filter({ visible: true }).all();
  const placements: NotePlacement[] = [];
  for (const note of notes) {
    await note.evaluate((element) => element.scrollIntoView({ block: "center", inline: "center" }));
    placements.push(
      await note.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const frame = element.closest(".film-frame")!.getBoundingClientRect();
        const roll = element.closest(".film-roll")!;
        const strip = roll.querySelector(".film-strip")!.getBoundingClientRect();
        const side =
          box.bottom <= strip.top
            ? "above"
            : box.top >= strip.bottom
              ? "below"
              : box.right <= strip.left
                ? "left"
                : box.left >= strip.right
                  ? "right"
                  : "on the film";
        const alongStripIsVertical = side === "left" || side === "right";
        const overlapsFrameAlongStrip = alongStripIsVertical
          ? box.top < frame.bottom && box.bottom > frame.top
          : box.left < frame.right && box.right > frame.left;
        const view = roll.getBoundingClientRect();
        const insideScreen =
          box.left >= 0 && box.right <= window.innerWidth && box.top >= 0 && box.bottom <= window.innerHeight;
        const insideRollView =
          alongStripIsVertical || (box.top >= view.top && box.bottom <= view.bottom);
        const centre = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
        const touchesNegativeZone = [...roll.querySelectorAll(".negative-layer")].some((layer) => {
          const zone = layer.getBoundingClientRect();
          return zone.width > 0 && box.left < zone.right && box.right > zone.left && box.top < zone.bottom && box.bottom > zone.top;
        });
        return {
          text: element.textContent!.trim(),
          side,
          overlapsFrameAlongStrip,
          inPlainView: insideScreen && insideRollView && element.contains(centre),
          touchesNegativeZone,
        };
      }),
    );
  }
  return placements;
}

function frameLink(page: Page, alt: string): Locator {
  return page.locator(".film-frame-link", { has: page.getByAltText(alt, { exact: true }) });
}

const white = [255, 255, 255];
const filmBase = [0x17, 0x13, 0x0f];
const blackAndWhiteFilmBase = [0x14, 0x14, 0x14];
const thin120RebateSpots = { depth: 18, along: 100 };
/** How much larger a 120 frame, 56 mm across, is than a 35mm one, 24 mm across its short side. */
const MEDIUM_FORMAT_SCALE = 56 / 24;

/** The colour on screen at a point in the viewport. */
async function pixelAt(page: Page, x: number, y: number) {
  const png = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, png.toString("base64"));
}

/**
 * The colours where three sprocket holes of a 35mm strip would sit along its top or left edge, clear of the negative zone:
 * `depth` into the film from that edge and from `along` down the strip. A thin 120 rebate is sampled between
 * its edge print and the photo.
 */
async function sprocketRow(page: Page, roll: Locator, { depth = 24, along = 30 } = {}) {
  const spots = await roll.evaluate(
    (rollElement, { depth, along }) => {
      rollElement.scrollIntoView({ block: "center" });
      const strip = rollElement.querySelector(".film-strip")!;
      const box = strip.getBoundingClientRect();
      if (getComputedStyle(strip).flexDirection !== "column")
        return [0, 1, 2].map((k) => ({ x: box.left + 36 * k + along, y: box.top + depth }));
      const first = Math.ceil((innerHeight * 0.3 - box.top - along) / 36);
      return [0, 1, 2].map((k) => ({ x: box.left + depth, y: box.top + 36 * (first + k) + along }));
    },
    { depth, along },
  );
  const colours = [];
  for (const { x, y } of spots) colours.push(await pixelAt(page, x, y));
  return colours;
}

/** The font size of a roll's edge print, in pixels. */
async function edgePrintSize(roll: Locator) {
  return roll
    .locator(".film-edge-stock")
    .first()
    .evaluate((edge) => parseFloat(getComputedStyle(edge).fontSize));
}

async function rollShape(roll: Locator) {
  return roll.evaluate((rollElement) => {
    const strip = rollElement.querySelector(".film-strip")!;
    const stripBox = strip.getBoundingClientRect();
    const frames = [...rollElement.querySelectorAll(".film-frame-link")].map((link) => link.getBoundingClientRect());
    const vertical = getComputedStyle(strip).flexDirection === "column";
    return {
      rebate: frames[0].top - stripBox.top,
      sideRebate: frames[0].left - stripBox.left,
      gap: vertical ? frames[1].top - frames[0].bottom : frames[1].left - frames[0].right,
      vertical,
      frames: frames.map((box) => ({ width: box.width, height: box.height })),
    };
  });
}

/** Which way the "▸" of a roll's first half-frame mark points on screen, read from where its ink lies: a triangle's ink sits towards its base. */
async function halfFrameArrowDirection(page: Page, roll: Locator) {
  const mark = roll.locator(".film-edge-number").first().getByText(/^▸/);
  const box = await mark.evaluate((element) => {
    const range = document.createRange();
    range.setStart(element.firstChild!, 0);
    range.setEnd(element.firstChild!, 1);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x, y, width, height };
  });
  const png = await page.screenshot({ clip: box, scale: "device" });
  const offset = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const ink: [number, number][] = [];
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        if (pixels[(y * image.width + x) * 4] > 128) ink.push([x, y]);
      }
    }
    const span = (values: number[]) => [Math.min(...values), Math.max(...values)];
    const [left, right] = span(ink.map(([x]) => x));
    const [top, bottom] = span(ink.map(([, y]) => y));
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    return {
      x: (mean(ink.map(([x]) => x)) - (left + right) / 2) / (right - left + 1),
      y: (mean(ink.map(([, y]) => y)) - (top + bottom) / 2) / (bottom - top + 1),
    };
  }, png.toString("base64"));
  if (Math.abs(offset.x) > Math.abs(offset.y)) return offset.x < 0 ? "right" : "left";
  return offset.y < 0 ? "down" : "up";
}

/** How far the DX clock and data tracks of a roll's first frame sit from the middle of its photo. */
async function dxTrackDistances(roll: Locator) {
  const frame = roll.locator(".film-frame").first();
  const centre = await frame.locator(".film-frame-link").evaluate((link) => {
    const box = link.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  const distance = (track: Locator) =>
    track.evaluate((element, { x, y }) => {
      const box = element.getBoundingClientRect();
      return Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y);
    }, centre);
  return { clock: await distance(frame.locator(".film-dx-clock")), data: await distance(frame.locator(".film-dx-data")) };
}

/** How a frame shows its photo: the cell's shape and colour and whether the whole photo fits inside it, upright. */
async function frameFit(link: Locator) {
  return link.evaluate((linkElement) => {
    const img = linkElement.querySelector("img")!;
    const cell = linkElement.getBoundingClientRect();
    const photo = img.getBoundingClientRect();
    const style = getComputedStyle(img);
    return {
      cellRatio: cell.width / cell.height,
      cellColour: getComputedStyle(linkElement).backgroundColor,
      objectFit: style.objectFit,
      upright: style.transform === "none",
      insideCell:
        photo.left >= cell.left - 0.5 &&
        photo.right <= cell.right + 0.5 &&
        photo.top >= cell.top - 0.5 &&
        photo.bottom <= cell.bottom + 0.5,
    };
  });
}

test.describe("120 film and crops that aren't 3:2 on a desktop", () => {
  test("the HP5+ photos form their own 120 roll with square frames true to scale beside 35mm ones, a true-scale rebate, a wider gap between frames and no sprocket holes", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const mediumFormat = page.getByRole("group", { name: "Ilford HP5+, 120 film" });
    const hrefs = await mediumFormat
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => decodeURI(new URL((link as HTMLAnchorElement).href).pathname)));
    expect(hrefs).toEqual(
      photoLists.analog.filter((photo) => photo.format === "120").map((photo) => `/analog/images/${photo.full}`),
    );
    await expect(page.getByRole("group", { name: /120 film$/ })).toHaveCount(1);
    await expect(mediumFormat).toContainText("ILFORD HP5+");

    const roll120 = await rollShape(mediumFormat);
    const roll35 = await rollShape(page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }));
    expect(await sprocketRow(page, mediumFormat, thin120RebateSpots)).toEqual([blackAndWhiteFilmBase, blackAndWhiteFilmBase, blackAndWhiteFilmBase]);
    expect(await sprocketRow(page, page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }))).toEqual([
      white,
      white,
      white,
    ]);
    // Real 120 film: a 56 mm frame with about 2.75 mm of rebate either side, and the Bronica's 7 mm between frames.
    const short = roll120.frames[0].height;
    expect(roll120.rebate / short).toBeCloseTo(9 / 180, 2);
    expect(roll120.gap / short).toBeCloseTo(22 / 180, 2);
    expect(roll120.rebate).toBeLessThan(roll35.rebate);
    for (const frame of roll120.frames) {
      expect(frame.width / frame.height).toBeCloseTo(1, 2);
      expect(frame.height / roll35.frames[0].height).toBeCloseTo(MEDIUM_FORMAT_SCALE, 2);
    }
    // 35mm film is 35 mm wide, 120 film 61.5 mm.
    const stripHeight = ({ frames, rebate }: typeof roll35) => frames[0].height + 2 * rebate;
    expect(stripHeight(roll35)).toBeCloseTo(260, 0);
    expect(stripHeight(roll120) / stripHeight(roll35)).toBeCloseTo(61.5 / 35, 1);
    // The edge print fits the thin rebate: the stock above the frame, its number below it.
    const frame = mediumFormat.locator(".film-frame").first();
    const frameBox = (await frame.boundingBox())!;
    const stockBox = (await frame.getByText("ILFORD HP5+").boundingBox())!;
    const numberBox = (await frame.locator(".film-edge-number").boundingBox())!;
    expect(stockBox.y + stockBox.height).toBeLessThanOrEqual(frameBox.y);
    expect(numberBox.y).toBeGreaterThanOrEqual(frameBox.y + frameBox.height);
  });

  test("the edge print is as large on 120 film as on 35mm", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    expect(await edgePrintSize(page.getByRole("group", { name: "Ilford HP5+, 120 film" }))).toBeCloseTo(10, 1);
    expect(await edgePrintSize(page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }))).toBeCloseTo(10, 1);
  });

  test("crops on 35mm that aren't 3:2, square and wider ones among them, sit whole inside a 3:2 cell on black", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const crops = photoLists.analog.filter(
      (photo) =>
        photo.format === "35mm" && Math.abs(Math.max(photo.width, photo.height) / Math.min(photo.width, photo.height) - 1.5) > 0.05,
    );
    const ratios = crops.map((photo) => Math.max(photo.width, photo.height) / Math.min(photo.width, photo.height));
    expect(ratios.some((ratio) => ratio < 1.05)).toBe(true);
    expect(ratios.some((ratio) => ratio > 1.55)).toBe(true);
    for (const photo of crops) {
      const link = page.locator(`a[href$="/${photo.full}"]`);
      const fit = await frameFit(link);
      expect(fit.cellRatio, photo.full).toBeCloseTo(1.5, 2);
      expect(fit.cellColour, photo.full).toBe("rgb(0, 0, 0)");
      expect(fit.objectFit, photo.full).toBe("contain");
      expect(fit.insideCell, photo.full).toBe(true);
    }
  });

  test("portrait and landscape photos on a 120 roll sit whole and upright inside the square cell on black", async ({
    page,
  }) => {
    await page.goto("/film-strip-fixture/", { waitUntil: "load" });
    const frames = page.getByRole("group", { name: "Ilford HP5+, 120 film" }).getByRole("link");
    await expect(frames).toHaveCount(2);
    for (const link of await frames.all()) {
      const fit = await frameFit(link);
      expect(fit.cellRatio).toBeCloseTo(1, 2);
      expect(fit.cellColour).toBe("rgb(0, 0, 0)");
      expect(fit.objectFit).toBe("contain");
      expect(fit.upright).toBe(true);
      expect(fit.insideCell).toBe(true);
    }
  });
});

test.describe("/analog/ on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.describe("seen up close", () => {
    test.use({ deviceScaleFactor: 4 });

    test("the half-frame arrow points along the strip to the next frame, down the page", async ({ page }) => {
      await page.goto("/analog/", { waitUntil: "load" });
      const roll = page.getByRole("group", { name: "Kodak Portra 160, 35mm film" });
      expect(await halfFrameArrowDirection(page, roll)).toBe("down");
    });
  });

  test("the DX clock track runs beside the photo and the data track along the film edge", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const { clock, data } = await dxTrackDistances(page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }));
    expect(clock).toBeLessThan(data);
  });

  test("rolls run vertically, 35mm ones about three fifths of the screen wide to leave room for notes beside them and 120 ones nearly the whole screen, stacked down the page", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const rolls = await page.getByRole("group").evaluateAll((groups) =>
      groups.map((roll) => {
        const box = roll.getBoundingClientRect();
        const frames = [...roll.querySelectorAll(".film-frame")].map((frame) => frame.getBoundingClientRect());
        return { top: box.top, bottom: box.bottom, width: box.width, format: (roll as HTMLElement).dataset.format, frames };
      }),
    );

    // How much of the screen's width a roll takes: a 35mm one about three fifths, a 120 one, true to scale beside it, nearly all.
    const phoneRollWidth = { "35mm": [0.55, 0.65], "120": [0.9, 1] };
    expect(rolls).toHaveLength(analogRolls.length);
    for (const [index, roll] of rolls.entries()) {
      const [least, most] = phoneRollWidth[roll.format as keyof typeof phoneRollWidth];
      expect(roll.width).toBeGreaterThan(390 * least);
      expect(roll.width).toBeLessThan(390 * most);
      expect(roll.frames[1].top).toBeGreaterThan(roll.frames[0].bottom);
      expect(roll.frames[1].left).toBeCloseTo(roll.frames[0].left);
      if (index > 0) expect(roll.top).toBeGreaterThanOrEqual(rolls[index - 1].bottom);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  for (const path of ["/film-strip-fixture/", "/analog/"]) {
    test(`on ${path}, each handwritten note sits left or right of a 35mm strip by its own frame, in plain view on the screen`, async ({
      page,
    }) => {
      await page.goto(path, { waitUntil: "load" });
      const notes = await notePlacements(page);
      if (path === "/film-strip-fixture/") expect(notes.map((note) => note.side)).toEqual(["left", "right"]);
      else expect(notes.length).toBeGreaterThan(0);
      for (const note of notes) {
        expect(["left", "right"], note.text).toContain(note.side);
        expect(note.overlapsFrameAlongStrip, note.text).toBe(true);
        expect(note.inPlainView, note.text).toBe(true);
        expect(note.touchesNegativeZone, note.text).toBe(false);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    });
  }

  test("notes on 120 film, which leaves no room beside it, don't show but still describe their frame", async ({ page }) => {
    await page.goto("/film-strip-fixture/", { waitUntil: "load" });
    await expect(page.getByRole("group", { name: "Ilford HP5+, 120 film" }).locator(".film-note")).toBeHidden();
    await expect(frameLink(page, "Landscape on 120")).toHaveAccessibleDescription("square one");
  });

  test("while a roll fills the lower part of the screen, its negative zone covers the lower 22.5% of the screen across the roll", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const rolls = await page.getByRole("group").all();
    expect(rolls).toHaveLength(analogRolls.length);
    for (const roll of rolls) {
      const zone = await roll.evaluate((rollElement) => {
        window.scrollTo(0, window.scrollY + rollElement.getBoundingClientRect().top);
        const view = rollElement.getBoundingClientRect();
        const shown = [...rollElement.querySelectorAll(".negative-layer")].filter(
          (layer) => getComputedStyle(layer).display !== "none",
        );
        return shown.map((layer) => {
          const box = layer.getBoundingClientRect();
          return {
            hidden: layer.getAttribute("aria-hidden"),
            pointerEvents: getComputedStyle(layer).pointerEvents,
            top: box.top / innerHeight,
            bottom: box.bottom / innerHeight,
            left: box.left - view.left,
            right: box.right - view.right,
          };
        });
      });
      expect(zone.length).toBeGreaterThanOrEqual(2);
      for (const layer of zone) {
        expect(layer.hidden).toBe("true");
        expect(layer.pointerEvents).toBe("none");
        expect(layer.top).toBeCloseTo(0.775, 2);
        expect(layer.bottom).toBeGreaterThanOrEqual(1);
        expect(layer.left).toBeCloseTo(0, 0);
        expect(layer.right).toBeCloseTo(0, 0);
      }
    }
  });

  test("sprocket holes stay white inside the negative zone and line up with the holes above it", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: "Kodak Portra 160, 35mm film" });
    const spots = await roll.evaluate((rollElement) => {
      window.scrollTo(0, window.scrollY + rollElement.getBoundingClientRect().top);
      const strip = rollElement.querySelector(".film-strip")!.getBoundingClientRect();
      const holeCentre = (k: number) => strip.top + 36 * k + 30;
      const zoneStart = innerHeight * 0.775 + 40;
      const inZone = Math.ceil((zoneStart - strip.top - 30) / 36);
      const clearOfHeader = Math.ceil((innerHeight * 0.3 - strip.top - 30) / 36);
      return {
        left: strip.left + 24,
        right: strip.right - 24,
        holeInZone: holeCentre(inZone),
        holeOutside: holeCentre(clearOfHeader),
        betweenHolesOutside: holeCentre(clearOfHeader) - 18,
      };
    });

    for (const x of [spots.left, spots.right]) {
      expect(await pixelAt(page, x, spots.holeInZone)).toEqual(white);
      expect(await pixelAt(page, x, spots.holeOutside)).toEqual(white);
      expect(await pixelAt(page, x, spots.betweenHolesOutside)).toEqual(filmBase);
    }
  });

  test("scrolled anywhere down the page, the negative zone stays inside its own roll", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const strayLayers = await page.evaluate(() => {
      const stray: string[] = [];
      const step = innerHeight / 8;
      for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
        window.scrollTo(0, y);
        for (const roll of document.querySelectorAll(".film-roll")) {
          const view = roll.getBoundingClientRect();
          for (const layer of roll.querySelectorAll(".negative-layer")) {
            if (getComputedStyle(layer).display === "none") continue;
            const box = layer.getBoundingClientRect();
            const inside =
              box.top >= view.top - 0.5 &&
              box.bottom <= view.bottom + 0.5 &&
              box.left >= view.left - 0.5 &&
              box.right <= view.right + 0.5;
            if (!inside || box.height === 0) stray.push(`${roll.getAttribute("aria-label")} at ${Math.round(y)}`);
          }
        }
      }
      return stray;
    });
    expect(strayLayers).toEqual([]);
  });

  test("tapping a frame inside the negative zone opens its positive photo upright, and next follows the sheet order", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const firstRoll = photoLists.analog.filter((photo) => photo.film === analogRolls[0]);
    const roll = page.getByRole("group", { name: analogRolls[0] });
    await roll.evaluate((rollElement) => window.scrollTo(0, window.scrollY + rollElement.getBoundingClientRect().top));
    const box = (await roll.boundingBox())!;
    const inZone = { x: box.x + box.width / 2, y: page.viewportSize()!.height * 0.8 };
    const frameIndex = await roll.evaluate(
      (rollElement, { x, y }) =>
        [...rollElement.querySelectorAll(".film-frame-link")].indexOf(document.elementFromPoint(x, y)!.closest("a")!),
      inZone,
    );
    expect(frameIndex).toBeGreaterThanOrEqual(0);
    const lightboxImage = page.locator(".vbox-overlay img");
    const shownPhoto = async () => decodeURI(new URL((await lightboxImage.getAttribute("src"))!, page.url()).pathname);

    await page.mouse.click(inZone.x, inZone.y);
    await expect(lightboxImage).toBeVisible();
    expect(await shownPhoto()).toBe(`/analog/images/${firstRoll[frameIndex].full}`);
    expect(await lightboxImage.evaluate((img) => getComputedStyle(img).transform)).toBe("none");
    await page.locator(".vbox-next").click();
    await expect.poll(shownPhoto).toBe(`/analog/images/${firstRoll[frameIndex + 1].full}`);
  });

  test("landscape photos lie turned a quarter clockwise, so the roll reads like the desktop strip turned, and portrait photos stand upright", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: "Kodak Portra 160" });
    const photos = photoLists.analog.filter((photo) => photo.film === "Kodak Portra 160");
    const frames = await roll.getByRole("link").evaluateAll((links) =>
      links.map((link) => {
        const box = link.getBoundingClientRect();
        const img = link.querySelector("img")!;
        const imgBox = img.getBoundingClientRect();
        const turn = new DOMMatrix(getComputedStyle(img).transform);
        return {
          frameTall: box.height > box.width,
          fills: Math.abs(imgBox.width - box.width) < 1 && Math.abs(imgBox.height - box.height) < 1,
          turn: [turn.a, turn.b],
        };
      }),
    );

    for (const [index, frame] of frames.entries()) {
      const landscape = photos[index].width > photos[index].height;
      expect(frame.frameTall, `frame ${index + 1}`).toBe(true);
      expect(frame.fills, `frame ${index + 1}`).toBe(true);
      expect(frame.turn[0], `frame ${index + 1}`).toBeCloseTo(landscape ? 0 : 1);
      expect(frame.turn[1], `frame ${index + 1}`).toBeCloseTo(landscape ? 1 : 0);
    }
  });

  test("edge print runs down the long sides of the strip, frame numbers on the left and the stock on the right, as the desktop strip turned clockwise", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const frame = page.getByRole("group", { name: "Kodak Portra 160" }).locator(".film-frame").first();
    const frameBox = (await frame.boundingBox())!;
    const stockBox = (await frame.getByText("KODAK PORTRA 160").boundingBox())!;
    const numberBox = (await frame.locator(".film-edge-number").boundingBox())!;

    for (const box of [stockBox, numberBox]) {
      expect(box.height).toBeGreaterThan(box.width);
      expect(box.y).toBeGreaterThanOrEqual(frameBox.y);
      expect(box.y + box.height).toBeLessThanOrEqual(frameBox.y + frameBox.height);
    }
    expect(numberBox.x + numberBox.width).toBeLessThanOrEqual(frameBox.x);
    expect(stockBox.x).toBeGreaterThanOrEqual(frameBox.x + frameBox.width);
    expect(numberBox.x).toBeGreaterThan(0);

    const frameNumber = (await frame.getByText("1", { exact: true }).boundingBox())!;
    const halfFrameMark = (await frame.getByText("▸ 1A", { exact: true }).boundingBox())!;
    expect(halfFrameMark.y).toBeGreaterThan(frameNumber.y);
  });

  test("edge print is turned the same way as the landscape photos, so it reads upright when the phone is turned to view them", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: "Kodak Portra 160" });
    const landscapeIndex = photoLists.analog
      .filter((photo) => photo.film === "Kodak Portra 160")
      .findIndex((photo) => photo.width > photo.height);
    const frame = roll.locator(".film-frame").nth(landscapeIndex);
    // Clockwise quarter turns from upright: vertical-rl text is already a quarter turn, plus any rotate() transform.
    const quarterTurns = (element: Element) => {
      const style = getComputedStyle(element);
      const matrix = new DOMMatrix(style.transform);
      const writingTurn = style.writingMode === "vertical-rl" ? 90 : 0;
      const degrees = writingTurn + (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
      return Math.round((((degrees % 360) + 360) % 360) / 90);
    };

    const photoTurn = await frame.locator("img").evaluate(quarterTurns);
    for (const edge of [".film-edge-stock", ".film-edge-number"]) {
      expect(await roll.locator(edge).first().evaluate(quarterTurns), edge).toBe(photoTurn);
    }
  });

  for (const path of ["/analog/", "/film-strip-fixture/"]) {
    test(`scrolled to the bottom of ${path}, the last frame of the last roll lies fully above the negative zone (lower 22.5%)`, async ({
      page,
    }) => {
      await page.goto(path, { waitUntil: "load" });
      const lastFrameBottom = await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const frames = document.querySelectorAll(".film-frame");
        return frames[frames.length - 1].getBoundingClientRect().bottom;
      });
      expect(lastFrameBottom).toBeLessThanOrEqual(page.viewportSize()!.height * 0.775);
    });
  }

  test("frames further down the page load once scrolled into view", async ({ page }) => {
    const requestedImages: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "image") requestedImages.push(decodeURI(new URL(request.url()).pathname));
    });
    const lastFrame = `/analog/images/${displayOrder("analog").at(-1)!.grid}`;

    await page.goto("/analog/", { waitUntil: "networkidle" });
    expect(requestedImages).toContain(`/analog/images/${displayOrder("analog")[0].grid}`);
    expect(requestedImages).not.toContain(lastFrame);

    await page.getByRole("group").last().getByRole("link").last().scrollIntoViewIfNeeded();
    await expect.poll(() => requestedImages).toContain(lastFrame);
  });

  test("the 120 roll also runs vertically with square frames true to scale beside 35mm ones, a true-scale rebate, a wider gap between frames, no sprocket holes and upright photos", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const mediumFormat = page.getByRole("group", { name: "Ilford HP5+, 120 film" });
    const roll120 = await rollShape(mediumFormat);
    const roll35 = await rollShape(page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }));

    expect(roll120.vertical).toBe(true);
    expect(await sprocketRow(page, mediumFormat, thin120RebateSpots)).toEqual([blackAndWhiteFilmBase, blackAndWhiteFilmBase, blackAndWhiteFilmBase]);
    expect(await sprocketRow(page, page.getByRole("group", { name: "Kodak Portra 160, 35mm film" }))).toEqual([
      white,
      white,
      white,
    ]);
    // On phones the film keeps its desktop sizes while the frames grow or shrink with the screen, on 35mm as on 120:
    // 9 and 22 film units of rebate and gap, 56/24 px each, beside 35mm's 40px and 10px.
    expect(roll120.sideRebate).toBeCloseTo(21, 0);
    expect(roll35.sideRebate).toBeCloseTo(40, 0);
    expect(roll120.gap).toBeCloseTo(51.3, 0);
    for (const frame of roll120.frames) {
      expect(frame.width / frame.height).toBeCloseTo(1, 2);
      expect(frame.width / roll35.frames[0].width).toBeCloseTo(MEDIUM_FORMAT_SCALE, 2);
    }
    for (const link of await mediumFormat.getByRole("link").all()) {
      const fit = await frameFit(link);
      expect(fit.upright).toBe(true);
      expect(fit.insideCell).toBe(true);
    }

    const frame = mediumFormat.locator(".film-frame").first();
    const frameBox = (await frame.boundingBox())!;
    const stockBox = (await frame.getByText("ILFORD HP5+").boundingBox())!;
    const numberBox = (await frame.locator(".film-edge-number").boundingBox())!;
    expect(stockBox.height).toBeGreaterThan(stockBox.width);
    expect(numberBox.height).toBeGreaterThan(numberBox.width);
    expect(numberBox.x + numberBox.width).toBeLessThanOrEqual(frameBox.x);
    expect(stockBox.x).toBeGreaterThanOrEqual(frameBox.x + frameBox.width);

    await page.goto("/film-strip-fixture/", { waitUntil: "load" });
    for (const link of await page.getByRole("group", { name: "Ilford HP5+, 120 film" }).getByRole("link").all()) {
      const fit = await frameFit(link);
      expect(fit.cellRatio).toBeCloseTo(1, 2);
      expect(fit.upright).toBe(true);
      expect(fit.insideCell).toBe(true);
    }
  });

  test("a sideways frame opens its photo upright in the lightbox, and next follows the sheet order", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const firstRoll = photoLists.analog.filter((photo) => photo.film === analogRolls[0]);
    const secondRoll = photoLists.analog.filter((photo) => photo.film === analogRolls[1]);
    const landscapeIndex = firstRoll.findIndex((photo) => photo.width > photo.height);
    const rollLinks = page.getByRole("group", { name: analogRolls[0] }).getByRole("link");
    const lightboxImage = page.locator(".vbox-overlay img");
    const shownPhoto = async () => decodeURI(new URL((await lightboxImage.getAttribute("src"))!, page.url()).pathname);

    await rollLinks.nth(landscapeIndex).click();
    await expect(lightboxImage).toBeVisible();
    expect(await shownPhoto()).toBe(`/analog/images/${firstRoll[landscapeIndex].full}`);
    const box = (await lightboxImage.boundingBox())!;
    expect(box.width).toBeGreaterThan(box.height);
    await page.locator(".vbox-close").click();

    await rollLinks.last().click();
    await expect(lightboxImage).toBeVisible();
    await page.locator(".vbox-next").click();
    await expect.poll(shownPhoto).toBe(`/analog/images/${secondRoll[0].full}`);
  });
});

test.describe("120 film on phones of every width", () => {
  for (const width of [320, 390, 440, 600, 767]) {
    test(`at ${width}px, a 120 roll fits the screen, true to scale beside 35mm`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/analog/", { waitUntil: "load" });
      const mediumFormat = page.getByRole("group", { name: "Ilford HP5+, 120 film" });
      const roll35 = page.getByRole("group", { name: "Kodak Portra 160, 35mm film" });
      const [frame120, frame35] = [(await rollShape(mediumFormat)).frames[0], (await rollShape(roll35)).frames[0]];
      expect(frame120.width / frame35.width).toBeCloseTo(MEDIUM_FORMAT_SCALE, 2);

      const box = (await mediumFormat.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(-0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
      // An ordinary phone's 35mm rolls stay 56% of the screen wide: only wider screens shrink them for 120 to fit.
      if (width <= 440) expect((await roll35.boundingBox())!.width / width).toBeCloseTo(0.56, 2);
    });
  }
});

test.describe("/analog/ with a mouse", () => {
  const rollCentre = async (page: Page, film: string) => {
    const box = (await page.getByRole("group", { name: film }).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  test("dragging a roll pulls it sideways without selecting its edge print", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const edgePrint = (await roll.getByText("▸ 2A", { exact: true }).boundingBox())!;
    const start = { x: edgePrint.x + 2, y: edgePrint.y + edgePrint.height / 2 };

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 300, start.y, { steps: 10 });
    await page.mouse.up();

    expect(await roll.evaluate((element) => element.scrollLeft)).toBeGreaterThan(250);
    expect(await page.evaluate(() => getSelection()!.toString())).toBe("");
  });

  test("a drag that ends over a frame doesn't open the lightbox, and a click without movement does", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const lightbox = page.locator(".vbox-overlay");
    const start = await rollCentre(page, analogRolls[0]);

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 150, start.y, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(lightbox).toHaveCount(0);

    await page.mouse.click(start.x, start.y);
    await expect(lightbox).toBeVisible();
  });

  test("inside the negative zone, a drag scrolls the roll without opening the lightbox, and a click opens the positive photo", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const box = (await roll.boundingBox())!;
    const inZone = { x: box.x + box.width * 0.8, y: box.y + box.height / 2 };
    const lightbox = page.locator(".vbox-overlay");

    await page.mouse.move(inZone.x, inZone.y);
    await page.mouse.down();
    await page.mouse.move(inZone.x - 150, inZone.y, { steps: 10 });
    await page.mouse.move(inZone.x - 20, inZone.y, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(lightbox).toHaveCount(0);
    expect(await roll.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);

    const frameHref = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)!.closest("a")!.getAttribute("href"),
      inZone,
    );
    await page.mouse.click(inZone.x, inZone.y);
    const lightboxImage = page.locator(".vbox-overlay img");
    await expect(lightboxImage).toBeVisible();
    expect(await lightboxImage.getAttribute("src")).toBe(frameHref);
    expect(await lightboxImage.evaluate((img) => getComputedStyle(img).filter)).toBe("none");
    const centre = (await lightboxImage.boundingBox())!;
    expect(
      await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)!.matches(".vbox-overlay img"),
        { x: centre.x + centre.width / 2, y: centre.y + centre.height / 2 },
      ),
    ).toBe(true);
  });

  test("a vertical wheel over a roll scrolls the page and leaves the roll where it is", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const start = await rollCentre(page, analogRolls[0]);

    await page.mouse.move(start.x, start.y);
    await page.mouse.wheel(0, 400);

    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await roll.evaluate((element) => element.scrollLeft)).toBe(0);
  });
});

test.describe("/analog/ with the keyboard", () => {
  const frameLinks = (page: Page, film: string) => page.getByRole("group", { name: film }).getByRole("link");

  test("Right and Left move focus to the next and previous frame of the roll without scrolling it further", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const links = frameLinks(page, analogRolls[0]);

    await links.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(links.nth(1)).toBeFocused();
    await page.waitForTimeout(300);
    expect(await roll.evaluate((element) => element.scrollLeft)).toBe(0);
    await page.keyboard.press("ArrowRight");
    await expect(links.nth(2)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(links.nth(1)).toBeFocused();
  });

  test("focus stops at the ends of a roll, which then stays put", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const links = frameLinks(page, analogRolls[0]);
    const scrollLeft = () => roll.evaluate((element) => element.scrollLeft);

    await links.first().focus();
    await page.keyboard.press("ArrowLeft");
    await expect(links.first()).toBeFocused();
    expect(await scrollLeft()).toBe(0);

    await links.last().focus();
    const nearEnd = (await scrollLeft()) - 20;
    await roll.evaluate((element, left) => (element.scrollLeft = left), nearEnd);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(300);
    await expect(links.last()).toBeFocused();
    expect(await scrollLeft()).toBe(nearEnd);
  });

  test("a roll takes focus when clicked between frames, and Right then moves to its first frame", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const edgePrint = (await roll.getByText("▸ 2A", { exact: true }).boundingBox())!;

    await page.mouse.click(edgePrint.x + 2, edgePrint.y + edgePrint.height / 2);
    await expect(roll).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(roll).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(frameLinks(page, analogRolls[0]).first()).toBeFocused();
  });

  test("arrows and Tab both scroll the roll to bring a focused frame out of view to rest clear of the negative zone", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const links = frameLinks(page, analogRolls[0]);
    const box = async (index: number) => {
      const rollBox = (await roll.boundingBox())!;
      const frame = (await links.nth(index).boundingBox())!;
      return { left: frame.x - rollBox.x, right: frame.x + frame.width - rollBox.x, width: rollBox.width };
    };
    const clearOfZone = async (index: number) => {
      const { left, right, width } = await box(index);
      return left >= 0 && right <= width * 0.7 + 1;
    };
    expect((await box(6)).right).toBeGreaterThan((await box(6)).width);

    await links.first().focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
    await expect(links.nth(6)).toBeFocused();
    await expect.poll(() => clearOfZone(6)).toBe(true);

    expect(await clearOfZone(7)).toBe(false);
    await page.keyboard.press("Tab");
    await expect(links.nth(7)).toBeFocused();
    await expect.poll(() => clearOfZone(7)).toBe(true);
  });
  test("Tab goes from a roll's last frame to the next roll's first frame, and Enter opens it in the lightbox", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const nextRoll = photoLists.analog.filter((photo) => photo.film === analogRolls[1]);
    const lightboxImage = page.locator(".vbox-overlay img");

    await frameLinks(page, analogRolls[0]).last().focus();
    await page.keyboard.press("Tab");
    await expect(frameLinks(page, analogRolls[1]).first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(lightboxImage).toBeVisible();
    expect(decodeURI(new URL((await lightboxImage.getAttribute("src"))!, page.url()).pathname)).toBe(
      `/analog/images/${nextRoll[0].full}`,
    );
  });

  test("pressing the mouse on a frame half out of view leaves the roll where it is, so a drag starts from there", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const links = frameLinks(page, analogRolls[0]);
    const rollBox = (await roll.boundingBox())!;
    const halfShown = await links.evaluateAll(
      (elements, right) => elements.findIndex((link) => link.getBoundingClientRect().right > right),
      rollBox.x + rollBox.width,
    );
    const box = (await links.nth(halfShown).boundingBox())!;

    await page.mouse.move(box.x + 5, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    expect(await roll.evaluate((element) => element.scrollLeft)).toBe(0);
    await page.mouse.up();
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Down and Up move along the vertical roll, the page scrolls to the focused frame, and Left and Right do nothing", async ({
      page,
    }) => {
      await page.goto("/analog/", { waitUntil: "load" });
      const links = frameLinks(page, analogRolls[0]);
      const inViewport = async (index: number) => {
        const box = (await links.nth(index).boundingBox())!;
        return box.y >= 0 && box.y + box.height <= 844;
      };

      await links.first().focus();
      await page.keyboard.press("ArrowRight");
      await expect(links.first()).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(links.first()).toBeFocused();

      for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
      await expect(links.nth(3)).toBeFocused();
      await expect.poll(() => inViewport(3)).toBe(true);
      await page.keyboard.press("ArrowUp");
      await expect(links.nth(2)).toBeFocused();
      await expect.poll(() => inViewport(2)).toBe(true);
    });

    test("the page scrolls a frame focused with Down to stop clear of the negative zone", async ({ page }) => {
      await page.goto("/analog/", { waitUntil: "load" });
      const links = frameLinks(page, analogRolls[0]);
      const clearOfZone = async (index: number) => {
        const box = (await links.nth(index).boundingBox())!;
        return box.y >= 0 && box.y + box.height <= 844 * 0.775 + 1;
      };

      await links.first().focus();
      for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
      await expect(links.nth(3)).toBeFocused();
      await expect.poll(() => clearOfZone(3)).toBe(true);
    });
  });
});
