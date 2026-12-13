import { test, expect, type Page } from "@playwright/test";
import reference from "./parity/galleries.json";

type Photo = {
  grid: string;
  full: string;
  width: number;
  height: number;
  title: string;
};

const galleries = reference as Record<string, Photo[]>;

async function renderedPhotos(page: Page): Promise<Photo[]> {
  return page.evaluate(() => {
    const sitePath = (url: string) => decodeURI(new URL(url, document.baseURI).pathname);
    const photoLinks = [...document.querySelectorAll("a")].filter(
      (link) => link.querySelector("img") && !link.closest("header, footer"),
    );

    return photoLinks.map((link) => {
      const img = link.querySelector("img")!;
      return {
        grid: sitePath(img.getAttribute("data-src") ?? img.getAttribute("src")!),
        full: sitePath(link.getAttribute("href")!),
        width: Number(img.getAttribute("width")),
        height: Number(img.getAttribute("height")),
        title: link.getAttribute("data-title") ?? "",
      };
    });
  });
}

test.describe("gallery content as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  for (const [slug, photos] of Object.entries(galleries)) {
    test(`/${slug}/ shows the reference photos in order`, async ({ page }) => {
      const response = await page.goto(`/${slug}/`);
      expect(response?.status()).toBe(200);
      expect(await renderedPhotos(page)).toEqual(photos);
    });
  }
});

test("the portfolio menu links exactly the reference galleries", async ({ page }) => {
  await page.goto("/");
  const portfolioButton = page.getByRole("button", { name: "Portfolio" });
  await portfolioButton.click();
  const menuLinks = page.locator("header li", { has: portfolioButton }).getByRole("link");

  await expect
    .poll(async () => {
      const hrefs = await menuLinks.evaluateAll((links) =>
        links.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
      );
      return hrefs.map((path) => path.replace(/^\/|\/$/g, "")).sort();
    })
    .toEqual(Object.keys(galleries).sort());
});
