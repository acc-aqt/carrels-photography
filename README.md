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

Set `PORT` to use another port than 4123, for example when another preview server is running (`PORT=4124 npm test`).

- `tests/gallery-photos.spec.ts` checks every public gallery page, with JavaScript disabled, against its photo list `_data/photos/<slug>.json`: the photos in list order (sheet order for a gallery with `layout: film-strip`: roll by roll, see `displayOrder` in `tests/site.ts`), each with grid image, full image, width, height and caption (an empty caption means no `data-title`). It also checks that every photo of a gallery with `layout: film-strip` has a `film` and a `format` of `35mm` or `120`, and that the portfolio menu links exactly the galleries that have a photo list. The galleries come from the photo lists, so a new gallery is covered without editing the test.
- `tests/film-strip.spec.ts` checks the film-strip layout on Analog, and that only Analog uses it:
  - Served HTML (JavaScript disabled): one roll per film stock in order of first appearance, each holding its photos in list order, with the stock and frame numbers restarting at 1 in its edge print, which assistive technology doesn't see. FP4+ and HP5+ rolls are marked black and white, every other roll colour, including the fixture's roll without a stock. Every roll, on Analog and the fixture page, ends in a blank tail without edge print. There is no negative zone. A handwritten note is its frame's accessible description, with `<3` drawn as a heart (fixture notes).
  - Desktop: rolls scroll sideways on their own; 3:2 frames about 180px tall with every portrait photo turned the same way; frames further along a roll load once scrolled into view; scrolled to the end, each roll's last frame lies left of a line 40% from its right edge; film runs under the whole negative zone of every roll, however few frames it holds (fixture rolls, and the CineStill 800T roll 2560px wide); each roll's negative zone covers the right 40% of the strip in view, hidden from assistive technology and ignoring the mouse, and stays put as the roll scrolls; only colour rolls have the orange layer; the lightbox shows photos upright, with next following the sheet order; each handwritten note on the fixture sits below or above the strip by its own frame, alternating and following `note_side`, in plain view and outside the negative zone.
  - Phone (390×844): while a roll fills the lower part of the screen, its negative zone covers the lower 40% of the screen across the roll, hidden from assistive technology and ignoring taps; scrolled anywhere down the page, the zone stays inside its own roll, never over the gaps between rolls; tapping a frame inside the zone opens the positive photo upright, with next following the sheet order; rolls run vertically about 60% of the screen wide, stacked down the page with no horizontal scroll; landscape photos are turned sideways the same way as portrait photos on a desktop and portrait photos stand upright; edge print runs down the long sides; scrolled to the bottom, the last frame of the last roll lies above a line 40% from the bottom of the screen; frames further down the page load once scrolled into view; the lightbox is still upright and in sheet order; each handwritten note (fixture and Analog) sits left or right of the strip by its own frame, in plain view on the screen and outside the negative zone.
  - 120 and crops: the HP5+ photos form their own 120 roll with square frames, a wider rebate, no sprocket holes and every photo upright (on a phone too); the square and 1.67:1 crops show whole inside a 3:2 cell on black. Cases Analog doesn't have (photos without `film` or `format`, portrait and landscape photos on 120) use the test-only page `film-strip-fixture/index.html`, whose photo list is in its front matter; it has `published: false`, so only the test server (`jekyll serve --unpublished`, see `playwright.config.ts`) builds it.
  - Mouse: dragging a roll pulls it sideways without selecting text; a drag that ends over a frame doesn't open the lightbox while a plain click does; inside the negative zone too, where a click opens the positive photo in the lightbox; a vertical wheel over a roll scrolls the page instead of the roll.
  - Keyboard: Right/Left (Down/Up on a phone, where Left/Right do nothing) move focus frame by frame along a roll without scrolling it further, stopping at the ends; a roll clicked between frames takes focus and Right moves to its first frame; arrows and Tab both bring a focused frame fully into view and clear of the negative zone (the roll scrolls on a desktop, the page on a phone), while pressing the mouse on a half-hidden frame doesn't scroll, so a drag starts in place; Tab goes from a roll's last frame to the next roll's first frame, where Enter opens the lightbox.
