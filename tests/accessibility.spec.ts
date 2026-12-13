import { test, expect, type Page } from "@playwright/test";
import { galleryPages, layoutPages, openPage } from "./site";

async function focusedControl(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement;
    const style = getComputedStyle(element);
    const hasOutline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    return {
      control: `${element.tagName.toLowerCase()} ${element.getAttribute("aria-label") ?? element.textContent?.trim()}`,
      showsFocus: hasOutline || style.boxShadow !== "none",
    };
  });
}

for (const path of layoutPages) {
  test.describe(`${path} accessibility`, () => {
    test("the logo and Instagram links have meaningful names", async ({ page }) => {
      await openPage(page, path);
      const header = page.locator("header");

      await expect(header.locator('a[href="/"]:has(img)')).toHaveAccessibleName("carrels.photography home");
      await expect(header.locator('a[href*="instagram.com"]')).toHaveAccessibleName("carrels.photography on Instagram");
    });

    test("focusing a link or button shows a visible focus indicator", async ({ page }) => {
      await openPage(page, path, { waitUntil: "load" });
      const controls = [];
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        const focused = await focusedControl(page);
        if (focused.control.startsWith("body")) break;
        controls.push(focused);
      }

      expect(controls.map(({ control }) => control)).toEqual(
        expect.arrayContaining([expect.stringMatching(/^a /), expect.stringMatching(/^button /)]),
      );
      expect(controls.filter(({ showsFocus }) => !showsFocus)).toEqual([]);
    });
  });

  test.describe(`${path} on a phone`, () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("the menu button has a name", async ({ page }) => {
      await openPage(page, path);
      await expect(page.locator("header").getByRole("button", { name: "Menu", exact: true })).toBeVisible();
    });

    test("the menu button opens and closes the menu with the mouse", async ({ page }) => {
      await openPage(page, path, { waitUntil: "load" });
      const menuButton = page.locator("header").getByRole("button", { name: "Menu", exact: true });
      const homeLink = page.locator("header").getByRole("link", { name: "Home", exact: true });
      await expect(menuButton).toHaveAttribute("aria-expanded", "false");
      await expect(homeLink).toBeHidden();

      await menuButton.click();
      await expect(menuButton).toHaveAttribute("aria-expanded", "true");
      await expect(homeLink).toBeVisible();

      await menuButton.click();
      await expect(menuButton).toHaveAttribute("aria-expanded", "false");
      await expect(homeLink).toBeHidden();
    });

    test("the menu button opens and closes the menu with the keyboard", async ({ page }) => {
      await openPage(page, path, { waitUntil: "load" });
      const menuButton = page.locator("header").getByRole("button", { name: "Menu", exact: true });
      const homeLink = page.locator("header").getByRole("link", { name: "Home", exact: true });

      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(menuButton).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(menuButton).toHaveAttribute("aria-expanded", "true");
      await expect(homeLink).toBeVisible();

      await page.keyboard.press("Space");
      await expect(menuButton).toHaveAttribute("aria-expanded", "false");
      await expect(homeLink).toBeHidden();
    });
  });
}

test.describe("as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("every page has a unique title and every gallery its own description", async ({ page }) => {
    const titles: Record<string, string> = {};
    const descriptions: Record<string, string> = {};
    for (const path of layoutPages) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      titles[path] = await page.title();
      if (galleryPages.includes(path)) {
        descriptions[path] = await page
          .locator('meta[name="description"]')
          .evaluateAll((metas) => metas[0]?.getAttribute("content")?.trim() ?? "");
      }
    }

    const duplicated = (values: Record<string, string>) =>
      Object.entries(values).filter(([, value]) => Object.values(values).filter((other) => other === value).length > 1);

    expect(duplicated(titles)).toEqual([]);
    expect(Object.entries(descriptions).filter(([, description]) => description === "")).toEqual([]);
    expect(duplicated(descriptions)).toEqual([]);
  });
});

test("a gallery without a heading takes its title from its portfolio name", async ({ page }) => {
  await page.goto("/jordan/", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveTitle("Jordan '22 | carrels.photography");
});
