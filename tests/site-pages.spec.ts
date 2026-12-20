import { test, expect, type Page } from "@playwright/test";
import { clientPages, layoutPages, openPage, publicPages } from "./site";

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

for (const path of layoutPages.filter((path) => path !== "/table/")) {
  test(`${path} has an opaque white header that its content starts below, unlike the table page`, async ({ page }) => {
    await openPage(page, path);
    const header = page.locator("header");

    await expect(header).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(header).toHaveCSS("backdrop-filter", "none");
    const headerHeight = (await header.boundingBox())!.height;
    await expect(page.locator("body")).toHaveCSS("padding-top", `${headerHeight}px`);
  });
}

const unpublishedFiles = [
  "/package.json",
  "/playwright.config.ts",
  "/tests/site.ts",
  "/tests/test_delete_unreferenced_images.py",
  "/node_modules/@playwright/test/package.json",
  "/scripts/delete_unreferenced_images.py",
  "/scripts/make_table_textures.py",
  "/scripts/photo_list.py",
  "/scripts/reorder_gallery.py",
  "/scripts/reorder_gallery.js",
  "/scripts/reorder_gallery.css",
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

const carouselFiles = ["/css/swiper.css", "/css/aos.css", "/js/swiper.min.js", "/js/aos.js", "/js/index.js"];
const tableFiles = ["/css/table.css", "/js/table/table.js"];

test("Swiper, AOS and the carousel load only on /, and the table only on /table/", async ({ page }) => {
  const loadedOn: Record<string, string[]> = {};
  let openedPath = "";
  page.on("request", (request) => {
    const file = new URL(request.url()).pathname;
    if (!carouselFiles.includes(file) && !tableFiles.includes(file)) return;
    loadedOn[file] ??= [];
    if (!loadedOn[file].includes(openedPath)) loadedOn[file].push(openedPath);
  });

  for (const path of layoutPages) {
    openedPath = path;
    await openPage(page, path, { waitUntil: "load" });
  }

  expect(loadedOn).toEqual({
    ...Object.fromEntries(carouselFiles.map((file) => [file, ["/"]])),
    ...Object.fromEntries(tableFiles.map((file) => [file, ["/table/"]])),
  });
});

test("only /table/ and the client pages tell search engines not to index them, /table/ with noindex alone", async ({ request }) => {
  const robots: Record<string, string | null> = {};
  for (const path of publicPages) {
    const html = await (await request.get(path)).text();
    robots[path] = html.match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? null;
  }

  const noindexPages: Record<string, string> = {
    "/table/": "noindex",
    ...Object.fromEntries(clientPages.map((path) => [path, "noindex,nofollow"])),
  };
  expect(robots).toEqual(Object.fromEntries(publicPages.map((path) => [path, noindexPages[path] ?? null])));
});

test("only /table/ runs under the status bar and home indicator (viewport-fit=cover)", async ({ request }) => {
  const viewports: Record<string, string | null> = {};
  for (const path of publicPages) {
    const html = await (await request.get(path)).text();
    viewports[path] = html.match(/<meta name="viewport" content="([^"]*)"/)?.[1] ?? null;
  }

  const plain = "width=device-width, initial-scale=1";
  expect(viewports).toEqual(
    Object.fromEntries(publicPages.map((path) => [path, path === "/table/" ? `${plain}, viewport-fit=cover` : plain])),
  );
});

test("no page links to the hidden /table/ page", async ({ page }) => {
  const links: string[] = [];
  for (const path of publicPages.filter((path) => path !== "/table/")) {
    await openPage(page, path, { waitUntil: "load" });
    for (const url of await internalResourceUrls(page)) {
      const linkedPath = new URL(url).pathname;
      if (linkedPath.startsWith("/table")) links.push(`${path} -> ${linkedPath}`);
    }
  }
  expect(links).toEqual([]);
});

for (const width of [1024, 1280, 1440]) {
  test(`at ${width}px the header menu fits on one line with its Impressum link in view`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of layoutPages) {
      await openPage(page, path, { waitUntil: "load" });
      const menuItems = await page.locator("header .main-menu > li").evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().top),
      );

      expect(new Set(menuItems).size, path).toBe(1);
      await expect(page.locator("header").getByRole("link", { name: "Impressum", exact: true }), path).toBeInViewport();
    }
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const path of layoutPages) {
    test(`${path} reaches the Impressum from the menu`, async ({ page }) => {
      await openPage(page, path, { waitUntil: "load" });
      const impressum = page.locator("header").getByRole("link", { name: "Impressum", exact: true });
      await expect(impressum).toBeHidden();

      await page.locator("header").getByRole("button", { name: "Menu", exact: true }).click();
      await expect(impressum).toBeInViewport();
      await impressum.click();
      await expect(page).toHaveURL(/\/impressum\.html$/);
    });
  }
});
