import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { fakeGalleryApi } from "./fake-gallery-api";
import reference from "./parity/galleries.json";

export const galleryPages = Object.keys(reference).map((slug) => `/${slug}/`);

export const publicPages = ["/", "/impressum.html", "/clients/", "/client-gallery/", ...galleryPages];

function sourceFile(path: string) {
  const relative = path.endsWith("/") ? `${path}index.html` : path;
  return join(__dirname, "..", relative);
}

export function usesSharedLayout(path: string) {
  return readFileSync(sourceFile(path), "utf8").startsWith("---");
}

export const layoutPages = publicPages.filter(usesSharedLayout);

/**
 * Opens a page with JavaScript on and checks that its scripts did not send the visitor elsewhere.
 * Without a gallery link the client gallery sends visitors to /clients/, so it opens from a
 * client's link against the fake gallery API and stays on its password form.
 */
export async function openPage(page: Page, path: string, options?: Parameters<Page["goto"]>[1]) {
  const url = path === "/client-gallery/" ? (await fakeGalleryApi(page)).galleryPath : path;
  const response = await page.goto(url, options);
  expect(new URL(page.url()).pathname, `${path} stays open once its scripts have run`).toBe(path);
  return response;
}
