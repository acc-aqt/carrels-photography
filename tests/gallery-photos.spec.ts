import { existsSync } from "node:fs";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";
import portfolio from "../_data/portfolio.json";
import { displayOrder, galleryLayout, photoLists } from "./site";

type RenderedPhoto = {
  grid: string;
  full: string;
  width: number;
  height: number;
  title: string | null;
};

async function renderedPhotos(page: Page): Promise<RenderedPhoto[]> {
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
        title: link.getAttribute("data-title"),
      };
    });
  });
}

test.describe("gallery content as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  for (const slug of Object.keys(photoLists)) {
    const filmStrip = galleryLayout(slug) === "film-strip";
    test(`/${slug}/ shows the photos of its photo list in ${filmStrip ? "sheet" : "list"} order`, async ({ page }) => {
      const response = await page.goto(`/${slug}/`);
      expect(response?.status()).toBe(200);
      expect(await renderedPhotos(page)).toEqual(
        displayOrder(slug).map((photo) => ({
          grid: `/${slug}/images/${photo.grid}`,
          full: `/${slug}/images/${photo.full}`,
          width: photo.width,
          height: photo.height,
          title: photo.title === "" ? null : photo.title,
        })),
      );
    });
  }
});

const filmStripSlugs = Object.keys(photoLists).filter((slug) => galleryLayout(slug) === "film-strip");
for (const slug of filmStripSlugs) {
  test(`every photo in _data/photos/${slug}.json has a film and a 35mm or 120 format`, () => {
    const incomplete = photoLists[slug]
      .filter((photo) => !photo.film || !["35mm", "120"].includes(photo.format ?? ""))
      .map((photo) => `${photo.full} (film: ${photo.film}, format: ${photo.format})`);
    expect(incomplete).toEqual([]);
  });
}

for (const slug of Object.keys(photoLists)) {
  test(`every photo in _data/photos/${slug}.json has a thumbnail in ${slug}/images/`, () => {
    const missing = photoLists[slug]
      .filter((photo) => !photo.thumb || !existsSync(join(__dirname, "..", slug, "images", photo.thumb)))
      .map((photo) => `${photo.full} (thumb: ${photo.thumb})`);
    expect(missing).toEqual([]);
  });
}

test("_data/portfolio.json puts exactly the galleries that have a photo list in the menu", () => {
  const menuSlugs = portfolio.galleries.filter((gallery) => gallery.menu).map((gallery) => gallery.slug);
  expect(menuSlugs.sort()).toEqual(Object.keys(photoLists).sort());
});

test("the rendered Portfolio menu links to exactly the galleries that have a photo list", async ({ page }) => {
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
    .toEqual(Object.keys(photoLists).sort());
});
