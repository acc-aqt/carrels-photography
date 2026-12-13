import { test, expect } from "@playwright/test";
import portfolio from "../_data/portfolio.json";

const menuGalleries = portfolio.galleries.filter((gallery) => gallery.menu);

const clientPages = ["/clients/", "/client-gallery/"];

for (const path of clientPages) {
  test.describe(`${path} as served (JavaScript disabled)`, () => {
    test.use({ javaScriptEnabled: false });

    test("has the shared header with the portfolio menu in data-file order and the Clients link", async ({ page }) => {
      await page.goto(path);
      const header = page.locator("header");

      const menuLinks = header.locator("li", { has: page.getByRole("button", { name: "Portfolio" }) }).getByRole("link", {
        includeHidden: true,
      });
      const entries = await menuLinks.evaluateAll((links) =>
        links.map((link) => ({ name: link.textContent, path: new URL((link as HTMLAnchorElement).href).pathname })),
      );
      expect(entries).toEqual(menuGalleries.map((gallery) => ({ name: gallery.name, path: `/${gallery.slug}/` })));

      const clientsLink = header.getByRole("link", { name: "Clients", exact: true, includeHidden: true });
      await expect(clientsLink).toHaveCount(1);
      expect(new URL((await clientsLink.getAttribute("href"))!, page.url()).pathname).toBe("/clients/");
    });
  });
}

test.describe("the client pages as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("each has its own title", async ({ page }) => {
    await page.goto("/clients/");
    await expect(page).toHaveTitle("Client galleries | carrels.photography");

    await page.goto("/client-gallery/");
    await expect(page).toHaveTitle("Client gallery | carrels.photography");
  });

  for (const path of clientPages) {
    test(`${path} has the shared footer with the current year and no script`, async ({ page }) => {
      await page.goto(path);
      const footer = page.locator("footer");
      await expect(footer).toContainText(`© ${new Date().getFullYear()} Alexander Carrels`);
      await expect(footer.getByRole("link", { name: "Impressum" })).toHaveAttribute("href", "/impressum.html");
      await expect(footer.locator("script")).toHaveCount(0);
    });

    test(`${path} stays out of search engines`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex,nofollow");
    });
  }
});
