import { test, expect } from "@playwright/test";
import { API_ORIGIN, fakeGalleryApi, signIn } from "./fake-gallery-api";

const LARGE_GALLERY = 400;

test("a large gallery first loads only the photos near the screen, and more as the client scrolls", async ({ page }) => {
  const api = await fakeGalleryApi(page, { images: LARGE_GALLERY });

  await signIn(page, api);
  await expect(page.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
  await page.waitForLoadState("networkidle");

  const firstLoad = new Set(api.requestedImages());
  expect(firstLoad).toContain("photo-01.jpg");
  expect(firstLoad.size).toBeLessThan(LARGE_GALLERY / 2);
  expect(firstLoad).not.toContain("photo-400.jpg");

  await page.getByRole("button", { name: "View photo-400.jpg" }).scrollIntoViewIfNeeded();

  await expect.poll(() => api.requestedImages()).toContain("photo-400.jpg");
});

test("the gallery requests no placeholder image", async ({ page }) => {
  const api = await fakeGalleryApi(page, { images: 20 });
  const siteImages: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "image" && !request.url().startsWith(API_ORIGIN)) siteImages.push(request.url());
  });

  await signIn(page, api);
  await expect(page.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
  await page.waitForLoadState("networkidle");

  expect(siteImages.filter((url) => !url.endsWith("/logos/logo.png"))).toEqual([]);
});

test("photos keep the proportions from the gallery service before their images load", async ({ page }) => {
  const api = await fakeGalleryApi(page, {
    images: [
      { name: "landscape.jpg", width: 1500, height: 1000 },
      { name: "portrait.jpg", width: 1000, height: 1500 },
      { name: "panorama.jpg", width: 3000, height: 1000 },
    ],
  });
  api.holdImages = true;

  await signIn(page, api);
  await expect.poll(() => api.requestedImages()).toHaveLength(3);

  for (const [name, proportion] of [["landscape.jpg", 1.5], ["portrait.jpg", 2 / 3], ["panorama.jpg", 3]] as const) {
    const box = await page.getByRole("button", { name: `View ${name}` }).boundingBox();
    expect(box!.width / box!.height, name).toBeCloseTo(proportion, 1);
  }
});

test("every photo appears in a browser without built-in lazy loading", async ({ page }) => {
  await page.addInitScript(() => {
    delete (HTMLImageElement.prototype as { loading?: string }).loading;
  });
  const api = await fakeGalleryApi(page, { images: 30 });

  await signIn(page, api);
  const photos = page.getByRole("button", { name: /^View photo-\d+\.jpg$/ }).getByRole("img");
  await expect(photos).toHaveCount(30);

  for (const image of await photos.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  }
  expect(new Set(api.requestedImages())).toHaveProperty("size", 30);
});

test.describe("image sizes", () => {
  test("grid tiles request only the grid-sized images, with the session token", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3 });

    await signIn(page, api);
    await expect(page.getByRole("button", { name: /^View photo-\d+\.jpg$/ }).getByRole("img")).toHaveCount(3);
    await page.waitForLoadState("networkidle");

    expect(api.requestedImages("thumb").sort()).toEqual(["photo-01.jpg", "photo-02.jpg", "photo-03.jpg"]);
    expect(api.requestedImages("full")).toEqual([]);
    expect(api.imageRequests.map((request) => request.token)).toEqual([api.token, api.token, api.token]);
  });

  test("opening a photo in the viewer requests its full-quality image, with the session token", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3 });

    await signIn(page, api);
    await page.getByRole("button", { name: "View photo-02.jpg" }).click();
    await expect(page.getByRole("dialog", { name: "Photo viewer" }).getByRole("img", { name: "photo-02.jpg" })).toBeVisible();

    expect(api.requestedImages("full")).toEqual(["photo-02.jpg"]);
    expect(api.imageRequests.find((request) => request.size === "full")?.token).toBe(api.token);
  });

  test("a photo without a grid-sized image falls back to its full image in the grid", async ({ page }) => {
    const api = await fakeGalleryApi(page, {
      images: [{ name: "with-thumb.jpg" }, { name: "no-thumb.jpg", thumb: undefined }],
    });

    await signIn(page, api);
    await expect(page.getByRole("button", { name: "View no-thumb.jpg" }).getByRole("img")).toBeVisible();
    await page.waitForLoadState("networkidle");

    expect(api.requestedImages("thumb")).toEqual(["with-thumb.jpg"]);
    expect(api.requestedImages("full")).toEqual(["no-thumb.jpg"]);
  });
});
