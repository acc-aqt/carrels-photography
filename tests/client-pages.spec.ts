import { test, expect } from "@playwright/test";
import { expectSharedFooter, expectSharedHeader } from "./site";

const clientPages = ["/clients/", "/client-gallery/"];

test.describe("the client pages as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("each has its own title", async ({ page }) => {
    await page.goto("/clients/");
    await expect(page).toHaveTitle("Client galleries | carrels.photography");

    await page.goto("/client-gallery/");
    await expect(page).toHaveTitle("Client gallery | carrels.photography");
  });

  for (const path of clientPages) {
    test(`${path} has the shared header and footer`, async ({ page }) => {
      await page.goto(path);
      await expectSharedHeader(page);
      await expectSharedFooter(page);
    });

    test(`${path} stays out of search engines`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex,nofollow");
    });
  }
});
