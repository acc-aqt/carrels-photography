import { test, expect } from "@playwright/test";
import portfolio from "../_data/portfolio.json";

const menuGalleries = portfolio.galleries.filter((gallery) => gallery.menu);

test.describe("/impressum.html as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("declares German", async ({ page }) => {
    await page.goto("/impressum.html");
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
  });

  test("has its own title and description", async ({ page }) => {
    await page.goto("/impressum.html");
    await expect(page).toHaveTitle("Impressum | carrels.photography");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Impressum/);
  });

  test("has the shared header with the portfolio menu and the Clients link", async ({ page }) => {
    await page.goto("/impressum.html");
    const header = page.locator("header");

    const menuLinks = header.locator("li", { has: page.getByRole("button", { name: "Portfolio" }) }).getByRole("link", {
      includeHidden: true,
    });
    expect(await menuLinks.allTextContents()).toEqual(menuGalleries.map((gallery) => gallery.name));
    await expect(header.getByRole("link", { name: "Clients", exact: true, includeHidden: true })).toHaveCount(1);
  });

  test("has the shared footer with the current year and no script", async ({ page }) => {
    await page.goto("/impressum.html");
    const footer = page.locator("footer");
    await expect(footer).toContainText(`© ${new Date().getFullYear()} Alexander Carrels`);
    await expect(footer.locator("script")).toHaveCount(0);
  });

  test("shows the legal notice in German", async ({ page }) => {
    await page.goto("/impressum.html");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Impressum");
    await expect(page.getByRole("heading", { name: "Angaben gemäß § 5 TMG" })).toBeVisible();
    await expect(page.getByText("E-Mail: carrelsphotography@icloud.com")).toBeVisible();
  });
});
