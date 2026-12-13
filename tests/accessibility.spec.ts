import { test, expect } from "@playwright/test";
import { layoutPages } from "./site";

for (const path of layoutPages) {
  test.describe(`${path} accessibility`, () => {
    test("the logo and Instagram links have meaningful names", async ({ page }) => {
      await page.goto(path);
      const header = page.locator("header");

      await expect(header.locator('a[href="/"]:has(img)')).toHaveAccessibleName("carrels.photography home");
      await expect(header.locator('a[href*="instagram.com"]')).toHaveAccessibleName("carrels.photography on Instagram");
    });
  });

  test.describe(`${path} on a phone`, () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("the menu button has a name", async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("header").getByRole("button", { name: "Menu", exact: true })).toBeVisible();
    });

    test("the menu button opens and closes the menu with the mouse", async ({ page }) => {
      await page.goto(path, { waitUntil: "load" });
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
      await page.goto(path, { waitUntil: "load" });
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
