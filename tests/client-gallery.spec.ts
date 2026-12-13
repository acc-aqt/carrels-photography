import { test, expect } from "@playwright/test";
import { fakeGalleryApi, signIn } from "./fake-gallery-api";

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
