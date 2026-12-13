# carrels-photography.github.io

This repository hosts my photography portfolio website, which can be accessed at [www.carrels.photography](https://www.carrels.photography)

## Local preview

GitHub Pages builds the site with Jekyll. To preview it the same way locally you need Ruby with Bundler. macOS's system Ruby is too old, so install Ruby 3.3 (the version GitHub Pages uses) with Homebrew:

```sh
brew install ruby@3.3
export PATH="$(brew --prefix ruby@3.3)/bin:$PATH"   # add to your shell profile
bundle install                                     # installs the GitHub Pages gem bundle
bundle exec jekyll serve                           # preview at http://127.0.0.1:4000
```

`bundle exec jekyll build` writes the site to `_site/` without serving it.

## Tests

The Playwright tests run against the Jekyll-built site, which they build and serve on port 4123 themselves. They need the Ruby setup above plus Node.js:

```sh
npm install
npx playwright install chromium
npm test
```

- `tests/gallery-parity.spec.ts` checks every public gallery against the parity reference `tests/parity/galleries.json`: the ordered photos, each with grid image, full image, width, height and caption. The reference defines each gallery's content; edit it only when you intend to change a gallery.
- `tests/site-pages.spec.ts` checks that every public page responds and that no internal link or image on it returns a 404.