- `tests/gallery-page.spec.ts` checks the converted gallery pages: the shared header and footer in the served HTML and the header once scripts have run, the gallery heading, lightbox, lazy loading and header hiding on scroll.
- `tests/client-gallery.spec.ts` checks the client entry page and client gallery: signing in, the wrong-password error, reopening the gallery on reload, the photo viewer and which gallery links are accepted. The gallery service is never contacted: `tests/fake-gallery-api.ts` intercepts every request to the local API address (`http://localhost:10000`) and answers with a fake gallery. Pass `fakeGalleryApi(page, { ... })` the gallery's slug, password, title, images (a count, or each photo's `name`, `width`, `height`, `url` and `thumb`) and `hasHighResArchive`. Make requests fail with `failNextGalleryRequests(500, "network", "invalid-json", 401)`, `imageStatus` (every image) or `brokenImages` (named images, e.g. `{ "photo-02.jpg": 404 }`), check which photos the page loaded with `requestedImages("thumb" | "full")`, and set `holdImages = true` to leave image requests unanswered so no photo finishes loading.
- `tests/client-gallery-session.spec.ts` checks that the client stays signed in through temporary gallery service problems: a server error, network failure or invalid response shows a "couldn't load" message with a retry button and keeps the session, and only a 401 (session expired) clears it and asks for the password again. When grid photos fail to load, the page checks the session once, and signs the client out only if that check returns 401.
- `tests/client-gallery-accessibility.spec.ts` checks the client gallery with a keyboard and screen reader: tab order through the download buttons and photos, the phone menu button, the photo viewer's controls, meaningful names, and that every control shows a visible focus outline. It uses the same fake API.
- `tests/client-gallery-loading.spec.ts` checks how the client gallery loads its photos: only those near the screen at first and more on scrolling, no placeholder image, each photo's proportions before its image loads, every photo in a browser without built-in lazy loading, and which image sizes are requested: grid tiles load the grid-sized (`thumb`) image, falling back to the full image when a photo has none, and the viewer loads the full image. It uses the same fake gallery API.
- `tests/home-page.spec.ts` checks the home page: carousel galleries, covers and order, the shared header and footer in the served HTML, title and description, and carousel and menu behaviour.
- `tests/impressum.spec.ts` checks the legal notice page: German `lang`, its own title and description, the shared header and footer, and its content.
- `tests/client-pages.spec.ts` checks the client entry page and client gallery as served: the shared header and footer, their own titles and their `noindex,nofollow` robots meta.
- `tests/test_delete_unreferenced_images.py` checks the image clean-up script and `tests/test_photo_list.py` the photo-list module's reorder and add (reorder: permutations only, every field moving with its photo, stable output; add: new photos on top in filename order, duplicates skipped ignoring case with their reasons, captions trimmed; `film`/`format` kept after the other keys by both and never saved empty; unknown galleries and client pages refused by both). `tests/test_add_images.py` checks the add-photos tool's film-stock prompt. All use only the Python standard library: `python3 -m unittest discover -s tests -p 'test_*.py'`.
- `tests/site-pages.spec.ts` checks that every public page responds and that no internal link or image on it returns a 404, that every layout page declares its charset first in `<head>`, that dev tooling and repo-root scripts are not published, and that the old runtime menu is gone: `/portfolio-menu.html` is not published, and no page requests it or carries a `data-site-root` attribute.
- `tests/site.ts` reads the photo lists, lists the public pages and holds the shared checks: `expectSharedHeader` (the portfolio menu in data-file order and one Clients link to `/clients/`), `expectSharedFooter` (current year, Impressum link, no script), `displayOrder` (a gallery's photos in the order its page shows them) and `openPage`, which the browser tests that visit every page use. It opens the client gallery from a gallery link against the fake gallery API, since without one the page sends the visitor to `/clients/`, and fails if a page's scripts send the visitor elsewhere.

## Galleries

Gallery pages are built by Jekyll from data:

- `_data/portfolio.json` lists every public gallery in portfolio-menu order. Each entry has a `slug` (folder name and URL), a display `name`, `menu` (whether it appears in the portfolio menu) an optional `cover` (a file in the gallery's `images/` folder, shown in the home carousel) and an optional `carousel_heading`, a list of lines that replaces `name` as the carousel slide's heading (used to break a long name over two lines). `carousel` is the ordered list of slugs shown in the home carousel.
- `_data/photos/<slug>.json` is the gallery's photo list in display order. Each photo has `full` (lightbox image), `grid` (grid image), `width`, `height`, `title` (caption, may be empty) and `alt` (may be empty), and optionally `film` (the stock as printed on the edge, e.g. `Kodak Portra 160`) and `format` (`35mm` or `120`; missing means 35mm). On a film-strip page a photo can also have a `note`, written by hand beside its frame (`<3` draws a heart), and `note_side` (`left` or `right`) to override where it goes. File names are relative to the gallery's `images/` folder. The files use two-space indentation, a fixed key order and a trailing newline.
- `<slug>/index.html` holds only front matter: `layout: gallery` (or `layout: film-strip`, see below), a `description` (the page's meta description) and an optional `title`. With a `title`, the page shows `title` and `description` as its heading and uses `title` in the browser tab. Without one, the page shows no heading and the tab uses the gallery's `name` from `_data/portfolio.json`; the `description` is then only the meta description.
- `layout: film-strip` (used by Analog) shows the photos as a contact sheet of film rolls instead of the grid: one roll per `film` and `format`, in the order each roll's first photo has in the photo list, with the photos of a roll in list order. Reorder the photo list to change which roll comes first. The edge print shows the stock and frame numbers counted from 1 on each roll. A `120` roll has square frames, a wider rebate and no sprocket holes; photos of another shape sit whole and upright inside the frame on black, as do crops that aren't 3:2 on 35mm. Photos without `film` share one roll with frame numbers but no stock name. Every roll ends in a blank tail of film (rebate and sprocket holes, no edge print) as long as the negative zone, so the last frame can be scrolled past it: 40% of the roll's width on a desktop, 40% of the screen height on a phone. On a desktop a strip is never shorter than its roll, so a roll with few frames still has film, not empty page, under its negative zone. The 40% is `--negative-zone` on `.film-sheet` in `css/film-strip.css`.

  On a desktop, the right 40% of each roll is the negative zone: it stays put while the roll scrolls and shows the film there (photos, rebate and edge print) as an uninverted colour negative, so frames turn positive as they're scrolled left past its soft edge. `js/film-strip.js` adds three `aria-hidden` layers after each roll's strip, which ignore the mouse: `.negative-invert` inverts with `mix-blend-mode: difference`, `.negative-lift` lightens it so highlights turn dark amber rather than black, and `.negative-orange` multiplies in the orange mask. Their values are custom properties on `.film-sheet`: `--negative-mask` (orange), `--negative-lift` and `--negative-edge` (the soft edge). On a phone, the zone is the lower 40% of the screen: the layers stick to the bottom of the screen but stay inside their own roll, so they never cover the gaps between rolls or the page around them, and frames turn positive as they're scrolled up past its soft top edge. For the sticky layers to follow the screen, `body` on a film-strip page doesn't scroll on its own on phones (`gallery.css` would otherwise make it a scroll container). A frame scrolled into view by keyboard focus stops clear of the zone (`scroll-margin` on `.film-frame`). Without JavaScript the rolls show only positives, and the lightbox always shows the positive.

  A photo's `note` is pencilled beside its frame in Reenie Beanie (Google Fonts, loaded only by the film-strip layout), slightly tilted, with a small arrow towards the frame; screen readers read it as the frame's description. Notes alternate sides down the page (first left, then right) unless `note_side` says otherwise. Left and right are the sides of the phone strip; the desktop strip is that strip turned back a quarter, so there a right note sits above the film and a left note below it, and a roll with notes grows room above or below for them (`--note-space`). On a phone the strip is 60% of the screen wide to leave room for notes on both sides. Notes lie outside the film, so the negative zone never covers them. The ink colour is `--note-ink` on `.film-sheet`.

  Black-and-white rolls show plain inverted grey film, without the orange mask. `black_and_white_stocks` in `_config.yml` lists the black-and-white stocks by their `film` name (Ilford FP4+ and Ilford HP5+). The layout marks each roll `data-process="black-and-white"` when its stock is in the list and `data-process="colour"` otherwise (including rolls without `film`), and `css/film-strip.css` hides `.negative-orange` on black-and-white rolls. To add a black-and-white stock, add its name to the list exactly as it's written in the photo lists' `film` field; the photo lists don't change. Restart `jekyll serve` after editing `_config.yml`.

  On a desktop, each film-strip roll runs across the page and scrolls sideways on its own: drag it with the mouse, or move from frame to frame with the Left and Right arrow keys. On a phone the rolls run down the page and Down and Up move along a roll. Rolls are grouped by `film` and `format` in the order each roll's first photo appears; a photo without `format` is 35mm. Sideways frames are all turned the same way and the lightbox shows photos upright. The reorder tool (`reorder_gallery.py`) currently works only on grid galleries.

- The home page (`index.html`, `layout: home`) renders its carousel from `carousel` in `_data/portfolio.json`: one slide per slug, in list order, showing the gallery's `name` and `cover`. To change a cover or the carousel order, edit that file.

### Adding a gallery

1. Put the images in `<slug>/images/`.
2. Add one entry to `galleries` in `_data/portfolio.json` at the position it should have in the portfolio menu (and its slug to `carousel` if it should appear in the home carousel, with a `cover`).
3. Add the photo list `_data/photos/<slug>.json`.
4. Create `<slug>/index.html` containing only the front matter. Every gallery needs its own one-sentence `description`. Add a `title` only if the page should show a heading:

   ```yaml
   ---
   layout: gallery
   title: "Gallery heading"
   description: "One line under the heading"
   ---
   ```

   Without a heading:

   ```yaml
   ---
   layout: gallery
   description: "Photographs from Jordan in 2022."
   ---
   ```

5. Run the tests.

The client pages use their own layouts: `clients/` uses `layout: client`, which adds the client stylesheets and scripts to the base layout and `robots: noindex,nofollow` to keep the page out of search engines. `client-gallery/` uses `layout: client-gallery`, which extends `client` and loads jQuery and Isotope before the client scripts.

`extract_gallery.py <slug>` converted the hand-written gallery pages: it writes `_data/photos/<slug>.json` and replaces `<slug>/index.html` with front matter taken from the page's heading and description. A page without a heading gets no `title` or `description`; add a `description` by hand afterwards. Every public gallery has been converted with it.

## Managing galleries

The gallery scripts need only Python 3 (standard library) and the Jekyll setup from [Local preview](#local-preview). Run them from the repo root. They change only the photo list `_data/photos/<slug>.json` (and, when adding, the gallery's `images/` folder) and never commit: review the diff and commit yourself. `photo_list.py` is the shared module that reads and writes photo lists. Every save checks that no photo that was in the list before is missing afterwards, and writes the file in the stable format described under [Galleries](#galleries). Only portfolio galleries with a photo list are accepted, so the client pages can't be edited.

### Adding photos

```sh
python3 add_images.py munich                          # opens a Finder picker
python3 add_images.py munich --from ~/Pictures/Export # picker starts in that folder
python3 add_images.py munich ~/Pictures/Export/L1000213.jpg ~/Pictures/Export/DSCF0042.JPG
```

Select one or more JPEGs in the picker, or pass their paths instead. For each new photo the command:

- runs `resize-images --target-mp 2 --output-directory <gallery>/images` twice, writing `<stem>_med` (quality 100, the lightbox image) and `<stem>_med_q80` (quality 80, the grid image) with the original extension, so `L1000213.jpg` becomes `L1000213_med.jpg` and `L1000213_med_q80.jpg`. Nothing is written next to the originals and they are never changed.
- reads the width and height of the `_med` image with `sips`.
- puts the new photos at the top of the photo list as one block, in filename order.

Before resizing, the command asks once for the batch's film stock. Press Enter for digital photos and no `film`/`format` is saved; otherwise it asks whether the batch was shot on 120 film and saves `film` and `format` (`120` or `35mm`) on every new photo. After resizing, it asks once whether to set captions. Answer `y` and each new photo opens in Quick Look (`qlmanage -p`) in filename order while you type its caption in the terminal. Pressing Enter closes the preview and moves on to the next photo; pressing Enter without typing leaves that photo without a caption. Any other answer adds the whole batch without captions. Captions are stored as the photo's `title` and shown in the lightbox. Ctrl+C or Ctrl+D while captioning cancels the add: the photo list stays unchanged, but the resized images stay in `images/`, so delete them or run the add again.

A photo whose `_med` image is already in the photo list (ignoring case) is skipped: it isn't resized again, you aren't asked for its caption, and its entry and caption stay as they are. The command prints `added` or `skipped` for every selected file. Then preview the gallery with `bundle exec jekyll serve` and commit the photo list and the new images.

The command needs the image-processing toolbox installed with pipx, and stops with a hint if the `resize-images` on your PATH lacks `--quality` or `--output-directory` (the old version):

```sh
brew install pipx && pipx ensurepath
pipx install --editable ~/SoftwareProjects/image-processing-toolbox
resize-images --help   # should list --target-mp, --quality, --suffix and --output-directory
```

### Reordering a gallery

```sh
python3 reorder_gallery.py munich
```

This builds the site into `_site/`, serves it at `http://127.0.0.1:4300/munich/` and opens the page in your browser with an edit layer on top. The edit layer is added only to the page this command serves; `_site/` and the published site contain no editing controls.

- Drag a photo onto another one to move it to that position. The grid lays itself out again straight away, and each photo shows its position number in the photo list. Clicking a photo doesn't open the lightbox in this mode.
- The **5 4 3 2** buttons lay the grid out at that many columns, the way the live site does at its breakpoints, without resizing the window. On a wide window, 4, 3 and 2 columns are shown at the width of the widest window that has them on the live site, so the tiles land in the same columns there. The highlighted button shows the column count you are looking at. Dragging and Save work the same in every column view.
- **Save** writes the new order to the photo list and rebuilds the site; reload the page to see the saved order. A save that would drop, add or duplicate a photo is refused, the page shows the error and the file stays unchanged. If the rebuild fails after the order was saved, the page says it was saved but not rebuilt.
- Stop the server with Ctrl+C.

`--port <n>` serves on another port, `--no-browser` doesn't open the browser.

## Removing unused images

`delete_unreferenced_images.py` lists the files in a folder that nothing in the site references. Gallery pages are generated from data, so run it against the built site, which includes the home page's carousel covers. With `--site` it scans every HTML, CSS and JS file: `src`/`href` attributes, CSS `url(...)` and quoted file paths in CSS and JS. Paths a script builds at runtime are not found, so check the list before deleting:

```sh
bundle exec jekyll build
python3 delete_unreferenced_images.py --site _site --target munich/images            # dry run: lists the files
python3 delete_unreferenced_images.py --site _site --target munich/images --delete   # deletes them from the repo
```
