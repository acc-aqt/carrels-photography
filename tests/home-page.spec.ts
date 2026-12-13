import { test, expect } from "@playwright/test";
import portfolio from "../_data/portfolio.json";

const carouselAsBeforeJekyll = [
  { gallery: "/analog/", cover: "/analog/images/L1044063-3_med.jpg" },
  { gallery: "/peru/", cover: "/peru/images/L1012145-Bearbeitet-4_med.jpg" },
  { gallery: "/eastern_adriatic/", cover: "/eastern_adriatic/images/L1002335-Bearbeitet_med.jpg" },
  { gallery: "/lisbon/", cover: "/lisbon/images/DSC3308-Bearbeitet_med.jpg" },
  { gallery: "/nepal/", cover: "/nepal/images/DSC0113-Bearbeitet-2_med.jpg" },
  { gallery: "/newyork/", cover: "/newyork/images/DSC7977_med.jpg" },
  { gallery: "/norway-skitouring/", cover: "/norway-skitouring/images/DSC1932-Bearbeitet-2-3_med.jpg" },
  { gallery: "/jordan/", cover: "/jordan/images/DSC7979-Bearbeitet-7_med.jpg" },
];

test.describe("home page as served (JavaScript disabled)", () => {
  test.use({ javaScriptEnabled: false });

  test("the carousel shows the same galleries and covers in the same order as before", async ({ page }) => {
    await page.goto("/");

    const galleryLinks = await page.getByRole("link", { name: "view gallery" }).evaluateAll((links) =>
      links.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
    );
    const covers = await page.locator("body > :not(header) img").evaluateAll((images) =>
      images.map((image) => decodeURI(new URL((image as HTMLImageElement).src).pathname)),
    );
    const slides = galleryLinks.map((gallery, i) => ({ gallery, cover: covers[i] }));

    expect(covers).toHaveLength(galleryLinks.length);
    expect(slides).toEqual(carouselAsBeforeJekyll);
  });

  test("the carousel headings are the same as before, including the Norway line break", async ({ page }) => {
    await page.goto("/");

    const headings = await page.locator(".images-carousel h2").evaluateAll((headings) =>
      headings.map((heading) =>
        [...heading.childNodes].map((node) => (node.nodeName === "BR" ? "\n" : node.textContent)).join(""),
      ),
    );

    expect(headings).toEqual([
      "Analog",
      "Peru '25",
      "Eastern Adriatic '25",
      "Lisbon '25",
      "Nepal '24",
      "New York '24",
      "Skitouring Norway\n'23 & '24",
      "Jordan '22",
    ]);
  });

  test("has the shared header with the portfolio menu and the footer", async ({ page }) => {
    await page.goto("/");

    const portfolioButton = page.getByRole("button", { name: "Portfolio" });
    const menuLinks = page.locator("header li", { has: portfolioButton }).getByRole("link", { includeHidden: true });
    const menuGalleries = portfolio.galleries.filter((gallery) => gallery.menu);
    expect(await menuLinks.allTextContents()).toEqual(menuGalleries.map((gallery) => gallery.name));
    await expect(page.locator("header").getByRole("link", { name: "Clients", exact: true, includeHidden: true })).toHaveCount(1);

    const footer = page.locator("footer");
    await expect(footer).toContainText(`© ${new Date().getFullYear()} Alexander Carrels`);
    await expect(footer.locator("script")).toHaveCount(0);
  });

  test("has its own title and description", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle("carrels.photography");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /photography by Alexander Carrels/);
  });
});

test.describe("home page in the browser", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the carousel's next button brings later galleries into view", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    const galleryLinks = page.getByRole("link", { name: "view gallery" });
    const lastGallery = galleryLinks.last();
    await expect(galleryLinks.first()).toBeInViewport();
    await expect(lastGallery).not.toBeInViewport();

    for (let i = 0; i < carouselAsBeforeJekyll.length; i++) {
      await page.locator(".images-carousel .swiper-button-next").click({ force: true });
    }

    await expect(lastGallery).toBeInViewport();
    await expect(galleryLinks.first()).not.toBeInViewport();
  });

  test("the portfolio menu opens from the header", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    await page.getByRole("button", { name: "Portfolio" }).click();

    await expect(page.locator("header").getByRole("link", { name: "Analog", exact: true })).toBeVisible();
  });
});

test.describe("home page on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the galleries are stacked and reached by scrolling", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    const lastGallery = page.getByRole("link", { name: "view gallery" }).last();
    await expect(lastGallery).not.toBeInViewport();

    await lastGallery.scrollIntoViewIfNeeded();
    await expect(lastGallery).toBeInViewport();
  });
});
