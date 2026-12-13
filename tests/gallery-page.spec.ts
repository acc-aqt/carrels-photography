import { test, expect, type Page } from "@playwright/test";
import portfolio from "../_data/portfolio.json";
import parityReference from "./parity/galleries.json";

const convertedGalleries = Object.keys(parityReference);

const galleryHeadings: Record<string, { title: string; description: string }> = {
  analog: { title: "Selected frames on film", description: "35mm and medium format" },
  munich: { title: "Glimpses from home", description: "A personal collection of views from my hometown" },
  others: {
    title: "Visual loose ends",
    description: "including fragments from personal projects, client work, and elsewhere",
  },
};

const parity = parityReference as Record<string, { grid: string }[]>;

const menuGalleries = portfolio.galleries.filter((gallery) => gallery.menu);

function portfolioMenuLinks(page: Page) {
  const portfolioButton = page.getByRole("button", { name: "Portfolio" });
  return page.locator("header li", { has: portfolioButton }).getByRole("link", { includeHidden: true });
}

async function linkPaths(links: ReturnType<Page["getByRole"]>) {
  return links.evaluateAll((elements) =>
    elements.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
  );
}

for (const slug of convertedGalleries) {
  test.describe(`/${slug}/ as served (JavaScript disabled)`, () => {
    test.use({ javaScriptEnabled: false });

    test("has the portfolio menu in data-file order and the Clients link", async ({ page }) => {
      await page.goto(`/${slug}/`);

      const menuLinks = portfolioMenuLinks(page);
      expect(await linkPaths(menuLinks)).toEqual(menuGalleries.map((gallery) => `/${gallery.slug}/`));
      expect(await menuLinks.allTextContents()).toEqual(menuGalleries.map((gallery) => gallery.name));

      const clientsLink = page.locator("header").getByRole("link", { name: "Clients", exact: true, includeHidden: true });
      await expect(clientsLink).toHaveCount(1);
      expect(new URL((await clientsLink.getAttribute("href"))!, page.url()).pathname).toBe("/clients/");
    });

    test("shows the same gallery heading as before the migration", async ({ page }) => {
      await page.goto(`/${slug}/`);
      const main = page.locator("body > :not(header):not(footer)");
      const heading = galleryHeadings[slug];

      if (heading) {
        await expect(main.getByRole("heading", { level: 1 })).toHaveText(heading.title);
        await expect(main.getByText(heading.description, { exact: true })).toBeVisible();
      } else {
        await expect(main.getByRole("heading")).toHaveCount(0);
      }
    });

    test("shows the current year in the footer without a script", async ({ page }) => {
      await page.goto(`/${slug}/`);
      const footer = page.locator("footer");
      await expect(footer).toContainText(`© ${new Date().getFullYear()} Alexander Carrels`);
      await expect(footer.locator("script")).toHaveCount(0);
    });
  });

  test.describe(`/${slug}/ in the browser`, () => {
    test("keeps a single portfolio menu and Clients link once scripts have run", async ({ page }) => {
      await page.goto(`/${slug}/`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Portfolio" }).click();

      await expect(portfolioMenuLinks(page)).toHaveCount(menuGalleries.length);
      expect(await linkPaths(portfolioMenuLinks(page))).toEqual(menuGalleries.map((gallery) => `/${gallery.slug}/`));
      await expect(page.locator("header").getByRole("link", { name: "Clients", exact: true })).toHaveCount(1);
    });

    test("opens a photo's full-size image in the lightbox", async ({ page }) => {
      await page.goto(`/${slug}/`, { waitUntil: "load" });
      const firstPhotoLink = page.locator("main, .main-section").getByRole("link").first();
      const fullImage = new URL((await firstPhotoLink.getAttribute("href"))!, page.url()).pathname;

      await firstPhotoLink.click();

      const lightboxImage = page.locator(".vbox-overlay img");
      await expect(lightboxImage).toBeVisible();
      expect(decodeURI(new URL((await lightboxImage.getAttribute("src"))!, page.url()).pathname)).toBe(
        decodeURI(fullImage),
      );
    });

    test("loads grid images lazily as the visitor scrolls", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const requestedImages: string[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "image") requestedImages.push(decodeURI(new URL(request.url()).pathname));
      });
      const firstPhoto = parity[slug][0].grid;
      const lastPhoto = parity[slug].at(-1)!.grid;

      await page.goto(`/${slug}/`, { waitUntil: "networkidle" });
      expect(requestedImages).toContain(firstPhoto);
      expect(requestedImages).not.toContain(lastPhoto);

      await page.locator(".main-section img").last().scrollIntoViewIfNeeded();
      await expect.poll(() => requestedImages).toContain(lastPhoto);
    });

    test("hides the header when scrolling down and shows it when scrolling up", async ({ page }) => {
      await page.goto(`/${slug}/`, { waitUntil: "load" });
      const logo = page.locator("header").getByRole("link").first();
      await expect(logo).toBeInViewport();

      await page.mouse.wheel(0, 600);
      await expect(logo).not.toBeInViewport();

      await page.mouse.wheel(0, -300);
      await expect(logo).toBeInViewport();
    });
  });

  test.describe(`/${slug}/ on a phone`, () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("the menu button opens and closes the menu", async ({ page }) => {
      await page.goto(`/${slug}/`, { waitUntil: "load" });
      const homeLink = page.locator("header").getByRole("link", { name: "Home", exact: true });
      const menuButton = page.locator("header .menu-nav-icon");
      await expect(homeLink).toBeHidden();

      await menuButton.click();
      await expect(homeLink).toBeVisible();

      await menuButton.click();
      await expect(homeLink).toBeHidden();
    });
  });
}
