import { test, expect } from "@playwright/test";
import { expectSharedFooter, expectSharedHeader } from "./site";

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

  test("has the shared header and footer", async ({ page }) => {
    await page.goto("/impressum.html");
    await expectSharedHeader(page);
    await expectSharedFooter(page);
  });

  test("shows the legal notice in German", async ({ page }) => {
    await page.goto("/impressum.html");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Impressum");
    await expect(page.getByRole("heading", { name: "Angaben gemäß § 5 TMG" })).toBeVisible();
    await expect(page.getByText("E-Mail: carrelsphotography@icloud.com")).toBeVisible();
  });
});
