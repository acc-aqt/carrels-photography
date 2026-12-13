import type { Page, Route } from "@playwright/test";

export const API_ORIGIN = "http://localhost:10000";

export type FakeImage = {
  name: string;
  width: number;
  height: number;
  url: string;
  thumb: string;
};

export type FakeImageInput = Partial<FakeImage> & Pick<FakeImage, "name">;

/** How one gallery or login request should fail instead of answering normally. */
export type Failure = number | "network" | "invalid-json";

export type ImageRequest = { url: string; name: string; size: "full" | "thumb"; token: string | null };

export type FakeGalleryOptions = {
  slug?: string;
  password?: string;
  title?: string;
  /** A number makes that many landscape photos; a list sets each photo's fields. */
  images?: number | FakeImageInput[];
  hasHighResArchive?: boolean;
  /** Extra fields merged into the gallery response, e.g. to drop or rename one. */
  galleryResponse?: Record<string, unknown>;
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function fakeImage(index: number, overrides: Partial<FakeImage> = {}, slug = "test-gallery"): FakeImage {
  const name = overrides.name ?? `photo-${String(index + 1).padStart(2, "0")}.jpg`;
  return {
    name,
    width: 1500,
    height: 1000,
    url: `${API_ORIGIN}/images/${slug}/${name}`,
    thumb: `${API_ORIGIN}/thumbs/${slug}/${name}`,
    ...overrides,
  };
}

function buildImages(images: FakeGalleryOptions["images"], slug: string): FakeImage[] {
  if (typeof images === "number") return Array.from({ length: images }, (_, index) => fakeImage(index, {}, slug));
  return (images ?? []).map((image, index) => fakeImage(index, image, slug));
}

function svgOfSize(width: number, height: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#888"/></svg>`;
}

/**
 * Replaces the client gallery API with an in-browser fake for one page.
 * Login, gallery data and image files are served from `API_ORIGIN`; download
 * endpoints are not served (tests only check where the links point).
 */
export class FakeGalleryApi {
  readonly slug: string;
  readonly password: string;
  readonly token: string;
  title: string;
  images: FakeImage[];
  hasHighResArchive: boolean;
  galleryResponse: Record<string, unknown>;
  /** Every image file the page requested, in order. */
  readonly imageRequests: ImageRequest[] = [];
  galleryRequestCount = 0;
  loginRequestCount = 0;
  /** When set, every image request gets this status instead of the image. */
  imageStatus: number | null = null;
  /** Image files (by name) that get this status instead of the image, e.g. `{ "photo-02.jpg": 404 }`. */
  brokenImages: Record<string, number> = {};
  /** When true, image requests are recorded but never answered, so no photo finishes loading. */
  holdImages = false;

  private galleryFailures: Failure[] = [];
  private loginFailures: Failure[] = [];

  constructor(options: FakeGalleryOptions = {}) {
    this.slug = options.slug ?? "test-gallery";
    this.password = options.password ?? "correct horse";
    this.token = `token-for-${this.slug}`;
    this.title = options.title ?? "Anna & Ben's wedding";
    this.images = buildImages(options.images ?? 3, this.slug);
    this.hasHighResArchive = options.hasHighResArchive ?? false;
    this.galleryResponse = options.galleryResponse ?? {};
  }

  get galleryPath() {
    return `/client-gallery/?slug=${encodeURIComponent(this.slug)}`;
  }

  /** The next gallery requests fail in the given ways, one per request, then answer normally. */
  failNextGalleryRequests(...failures: Failure[]) {
    this.galleryFailures.push(...failures);
  }

  failNextLoginRequests(...failures: Failure[]) {
    this.loginFailures.push(...failures);
  }

  requestedImages(size?: ImageRequest["size"]) {
    return this.imageRequests.filter((request) => !size || request.size === size).map((request) => request.name);
  }

  async install(page: Page) {
    await page.route(`${API_ORIGIN}/**`, (route) => this.handle(route));
    return this;
  }

  private async handle(route: Route) {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS_HEADERS });

    const url = new URL(request.url());
    const [kind, slug, name] = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);

    if (kind === "login" && request.method() === "POST") return this.login(route, slug);
    if (kind === "api" && slug === "gallery") return this.gallery(route, name, request.headers().authorization);
    if ((kind === "images" || kind === "thumbs") && name) return this.image(route, url, kind, name);
    return route.fulfill({ status: 404, headers: CORS_HEADERS, json: { error: "Not found" } });
  }

  private async fail(route: Route, failure: Failure) {
    if (failure === "network") return route.abort("failed");
    if (failure === "invalid-json") return route.fulfill({ status: 200, headers: CORS_HEADERS, body: "<html>not json" });
    return route.fulfill({ status: failure, headers: CORS_HEADERS, json: { error: `Fake API error ${failure}` } });
  }

  private async login(route: Route, slug: string) {
    this.loginRequestCount += 1;
    const failure = this.loginFailures.shift();
    if (failure !== undefined) return this.fail(route, failure);
    const { password } = route.request().postDataJSON() ?? {};
    if (slug !== this.slug || password !== this.password) {
      return route.fulfill({ status: 401, headers: CORS_HEADERS, json: { error: "Wrong gallery name or password." } });
    }
    return route.fulfill({ headers: CORS_HEADERS, json: { token: this.token } });
  }

  private async gallery(route: Route, slug: string, authorization: string | undefined) {
    this.galleryRequestCount += 1;
    const failure = this.galleryFailures.shift();
    if (failure !== undefined) return this.fail(route, failure);
    if (slug !== this.slug || authorization !== `Bearer ${this.token}`) {
      return route.fulfill({ status: 401, headers: CORS_HEADERS, json: { error: "Session expired." } });
    }
    return route.fulfill({
      headers: CORS_HEADERS,
      json: {
        title: this.title,
        hasHighResArchive: this.hasHighResArchive,
        images: this.images,
        ...this.galleryResponse,
      },
    });
  }

  private async image(route: Route, url: URL, kind: string, name: string) {
    const size = kind === "thumbs" ? "thumb" : "full";
    this.imageRequests.push({ url: url.href, name, size, token: url.searchParams.get("token") });
    if (this.holdImages) return;
    const status = this.brokenImages[name] ?? this.imageStatus;
    if (status !== null) return route.fulfill({ status, headers: CORS_HEADERS });
    const image = this.images.find((candidate) => candidate.name === name);
    const [fullWidth, fullHeight] = [image?.width ?? 1500, image?.height ?? 1000];
    const [width, height] = size === "thumb" ? [300, Math.round((300 * fullHeight) / fullWidth)] : [fullWidth, fullHeight];
    return route.fulfill({
      headers: { ...CORS_HEADERS, "Content-Type": "image/svg+xml" },
      body: svgOfSize(width, height),
    });
  }
}

export async function fakeGalleryApi(page: Page, options: FakeGalleryOptions = {}) {
  return new FakeGalleryApi(options).install(page);
}

/** Opens the gallery page from the client's link and enters the password. */
export async function signIn(page: Page, api: FakeGalleryApi, password = api.password) {
  await page.goto(api.galleryPath);
  await page.getByLabel("Gallery password").fill(password);
  await page.getByRole("button", { name: "Open gallery" }).click();
}
