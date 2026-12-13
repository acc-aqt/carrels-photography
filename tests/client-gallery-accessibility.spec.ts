import { test, expect, type Locator, type Page } from "@playwright/test";
import { fakeGalleryApi, signIn } from "./fake-gallery-api";

/** Presses Tab until `target` has focus, returning how many presses it took (or failing after `limit`). */
async function tabTo(page: Page, name: RegExp, limit = 30) {
  for (let i = 1; i <= limit; i++) {
    await page.keyboard.press("Tab");
    if (name.test(await focusedName(page))) return i;
  }
  throw new Error(`Tab never reached ${name}`);
}

async function focusedName(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element || element === document.body) return "";
    const clone = element.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return (element.getAttribute("aria-label") ?? clone.textContent ?? "").trim();
  });
}

/** Screenshots the area around `control` without and with keyboard focus. */
async function unfocusedAndFocused(page: Page, control: Locator) {
  const box = await control.boundingBox();
  if (!box) throw new Error("control is not visible");
  const margin = 6;
  const clip = { x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + 2 * margin };
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const unfocused = await page.screenshot({ clip, animations: "disabled" });
  await page.keyboard.press("Shift");
  await control.focus();
  const focused = await page.screenshot({ clip, animations: "disabled" });
  return { unfocused, focused };
}

/** WCAG contrast ratio between the focused control's outline and the white page behind it. */
async function focusOutlineContrastOnWhite(control: Locator) {
  return control.evaluate((element) => {
    const [r, g, b] = getComputedStyle(element).outlineColor.match(/\d+(\.\d+)?/g)!.map(Number);
    const channel = (value: number) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    return 1.05 / (luminance + 0.05);
  });
}

test.describe("the client gallery with a keyboard", () => {
  test("Tab reaches the download buttons and then every photo in order", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3, hasHighResArchive: true });
    await signIn(page, api);
    await expect(page.getByRole("button", { name: "View photo-03.jpg" })).toBeVisible();
    await page.locator("body").focus();

    await tabTo(page, /^Download all \(low-res\)/);
    const next = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      next.push(await focusedName(page));
    }

    expect(next).toEqual([
      expect.stringMatching(/^Download all \(high-res\)/),
      "View photo-01.jpg",
      "View photo-02.jpg",
      "View photo-03.jpg",
    ]);
  });

  test("the download buttons and photo buttons look different when focused", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3, hasHighResArchive: true });
    await signIn(page, api);
    await expect(page.getByRole("button", { name: "View photo-01.jpg" })).toBeVisible();

    for (const control of [
      page.getByRole("link", { name: /Download all \(low-res\)/ }),
      page.getByRole("link", { name: /Download all \(high-res\)/ }),
      page.getByRole("button", { name: "View photo-01.jpg" }),
    ]) {
      const { unfocused, focused } = await unfocusedAndFocused(page, control);
      expect(focused.equals(unfocused), `${control} shows no focus indicator`).toBe(false);
    }
  });

  test("the focus outline on the download and photo buttons stands out from the white page", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3, hasHighResArchive: true });
    await signIn(page, api);
    await expect(page.getByRole("button", { name: "View photo-01.jpg" })).toBeVisible();
    await page.keyboard.press("Shift");

    for (const control of [
      page.getByRole("link", { name: /Download all \(low-res\)/ }),
      page.getByRole("button", { name: "View photo-01.jpg" }),
    ]) {
      await control.focus();
      await expect.poll(() => focusOutlineContrastOnWhite(control), { message: `${control}` }).toBeGreaterThanOrEqual(3);
    }
  });

  test("a focused photo opens the viewer with Enter, whose controls are reached with Tab and show focus", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3 });
    await signIn(page, api);
    const photo = page.getByRole("button", { name: "View photo-01.jpg" });
    await expect(photo).toBeVisible();
    await page.keyboard.press("Shift");
    await photo.focus();

    await page.keyboard.press("Enter");
    const viewer = page.getByRole("dialog", { name: "Photo viewer" });
    await expect(viewer.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Close" })).toBeFocused();
    const reached = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Tab");
      reached.push(await focusedName(page));
    }
    expect(reached).toEqual(expect.arrayContaining(["Previous photo", "Next photo", "Download this photo", "Close"]));

    for (const control of [
      viewer.getByRole("button", { name: "Close" }),
      viewer.getByRole("button", { name: "Previous photo" }),
      viewer.getByRole("button", { name: "Next photo" }),
      viewer.getByRole("link", { name: "Download this photo" }),
    ]) {
      const { unfocused, focused } = await unfocusedAndFocused(page, control);
      expect(focused.equals(unfocused), `${control} shows no focus indicator`).toBe(false);
    }

    await page.keyboard.press("Escape");
    await expect(photo).toBeFocused();
  });

  test("the retry button's focus outline stands out from the white page", async ({ page }) => {
    const api = await fakeGalleryApi(page);
    await signIn(page, api);
    await expect(page.getByRole("heading", { name: api.title })).toBeVisible();
    api.failNextGalleryRequests(500);
    await page.reload();
    const retry = page.getByRole("button", { name: "Try again" });
    await expect(retry).toBeVisible();

    const { unfocused, focused } = await unfocusedAndFocused(page, retry);
    expect(focused.equals(unfocused), "Try again shows no focus indicator").toBe(false);
    await expect.poll(() => focusOutlineContrastOnWhite(retry)).toBeGreaterThanOrEqual(3);
  });

  test("the header links have meaningful names", async ({ page }) => {
    await fakeGalleryApi(page);
    await page.goto("/client-gallery/?slug=test-gallery");
    const header = page.locator("header");

    await expect(header.locator('a:has(img[src*="logo"])')).toHaveAccessibleName("carrels.photography home");
    await expect(header.locator('a[href*="instagram.com"]')).toHaveAccessibleName("carrels.photography on Instagram");
  });
});

test.describe("the client gallery on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the menu button is reached with Tab and opens the menu with Enter", async ({ page }) => {
    const api = await fakeGalleryApi(page);
    await signIn(page, api);
    await expect(page.getByRole("button", { name: "View photo-01.jpg" })).toBeVisible();
    const menuButton = page.locator("header").getByRole("button", { name: "Menu", exact: true });
    const homeLink = page.locator("header").getByRole("link", { name: "Home", exact: true });
    await expect(homeLink).toBeHidden();
    await page.locator("body").focus();

    await tabTo(page, /^Menu$/, 3);
    await expect(menuButton).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    await expect(homeLink).toBeVisible();
  });
});
