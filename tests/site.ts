import { readFileSync } from "node:fs";
import { join } from "node:path";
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
