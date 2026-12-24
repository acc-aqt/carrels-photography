import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { fakeGalleryApi } from "./fake-gallery-api";
import portfolio from "../_data/portfolio.json";

export type Photo = {
  full: string;
  grid: string;
  thumb?: string;
  width: number;
  height: number;
  title: string;
  date?: string;
  alt: string;
  film?: string;
  format?: string;
  table?: boolean;
};

const photoListsDir = join(__dirname, "..", "_data", "photos");

/** Each public gallery's photo list (`_data/photos/<slug>.json`), keyed by slug. */
export const photoLists: Record<string, Photo[]> = Object.fromEntries(
  readdirSync(photoListsDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => [basename(file, ".json"), JSON.parse(readFileSync(join(photoListsDir, file), "utf8"))]),
);

/** A photo's caption: its title, date and film, whichever it has. */
export function captionOf(photo: Photo) {
  const film = photo.film && `${photo.film} (${photo.format ?? "35mm"})`;
  return [photo.title, photo.date && writtenDate(photo.date), film].filter(Boolean).join(" | ");
}

function writtenDate(date: string) {
  const [, month, day] = date.split("-");
  return new Date(`${date}T00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: month && "long",
    day: day && "numeric",
  } as Intl.DateTimeFormatOptions);
}

/** The `layout` in a gallery's front matter (`<slug>/index.html`). */
export function galleryLayout(slug: string) {
  const frontMatter = readFileSync(join(__dirname, "..", slug, "index.html"), "utf8");
  return frontMatter.match(/^layout:\s*(\S+)/m)?.[1];
}

/**
 * A gallery's photos in the order the page shows them: list order for the grid, sheet order for the
 * film strip (one roll per film and format in order of first appearance, list order within a roll).
 */
export function displayOrder(slug: string) {
  const photos = photoLists[slug];
  if (galleryLayout(slug) !== "film-strip") return photos;
  const rolls = new Map<string, Photo[]>();
  for (const photo of photos) {
    const roll = `${photo.film ?? ""}|${photo.format ?? "35mm"}`;
    rolls.set(roll, [...(rolls.get(roll) ?? []), photo]);
  }
  return [...rolls.values()].flat();
}

export const galleryPages = Object.keys(photoLists).map((slug) => `/${slug}/`);

export const clientPages = ["/clients/", "/client-gallery/"];

/** Every page the site serves. */
export const publicPages = ["/", "/table/", "/impressum.html", ...clientPages, ...galleryPages];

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

const menuGalleries = portfolio.galleries.filter((gallery) => gallery.menu);

/**
 * Checks the shared header: the portfolio menu in data-file order, a single Table link, a single Clients link and a
 * single Impressum link (the legal notice must be reachable from every page), and that the page
 * has no footer.
 */
export async function expectSharedHeader(page: Page) {
  const header = page.locator("header");
  const portfolioButton = page.getByRole("button", { name: "Portfolio" });
  const menuLinks = header.locator("li", { has: portfolioButton }).getByRole("link", { includeHidden: true });
  const entries = await menuLinks.evaluateAll((links) =>
    links.map((link) => ({ name: link.textContent, path: new URL((link as HTMLAnchorElement).href).pathname })),
  );
  expect(entries).toEqual(menuGalleries.map((gallery) => ({ name: gallery.name, path: `/${gallery.slug}/` })));

  const clientsLink = header.getByRole("link", { name: "Clients", exact: true, includeHidden: true });
  await expect(clientsLink).toHaveCount(1);
  expect(new URL((await clientsLink.getAttribute("href"))!, page.url()).pathname).toBe("/clients/");

  const tableLink = header.getByRole("link", { name: "Table", exact: true, includeHidden: true });
  await expect(tableLink).toHaveCount(1);
  expect(new URL((await tableLink.getAttribute("href"))!, page.url()).pathname).toBe("/table/");

  const impressumLinks = page.getByRole("link", { name: "Impressum", exact: true, includeHidden: true });
  await expect(impressumLinks).toHaveCount(1);
  await expect(header.getByRole("link", { name: "Impressum", exact: true, includeHidden: true })).toHaveCount(1);
  expect(new URL((await impressumLinks.getAttribute("href"))!, page.url()).pathname).toBe("/impressum.html");
  await expect(impressumLinks).not.toHaveAttribute("target", /./);

  await expect(page.locator("footer")).toHaveCount(0);
}

/** Checks that an element reaches from the header's bottom to the viewport's, and the page has nothing below it. */
export async function expectFillsViewportBelowHeader(page: Page, element: Locator) {
  const view = page.viewportSize()!;
  const header = await page.locator("header").boundingBox();

  expect(await element.boundingBox()).toMatchObject({ y: header!.height, height: view.height - header!.height });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(view.height);
}
