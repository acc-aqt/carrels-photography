import { test, expect } from "@playwright/test";
import { API_ORIGIN, fakeGalleryApi, signIn } from "./fake-gallery-api";

test("a client who enters the right password sees the gallery title and photos", async ({ page }) => {
  const api = await fakeGalleryApi(page, { title: "Anna & Ben's wedding", images: 3 });

  await signIn(page, api);

  await expect(page.getByRole("heading", { name: "Anna & Ben's wedding" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^View photo-0\d\.jpg$/ })).toHaveCount(3);
  await expect(page.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
});

test("a client who enters a wrong password sees the error message from the gallery service", async ({ page }) => {
  const api = await fakeGalleryApi(page);

  await signIn(page, api, "wrong password");

  await expect(page.getByRole("alert")).toHaveText("Wrong gallery name or password.");
  await expect(page.getByLabel("Gallery password")).toBeVisible();
});

test("reloading the page in the same session reopens the gallery without the password", async ({ page }) => {
  const api = await fakeGalleryApi(page, { title: "Anna & Ben's wedding" });
  await signIn(page, api);
  await expect(page.getByRole("heading", { name: "Anna & Ben's wedding" })).toBeVisible();

  await page.reload();

  await expect(page.getByRole("heading", { name: "Anna & Ben's wedding" })).toBeVisible();
  await expect(page.getByRole("button", { name: "View photo-01.jpg" })).toBeVisible();
  await expect(page.getByLabel("Gallery password")).toBeHidden();
});

test.describe("the photo viewer", () => {
  test.beforeEach(async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3 });
    await signIn(page, api);
    await page.getByRole("button", { name: "View photo-01.jpg" }).click();
  });

  test("moves between photos with its buttons and wraps from the last photo to the first", async ({ page }) => {
    const viewer = page.getByRole("dialog", { name: "Photo viewer" });
    await expect(viewer.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
    await expect(viewer).toContainText("1 / 3");

    await viewer.getByRole("button", { name: "Next photo" }).click();
    await expect(viewer.getByRole("img", { name: "photo-02.jpg" })).toBeVisible();
    await expect(viewer).toContainText("2 / 3");

    await viewer.getByRole("button", { name: "Next photo" }).click();
    await viewer.getByRole("button", { name: "Next photo" }).click();
    await expect(viewer.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
    await expect(viewer).toContainText("1 / 3");

    await viewer.getByRole("button", { name: "Previous photo" }).click();
    await expect(viewer.getByRole("img", { name: "photo-03.jpg" })).toBeVisible();
    await expect(viewer).toContainText("3 / 3");
  });

  test("moves between photos with the arrow keys", async ({ page }) => {
    const viewer = page.getByRole("dialog", { name: "Photo viewer" });
    await expect(viewer).toContainText("1 / 3");

    await page.keyboard.press("ArrowRight");
    await expect(viewer.getByRole("img", { name: "photo-02.jpg" })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(viewer.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(viewer.getByRole("img", { name: "photo-03.jpg" })).toBeVisible();
    await expect(viewer).toContainText("3 / 3");
  });

  test("closes with Escape", async ({ page }) => {
    const viewer = page.getByRole("dialog", { name: "Photo viewer" });
    await expect(viewer).toBeVisible();

    await page.keyboard.press("Escape");

    await expect(viewer).toBeHidden();
  });

  test("closes with a click on the backdrop", async ({ page }) => {
    const viewer = page.getByRole("dialog", { name: "Photo viewer" });
    await expect(viewer).toBeVisible();

    await page.mouse.click(5, 5);

    await expect(viewer).toBeHidden();
  });

  test("closes with its close button", async ({ page }) => {
    const viewer = page.getByRole("dialog", { name: "Photo viewer" });

    await viewer.getByRole("button", { name: "Close" }).click();

    await expect(viewer).toBeHidden();
  });
});

test.describe("downloading a single photo from the viewer", () => {
  const downloadAddress = (name: string) =>
    `http://localhost:10000/download/test-gallery/${name}?token=token-for-test-gallery`;

  test.beforeEach(async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3 });
    await signIn(page, api);
    await page.getByRole("button", { name: "View photo-01.jpg" }).click();
  });

  test("the viewer links to the download address of the photo being viewed", async ({ page }) => {
    const viewer = page.getByRole("dialog", { name: "Photo viewer" });

    await expect(viewer.getByRole("link", { name: "Download this photo" })).toHaveAttribute(
      "href",
      downloadAddress("photo-01.jpg"),
    );
  });

  test("the download address follows the viewer to the next and previous photo", async ({ page }) => {
    const viewer = page.getByRole("dialog", { name: "Photo viewer" });
    const download = viewer.getByRole("link", { name: "Download this photo" });

    await viewer.getByRole("button", { name: "Next photo" }).click();
    await expect(download).toHaveAttribute("href", downloadAddress("photo-02.jpg"));

    await page.keyboard.press("ArrowRight");
    await expect(download).toHaveAttribute("href", downloadAddress("photo-03.jpg"));

    await viewer.getByRole("button", { name: "Previous photo" }).click();
    await viewer.getByRole("button", { name: "Previous photo" }).click();
    await expect(download).toHaveAttribute("href", downloadAddress("photo-01.jpg"));

    await page.keyboard.press("ArrowLeft");
    await expect(download).toHaveAttribute("href", downloadAddress("photo-03.jpg"));
  });

  test("the download link can be reached with the keyboard", async ({ page }) => {
    const download = page.getByRole("dialog", { name: "Photo viewer" }).getByRole("link", { name: "Download this photo" });

    for (let presses = 0; presses < 5 && !(await download.evaluate((link) => link === document.activeElement)); presses++) {
      await page.keyboard.press("Tab");
    }

    await expect(download).toBeFocused();
  });
});

