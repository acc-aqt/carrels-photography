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
  });
}
