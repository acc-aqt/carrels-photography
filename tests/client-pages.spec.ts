import { test, expect } from "@playwright/test";
import portfolio from "../_data/portfolio.json";

const menuGalleries = portfolio.galleries.filter((gallery) => gallery.menu);

test("the client pages' portfolio menu lists the galleries from the data, in order", async ({ page }) => {
  await page.goto("/clients/", { waitUntil: "networkidle" });

  const menuLinks = page.locator("#portfolio-menu-placeholder a");
  await expect(menuLinks).toHaveCount(menuGalleries.length);
  const entries = await menuLinks.evaluateAll((links) =>
    links.map((link) => ({
      name: link.textContent,
      path: new URL((link as HTMLAnchorElement).href).pathname.replace(/\/?$/, "/"),
    })),
  );

  expect(entries).toEqual(menuGalleries.map((gallery) => ({ name: gallery.name, path: `/${gallery.slug}/` })));
});