test.describe("the gallery link", () => {
  test("a client who enters a valid gallery name and password on the entry page is taken to the gallery", async ({ page }) => {
    const api = await fakeGalleryApi(page, { slug: "wedding-2026", title: "Anna & Ben's wedding" });
    await page.goto("/clients/");

    await page.getByLabel("Gallery name").fill("wedding-2026");
    await page.getByLabel("Password").fill(api.password);
    await page.getByRole("button", { name: "Open gallery" }).click();

    await expect(page).toHaveURL(/\/client-gallery\/\?slug=wedding-2026$/);
    await expect(page.getByRole("heading", { name: "Anna & Ben's wedding" })).toBeVisible();
  });

  for (const name of ["-wedding", "wedding_2026", `a${"b".repeat(63)}`]) {
    test(`the entry page rejects "${name.slice(0, 20)}" as a gallery name`, async ({ page }) => {
      const api = await fakeGalleryApi(page);
      await page.goto("/clients/");

      await page.getByLabel("Gallery name").fill(name);
      await page.getByLabel("Password").fill(api.password);
      await page.getByRole("button", { name: "Open gallery" }).click();

      await expect(page.getByRole("alert")).toHaveText("Enter a valid gallery link or job name.");
      await expect(page).toHaveURL(/\/clients\/$/);
      expect(api.loginRequestCount).toBe(0);
    });
  }

  test("the entry page treats a gallery name in capitals as the lowercase name", async ({ page }) => {
    const api = await fakeGalleryApi(page, { slug: "wedding-2026", title: "Anna & Ben's wedding" });
    await page.goto("/clients/");

    await page.getByLabel("Gallery name").fill("Wedding-2026");
    await page.getByLabel("Password").fill(api.password);
    await page.getByRole("button", { name: "Open gallery" }).click();

    await expect(page).toHaveURL(/\/client-gallery\/\?slug=wedding-2026$/);
    await expect(page.getByRole("heading", { name: "Anna & Ben's wedding" })).toBeVisible();
  });

  test(`the entry page accepts a 63-character gallery name`, async ({ page }) => {
    const slug = `a${"b".repeat(62)}`;
    const api = await fakeGalleryApi(page, { slug, title: "Long name" });
    await page.goto("/clients/");

    await page.getByLabel("Gallery name").fill(slug);
    await page.getByLabel("Password").fill(api.password);
    await page.getByRole("button", { name: "Open gallery" }).click();

    await expect(page.getByRole("heading", { name: "Long name" })).toBeVisible();
  });

  test("the gallery page with no gallery link sends the visitor to the entry page", async ({ page }) => {
    await fakeGalleryApi(page);

    await page.goto("/client-gallery/");

    await expect(page).toHaveURL(/\/clients\/$/);
    await expect(page.getByLabel("Gallery name")).toBeVisible();
  });

  test("the gallery page with an invalid gallery link sends the visitor to the entry page", async ({ page }) => {
    const api = await fakeGalleryApi(page, { slug: "wedding_2026" });

    await page.goto(api.galleryPath);

    await expect(page).toHaveURL(/\/clients\/$/);
    await expect(page.getByLabel("Gallery name")).toBeVisible();
    expect(api.galleryRequestCount).toBe(0);
  });
});

test.describe("an empty gallery", () => {
  test("shows its title and the no-photographs message under the simplified header", async ({ page }) => {
    const api = await fakeGalleryApi(page, { title: "Anna & Ben's wedding", images: 0 });

    await signIn(page, api);

    await expect(page.getByRole("heading", { name: "Anna & Ben's wedding" })).toBeVisible();
    await expect(page.getByText("This gallery has no photographs yet.")).toBeVisible();
    await expect(page.getByText("Private client gallery")).toBeHidden();
    await expect(page.getByText("0 photographs")).toBeHidden();
  });

  test("hides both download-all buttons, even when the service reports a high-res archive", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 0, hasHighResArchive: true });

    await signIn(page, api);

    await expect(page.getByText("This gallery has no photographs yet.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Download all/ })).toHaveCount(0);
  });
});

test.describe("the download-all buttons", () => {
  test("a gallery with photos offers the low-res download but not the high-res one without an archive", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3, hasHighResArchive: false });

    await signIn(page, api);

    await expect(page.getByRole("link", { name: "Download all (low-res)" })).toHaveAttribute(
      "href",
      `${API_ORIGIN}/download-all/${api.slug}?token=${api.token}`,
    );
    await expect(page.getByRole("link", { name: "Download all (high-res)" })).toHaveCount(0);
  });

  test("a gallery with a high-res archive offers both downloads", async ({ page }) => {
    const api = await fakeGalleryApi(page, { images: 3, hasHighResArchive: true });

    await signIn(page, api);

    await expect(page.getByRole("link", { name: "Download all (low-res)" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download all (high-res)" })).toHaveAttribute(
      "href",
      `${API_ORIGIN}/download-highres/${api.slug}?token=${api.token}`,
    );
  });
});
