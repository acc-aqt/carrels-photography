import { test, expect } from "@playwright/test";
import { fakeGalleryApi, signIn } from "./fake-gallery-api";

test("a client who enters the right password sees the gallery title and photos", async ({ page }) => {
  const api = await fakeGalleryApi(page, { title: "Anna & Ben's wedding", images: 3 });

  await signIn(page, api);

  await expect(page.getByRole("heading", { name: "Anna & Ben's wedding" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^View photo-0\d\.jpg$/ })).toHaveCount(3);
  await expect(page.getByRole("img", { name: "photo-01.jpg" })).toBeVisible();
});
