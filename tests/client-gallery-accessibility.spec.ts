import { test, expect, type Page } from "@playwright/test";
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
