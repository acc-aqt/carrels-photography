import { test, expect, type Page } from "@playwright/test";
import { displayOrder, galleryLayout, photoLists } from "./site";

const analogRolls = [
  "Kodak Portra 160",
  "Kodak Portra 400",
  "Kodak Gold 200",
  "Ilford FP4+",
  "CineStill 800T",
  "Ilford HP5+",
];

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
      await expect(roll).toContainText("▸ 1 ▸ 1A");
      await expect(roll).toContainText(`▸ ${frameCount} ▸ ${frameCount}A`);
      await expect(roll).not.toContainText(`▸ ${frameCount + 1} ▸`);

      const accessibleTree = await roll.ariaSnapshot();
      expect(accessibleTree).not.toContain(film.toUpperCase());
      expect(accessibleTree).not.toContain("▸");
    }
  });
});

test.describe("/analog/ on a desktop", () => {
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

test.describe("/analog/ on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("rolls run vertically, about three quarters of the screen wide, stacked down the page", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const rolls = await page.getByRole("group").evaluateAll((groups) =>
      groups.map((roll) => {
        const box = roll.getBoundingClientRect();
        const frames = [...roll.querySelectorAll(".film-frame")].map((frame) => frame.getBoundingClientRect());
        return { top: box.top, bottom: box.bottom, width: box.width, frames };
      }),
    );

    expect(rolls).toHaveLength(analogRolls.length);
    for (const [index, roll] of rolls.entries()) {
      expect(roll.width).toBeGreaterThan(390 * 0.7);
      expect(roll.width).toBeLessThan(390 * 0.8);
      expect(roll.frames[1].top).toBeGreaterThan(roll.frames[0].bottom);
      expect(roll.frames[1].left).toBeCloseTo(roll.frames[0].left);
      if (index > 0) expect(roll.top).toBeGreaterThanOrEqual(rolls[index - 1].bottom);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("landscape photos lie sideways, all turned the same way, and portrait photos stand upright", async ({ page }) => {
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

  test("edge print runs down the long sides of the strip, the stock on the left and frame numbers on the right", async ({
    page,
  }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const frame = page.getByRole("group", { name: "Kodak Portra 160" }).locator(".film-frame").first();
    const frameBox = (await frame.boundingBox())!;
    const stockBox = (await frame.getByText("KODAK PORTRA 160").boundingBox())!;
    const numberBox = (await frame.getByText("▸ 1 ▸ 1A").boundingBox())!;

    for (const box of [stockBox, numberBox]) {
      expect(box.height).toBeGreaterThan(box.width);
      expect(box.y).toBeGreaterThanOrEqual(frameBox.y);
      expect(box.y + box.height).toBeLessThanOrEqual(frameBox.y + frameBox.height);
    }
    expect(stockBox.x + stockBox.width).toBeLessThanOrEqual(frameBox.x);
    expect(numberBox.x).toBeGreaterThanOrEqual(frameBox.x + frameBox.width);
    expect(stockBox.x).toBeGreaterThan(0);
  });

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

test.describe("/analog/ with a mouse", () => {
  const rollCentre = async (page: Page, film: string) => {
    const box = (await page.getByRole("group", { name: film }).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  test("dragging a roll pulls it sideways without selecting its edge print", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const edgePrint = (await roll.getByText("▸ 2 ▸ 2A").boundingBox())!;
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
    const edgePrint = (await roll.getByText("▸ 2 ▸ 2A").boundingBox())!;

    await page.mouse.click(edgePrint.x + 2, edgePrint.y + edgePrint.height / 2);
    await expect(roll).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(roll).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(frameLinks(page, analogRolls[0]).first()).toBeFocused();
  });

  test("arrows and Tab both scroll the roll to show a focused frame that was out of view", async ({ page }) => {
    await page.goto("/analog/", { waitUntil: "load" });
    const roll = page.getByRole("group", { name: analogRolls[0] });
    const links = frameLinks(page, analogRolls[0]);
    const insideRoll = async (index: number) => {
      const rollBox = (await roll.boundingBox())!;
      const box = (await links.nth(index).boundingBox())!;
      return box.x >= rollBox.x && box.x + box.width <= rollBox.x + rollBox.width;
    };
    expect(await insideRoll(6)).toBe(false);

    await links.first().focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
    await expect(links.nth(6)).toBeFocused();
    await expect.poll(() => insideRoll(6)).toBe(true);

    expect(await insideRoll(7)).toBe(false);
    await page.keyboard.press("Tab");
    await expect(links.nth(7)).toBeFocused();
    await expect.poll(() => insideRoll(7)).toBe(true);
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
  });
});
