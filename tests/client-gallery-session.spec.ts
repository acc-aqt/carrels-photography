import { test, expect, type Page } from "@playwright/test";
import { fakeGalleryApi, signIn, type Failure, type FakeGalleryApi } from "./fake-gallery-api";

async function signInAndWaitForGallery(page: Page, api: FakeGalleryApi) {
  await signIn(page, api);
  await expect(page.getByRole("heading", { name: api.title })).toBeVisible();
}

async function expectRetryableError(page: Page) {
  await expect(page.getByRole("alert")).toHaveText("We couldn't load your gallery. Please try again.");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByLabel("Gallery password")).toBeHidden();
  await expect(page.getByText("Loading gallery…")).toBeHidden();
}

const temporaryFailures: [string, Failure][] = [
  ["a server error", 500],
  ["a network failure", "network"],
  ["an invalid response", "invalid-json"],
];

for (const [description, failure] of temporaryFailures) {
  test(`${description} keeps the client signed in and offers a retry`, async ({ page }) => {
    const api = await fakeGalleryApi(page);
    await signInAndWaitForGallery(page, api);

    api.failNextGalleryRequests(failure);
    await page.reload();

    await expectRetryableError(page);
  });
}

test("pressing retry after the service recovers shows the gallery without the password", async ({ page }) => {
  const api = await fakeGalleryApi(page, { images: 3 });
  await signInAndWaitForGallery(page, api);
  api.failNextGalleryRequests(500);
  await page.reload();
  await expectRetryableError(page);

  await page.getByRole("button", { name: "Try again" }).click();

  await expect(page.getByRole("heading", { name: api.title })).toBeVisible();
  await expect(page.getByRole("button", { name: /^View photo-0\d\.jpg$/ })).toHaveCount(3);
  await expect(page.getByRole("alert")).toBeHidden();
  await expect(page.getByLabel("Gallery password")).toBeHidden();
});

test("reloading after a temporary failure reopens the gallery without the password", async ({ page }) => {
  const api = await fakeGalleryApi(page);
  await signInAndWaitForGallery(page, api);
  api.failNextGalleryRequests("network");
  await page.reload();
  await expectRetryableError(page);

  await page.reload();

  await expect(page.getByRole("heading", { name: api.title })).toBeVisible();
  await expect(page.getByRole("button", { name: "View photo-01.jpg" })).toBeVisible();
  await expect(page.getByLabel("Gallery password")).toBeHidden();
});

test("an expired session asks for the password again with an explanation", async ({ page }) => {
  const api = await fakeGalleryApi(page);
  await signInAndWaitForGallery(page, api);

  api.failNextGalleryRequests(401);
  await page.reload();

  await expect(page.getByRole("alert")).toHaveText("Your gallery session expired. Enter the password again.");
  await expect(page.getByLabel("Gallery password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeHidden();

  await page.reload();
  await expect(page.getByLabel("Gallery password")).toBeVisible();
  expect(api.galleryRequestCount).toBe(2);
});

test("a session that expires while scrolling asks for the password again instead of showing broken photos", async ({ page }) => {
  const api = await fakeGalleryApi(page, { images: 200 });
  await signInAndWaitForGallery(page, api);
  await expect(page.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();

  api.imageStatus = 401;
  api.failNextGalleryRequests(401);
  await page.getByRole("button", { name: "View photo-200.jpg" }).scrollIntoViewIfNeeded();

  await expect(page.getByRole("alert")).toHaveText("Your gallery session expired. Enter the password again.");
  await expect(page.getByLabel("Gallery password")).toBeVisible();
  await expect(page.getByRole("img", { name: "photo-200.jpg" })).toBeHidden();
});

test("many photos failing at once check the session only once", async ({ page }) => {
  const api = await fakeGalleryApi(page, { images: 200 });
  await signInAndWaitForGallery(page, api);
  await expect(page.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();

  api.imageStatus = 401;
  api.failNextGalleryRequests(401);
  await page.getByRole("button", { name: "View photo-200.jpg" }).scrollIntoViewIfNeeded();

  await expect(page.getByLabel("Gallery password")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(new Set(api.requestedImages()).size).toBeGreaterThan(10);
  expect(api.galleryRequestCount).toBe(2);
});

test("a photo that fails to load does not sign the client out while the session is still valid", async ({ page }) => {
  const api = await fakeGalleryApi(page, { images: 3 });
  api.brokenImages = { "photo-02.jpg": 404 };

  await signInAndWaitForGallery(page, api);

  await expect.poll(() => api.galleryRequestCount).toBe(2);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
  await expect(page.getByLabel("Gallery password")).toBeHidden();
  await expect(page.getByRole("alert")).toBeHidden();
});

test("a session that expires mid-visit leaves only the password form, like opening an expired link", async ({ page }) => {
  const api = await fakeGalleryApi(page, { images: 200, hasHighResArchive: true });
  await signInAndWaitForGallery(page, api);
  await expect(page.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
  await page.getByRole("button", { name: "View photo-01.jpg" }).click();
  await expect(page.getByRole("dialog", { name: "Photo viewer" })).toBeVisible();

  api.imageStatus = 401;
  api.failNextGalleryRequests(401);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

  await expect(page.getByRole("alert")).toHaveText("Your gallery session expired. Enter the password again.");
  await expect(page.getByLabel("Gallery password")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Photo viewer" })).toBeHidden();
  await expect(page.getByRole("heading", { name: api.title })).toBeHidden();
  await expect(page.getByText("200 photographs")).toBeHidden();
  await expect(page.getByRole("link", { name: /Download all/ })).toHaveCount(0);
  await expect(page.locator("a[href*='token=']")).toHaveCount(0);
});
