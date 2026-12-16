import { test, expect, type Page } from "@playwright/test";
import { layoutPages, openPage, publicPages } from "./site";

async function internalResourceUrls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const urls = [
      ...[...document.querySelectorAll("a[href]")].map((el) => el.getAttribute("href")!),
      ...[...document.querySelectorAll("link[href]")].map((el) => el.getAttribute("href")!),
      ...[...document.querySelectorAll("script[src]")].map((el) => el.getAttribute("src")!),
      ...[...document.querySelectorAll("img[src]")].map((el) => el.getAttribute("src")!),
      ...[...document.querySelectorAll("img[data-src]")].map((el) => el.getAttribute("data-src")!),
    ];
    return urls
      .map((url) => new URL(url, document.baseURI))
      .filter((url) => url.origin === location.origin)
      .map((url) => url.origin + url.pathname);
  });
}

for (const path of publicPages) {
  test(`${path} responds and has no broken internal links or images`, async ({ page }) => {
    const response = await openPage(page, path, { waitUntil: "networkidle" });
    expect(response?.status()).toBe(200);

    const urls = [...new Set(await internalResourceUrls(page))];
    const broken: string[] = [];
    for (const url of urls) {
      const resource = await page.request.head(url);
      if (resource.status() === 404) broken.push(url);
    }
    expect(broken).toEqual([]);
  });
}

for (const path of layoutPages) {
  test(`${path} declares its charset before anything else in <head>`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    const head = html.slice(html.indexOf("<head>") + "<head>".length);
    expect(head.trimStart()).toMatch(/^<meta charset="UTF-8" \/>/);
  });
}

const unpublishedFiles = [
  "/package.json",
  "/playwright.config.ts",
  "/tests/site.ts",
  "/tests/test_delete_unreferenced_images.py",
  "/node_modules/@playwright/test/package.json",
  "/delete_unreferenced_images.py",
  "/extract_gallery.py",
  "/make_table_textures.py",
  "/photo_list.py",
  "/reorder_gallery.py",
  "/reorder_gallery.js",
  "/reorder_gallery.css",
  "/tests/test_photo_list.py",
  "/Gemfile",
  "/README.md",
];

test("dev tooling, docs and repo-root scripts are not published", async ({ request }) => {
  const published: string[] = [];
  for (const path of unpublishedFiles) {
    if ((await request.head(path)).status() !== 404) published.push(path);
  }
  expect(published).toEqual([]);
});

test("no page requests the old portfolio menu file or carries a site-root attribute", async ({ page }) => {
  const menuRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/portfolio-menu.html") menuRequests.push(page.url());
  });

  for (const path of layoutPages) {
    await openPage(page, path);
    await expect(page.locator("[data-site-root]"), path).toHaveCount(0);
  }
  expect(menuRequests).toEqual([]);
});

test("the old portfolio menu file is not published", async ({ request }) => {
  expect((await request.head("/portfolio-menu.html")).status()).toBe(404);
});

test("no page loads the old carousel, Swiper or AOS", async ({ page }) => {
  const carouselFiles = ["/js/index.js", "/js/swiper.min.js", "/css/swiper.css", "/js/aos.js", "/css/aos.css"];
  const requested: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (carouselFiles.includes(path)) requested.push(`${page.url()} ${path}`);
  });

  for (const path of layoutPages) {
    await openPage(page, path, { waitUntil: "load" });
    await expect(page.locator("[data-aos], .swiper-container"), path).toHaveCount(0);
  }
  expect(requested).toEqual([]);
  for (const file of carouselFiles) expect((await page.request.head(file)).status(), file).toBe(404);
});
