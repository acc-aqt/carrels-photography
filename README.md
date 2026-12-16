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

- `tests/gallery-photos.spec.ts` checks every public gallery page, with JavaScript disabled, against its photo list `_data/photos/<slug>.json`: the photos in list order (sheet order for a gallery with `layout: film-strip`: roll by roll, see `displayOrder` in `tests/site.ts`), each with grid image, full image, width, height and caption (an empty caption means no `data-title`). It also checks that every photo of a gallery with `layout: film-strip` has a `film` and a `format` of `35mm` or `120`, that every photo has a `thumb` whose file exists in its gallery's `images` folder, and that the portfolio menu links exactly the galleries that have a photo list. The galleries come from the photo lists, so a new gallery is covered without editing the test.
- `tests/film-strip.spec.ts` checks the film-strip layout on Analog, and that only Analog uses it:
  - Served HTML (JavaScript disabled): one roll per film stock in order of first appearance, each holding its photos in list order, with the stock and frame numbers restarting at 1 in its edge print, which assistive technology doesn't see. FP4+ and HP5+ rolls are marked black and white, every other roll colour, including the fixture's roll without a stock. Every roll, on Analog and the fixture page, ends in a blank tail without edge print. There is no negative zone.
  - Desktop: rolls scroll sideways on their own; 3:2 frames about 180px tall with every portrait photo turned the same way; frames further along a roll load once scrolled into view; scrolled to the end, each roll's last frame lies left of a line 40% from its right edge; film runs under the whole negative zone of every roll, however few frames it holds (fixture rolls, and the CineStill 800T roll 2560px wide); each roll's negative zone covers the right 40% of the strip in view, hidden from assistive technology and ignoring the mouse, and stays put as the roll scrolls; only colour rolls have the orange layer; the lightbox shows photos upright, with next following the sheet order.
  - Phone (390×844): while a roll fills the lower part of the screen, its negative zone covers the lower 40% of the screen across the roll, hidden from assistive technology and ignoring taps; scrolled anywhere down the page, the zone stays inside its own roll, never over the gaps between rolls; tapping a frame inside the zone opens the positive photo upright, with next following the sheet order; rolls run vertically about 75% of the screen wide, stacked down the page with no horizontal scroll; landscape photos are turned sideways the same way as portrait photos on a desktop and portrait photos stand upright; edge print runs down the long sides; scrolled to the bottom, the last frame of the last roll lies above a line 40% from the bottom of the screen; frames further down the page load once scrolled into view; the lightbox is still upright and in sheet order.
  - 120 and crops: the HP5+ photos form their own 120 roll with square frames, a wider rebate, no sprocket holes and every photo upright (on a phone too); the square and 1.67:1 crops show whole inside a 3:2 cell on black. Cases Analog doesn't have (photos without `film` or `format`, portrait and landscape photos on 120) use the test-only page `film-strip-fixture/index.html`, whose photo list is in its front matter; it has `published: false`, so only the test server (`jekyll serve --unpublished`, see `playwright.config.ts`) builds it.
  - Mouse: dragging a roll pulls it sideways without selecting text; a drag that ends over a frame doesn't open the lightbox while a plain click does; inside the negative zone too, where a click opens the positive photo in the lightbox; a vertical wheel over a roll scrolls the page instead of the roll.
  - Keyboard: Right/Left (Down/Up on a phone, where Left/Right do nothing) move focus frame by frame along a roll without scrolling it further, stopping at the ends; a roll clicked between frames takes focus and Right moves to its first frame; arrows and Tab both bring a focused frame fully into view and clear of the negative zone (the roll scrolls on a desktop, the page on a phone), while pressing the mouse on a half-hidden frame doesn't scroll, so a drag starts in place; Tab goes from a roll's last frame to the next roll's first frame, where Enter opens the lightbox.
- `tests/gallery-page.spec.ts` checks the converted gallery pages: the shared header and footer in the served HTML and the header once scripts have run, the gallery heading, lightbox, lazy loading and header hiding on scroll.
- `tests/client-gallery.spec.ts` checks the client entry page and client gallery: signing in, the wrong-password error, reopening the gallery on reload, the photo viewer and which gallery links are accepted. The gallery service is never contacted: `tests/fake-gallery-api.ts` intercepts every request to the local API address (`http://localhost:10000`) and answers with a fake gallery. Pass `fakeGalleryApi(page, { ... })` the gallery's slug, password, title, images (a count, or each photo's `name`, `width`, `height`, `url` and `thumb`) and `hasHighResArchive`. Make requests fail with `failNextGalleryRequests(500, "network", "invalid-json", 401)`, `imageStatus` (every image) or `brokenImages` (named images, e.g. `{ "photo-02.jpg": 404 }`), check which photos the page loaded with `requestedImages("thumb" | "full")`, and set `holdImages = true` to leave image requests unanswered so no photo finishes loading.
- `tests/client-gallery-session.spec.ts` checks that the client stays signed in through temporary gallery service problems: a server error, network failure or invalid response shows a "couldn't load" message with a retry button and keeps the session, and only a 401 (session expired) clears it and asks for the password again. When grid photos fail to load, the page checks the session once, and signs the client out only if that check returns 401.
- `tests/client-gallery-accessibility.spec.ts` checks the client gallery with a keyboard and screen reader: tab order through the download buttons and photos, the phone menu button, the photo viewer's controls, meaningful names, and that every control shows a visible focus outline. It uses the same fake API.
- `tests/client-gallery-loading.spec.ts` checks how the client gallery loads its photos: only those near the screen at first and more on scrolling, no placeholder image, each photo's proportions before its image loads, every photo in a browser without built-in lazy loading, and which image sizes are requested: grid tiles load the grid-sized (`thumb`) image, falling back to the full image when a photo has none, and the viewer loads the full image. It uses the same fake gallery API.
- `tests/home-page.spec.ts` checks the home page's infinite table (see `GLOSSARY.md`). With JavaScript disabled: a visible list links to every menu gallery and no table is shown, the table's photo data holds exactly the photos not marked `"table": false`, plus the shared header and footer, title and description. In the browser, with `Math.random` replaced by a seeded sequence in an init script: prints from many galleries appear on load with thumbnail images and alt text, visits with the same seed show the same prints in the same places and visits with different seeds start at different points, the table fills the space between header and footer, the portfolio menu opens over it, dragging moves the prints with the pointer, releasing a fast drag carries the table on in the same direction until it stops, pressing on the table stops it, and with reduced motion (`page.emulateMedia`) it stops as soon as the drag is released. The scroll wheel pans the table without scrolling the page; the arrow keys pan it, but not while focus is outside the table (for example on a header link). A "Drag to explore" hint shows on load and goes after the first drag or arrow-key pan, or by itself after about four seconds (with Playwright's fake clock). Panning several tiles left, down or diagonally keeps showing prints while the number of prints in the page stays bounded. The `drag` helper holds still before letting go, so the table doesn't carry on moving; `fling` lets go while moving. Lifting: clicking a print lifts it with its grid image and a caption of its title and a link to its gallery (only the link for an untitled photo); a movement of a few pixels still lifts, a longer drag does not; clicking another print swaps to it; pressing Esc, clicking the table or starting a drag puts it back (and the drag pans); Tab reaches a print in view and brings it to the top of its chunk so its focus outline shows, Enter lifts it and Esc puts it back with focus returned to the print; the URL and history stay unchanged; the drag hint does not show over a lifted print; lifting is animated, but not with reduced motion preferred. Depth: the table is a light, not white, surface whose grain texture loads and moves with the prints when dragged; each print is off-white paper of its own tone with a faint sheen and a shadow of several layers; visits with the same seed also stack, shadow, tape, pin and wear the prints alike; of two prints in the same chunk, the one stacked higher casts the longer, softer shadow; about 1 print in 10 (6–14% of the prints met wheeling across a good part of the tile) has tape, every tape image loads, tape is hidden from assistive technology, and clicking or dragging over tape still lifts the print or pans; about 1 print in 6 is creased (11–22%), with every crease map and none mirrored, 1 in 8 torn (8.5–16.5%) on every edge, never deeper than a tenth of its width, with its tear masked out and 1 in 6 pinned (11–22%), never pinned and taped, and every crease, tear and pin image loads; wear and pins are hidden from assistive technology, clicking or dragging over a pin or creases still lifts or pans, a pin catches no clicks where its image reaches past the print, and a lifted print keeps its wear (creases and tear) but not its pin or tape; a lifted print's shadow grows from its shadow on the table (starting the same size on screen despite the lift's scale) into the deepest shadow on the page. On a phone, a one-finger drag pans the table without scrolling the page, tapping a print lifts it to about 90% of the screen width, prints are smaller than on a desktop, visits with the same seed show the same prints stacked, shadowed, taped, pinned and worn alike, and prints have a lighter shadow of at most two layers and no sheen.
- `tests/impressum.spec.ts` checks the legal notice page: German `lang`, its own title and description, the shared header and footer, and its content.
- `tests/client-pages.spec.ts` checks the client entry page and client gallery as served: the shared header and footer, their own titles and their `noindex,nofollow` robots meta.
- `tests/test_delete_unreferenced_images.py` checks the image clean-up script (images used only from CSS or JS, or named only in a photo list, are kept) and `tests/test_photo_list.py` the photo-list module's reorder and add (reorder: permutations only, every field moving with its photo, stable output; add: new photos on top in filename order, duplicates skipped ignoring case with their reasons, captions trimmed; `thumb` kept right after `grid` by both and left out when a photo has none; `film`/`format` kept after the other keys by both and never saved empty; `table` kept after them, and reorder with a table choice marks exactly the chosen photos `"table": false`, refusing names not in the list; unknown galleries and client pages refused by both). `tests/test_reorder_gallery.py` checks that the reorder tool's Save request must carry both the order and the photos left off the table. `tests/test_add_images.py` checks the add-photos tool's film-stock prompt and the three image variants it asks `resize-images` for and names in the photo's entry. All use only the Python standard library: `python3 -m unittest discover -s tests -p 'test_*.py'`.
- `tests/site-pages.spec.ts` checks that every public page responds and that no internal link or image on it returns a 404, that every layout page declares its charset first in `<head>`, that dev tooling and repo-root scripts are not published, and that the old runtime menu is gone: `/portfolio-menu.html` is not published, and no page requests it or carries a `data-site-root` attribute. It also checks that the old home carousel is gone: no page loads its script, Swiper or AOS, and those files are not published.
- `tests/site.ts` reads the photo lists, lists the public pages and holds the shared checks: `expectSharedHeader` (the portfolio menu in data-file order and one Clients link to `/clients/`), `expectSharedFooter` (current year, Impressum link, no script), `displayOrder` (a gallery's photos in the order its page shows them) and `openPage`, which the browser tests that visit every page use. It opens the client gallery from a gallery link against the fake gallery API, since without one the page sends the visitor to `/clients/`, and fails if a page's scripts send the visitor elsewhere.

## Galleries

Gallery pages are built by Jekyll from data:

- `_data/portfolio.json` lists every public gallery in portfolio-menu order. Each entry has a `slug` (folder name and URL), a display `name` and `menu` (whether it appears in the portfolio menu).
- `_data/photos/<slug>.json` is the gallery's photo list in display order. Each photo has `full` (lightbox image), `grid` (grid image), `width`, `height`, `title` (caption, may be empty) and `alt` (may be empty), `thumb` (a small image of about 600 px on the long edge for the home page's prints, written right after `grid`; every photo needs one, and `tests/gallery-photos.spec.ts` checks it), and optionally `film` (the stock as printed on the edge, e.g. `Kodak Portra 160`) and `format` (`35mm` or `120`; missing means 35mm), and `table` (`false` leaves the photo off the home page's table; it still shows on its gallery page. Every photo is on the table unless marked so; there is no `true`). File names are relative to the gallery's `images/` folder. The files use two-space indentation, a fixed key order and a trailing newline.
- `<slug>/index.html` holds only front matter: `layout: gallery` (or `layout: film-strip`, see below), a `description` (the page's meta description) and an optional `title`. With a `title`, the page shows `title` and `description` as its heading and uses `title` in the browser tab. Without one, the page shows no heading and the tab uses the gallery's `name` from `_data/portfolio.json`; the `description` is then only the meta description.
- `layout: film-strip` (used by Analog) shows the photos as a contact sheet of film rolls instead of the grid: one roll per `film` and `format`, in the order each roll's first photo has in the photo list, with the photos of a roll in list order. Reorder the photo list to change which roll comes first. The edge print shows the stock and frame numbers counted from 1 on each roll. A `120` roll has square frames, a wider rebate and no sprocket holes; photos of another shape sit whole and upright inside the frame on black, as do crops that aren't 3:2 on 35mm. Photos without `film` share one roll with frame numbers but no stock name. Every roll ends in a blank tail of film (rebate and sprocket holes, no edge print) as long as the negative zone, so the last frame can be scrolled past it: 40% of the roll's width on a desktop, 40% of the screen height on a phone. On a desktop a strip is never shorter than its roll, so a roll with few frames still has film, not empty page, under its negative zone. The 40% is `--negative-zone` on `.film-sheet` in `css/film-strip.css`.

  On a desktop, the right 40% of each roll is the negative zone: it stays put while the roll scrolls and shows the film there (photos, rebate and edge print) as an uninverted colour negative, so frames turn positive as they're scrolled left past its soft edge. `js/film-strip.js` adds three `aria-hidden` layers after each roll's strip, which ignore the mouse: `.negative-invert` inverts with `mix-blend-mode: difference`, `.negative-lift` lightens it so highlights turn dark amber rather than black, and `.negative-orange` multiplies in the orange mask. Their values are custom properties on `.film-sheet`: `--negative-mask` (orange), `--negative-lift` and `--negative-edge` (the soft edge). On a phone, the zone is the lower 40% of the screen: the layers stick to the bottom of the screen but stay inside their own roll, so they never cover the gaps between rolls or the page around them, and frames turn positive as they're scrolled up past its soft top edge. For the sticky layers to follow the screen, `body` on a film-strip page doesn't scroll on its own on phones (`gallery.css` would otherwise make it a scroll container). A frame scrolled into view by keyboard focus stops clear of the zone (`scroll-margin` on `.film-frame`). Without JavaScript the rolls show only positives, and the lightbox always shows the positive.

  Black-and-white rolls show plain inverted grey film, without the orange mask. `black_and_white_stocks` in `_config.yml` lists the black-and-white stocks by their `film` name (Ilford FP4+ and Ilford HP5+). The layout marks each roll `data-process="black-and-white"` when its stock is in the list and `data-process="colour"` otherwise (including rolls without `film`), and `css/film-strip.css` hides `.negative-orange` on black-and-white rolls. To add a black-and-white stock, add its name to the list exactly as it's written in the photo lists' `film` field; the photo lists don't change. Restart `jekyll serve` after editing `_config.yml`.

  On a desktop, each film-strip roll runs across the page and scrolls sideways on its own: drag it with the mouse, or move from frame to frame with the Left and Right arrow keys. On a phone the rolls run down the page and Down and Up move along a roll. Rolls are grouped by `film` and `format` in the order each roll's first photo appears; a photo without `format` is 35mm. Sideways frames are all turned the same way and the lightbox shows photos upright. The reorder tool (`reorder_gallery.py`) currently works only on grid galleries.

- The home page (`index.html`, `layout: home`) is the infinite table: every photo of every gallery in `_data/portfolio.json` that has a photo list, except photos marked `"table": false`, as prints scattered on a surface the visitor drags around and that repeats endlessly (terms in `GLOSSARY.md`, design choices in `docs/adr/0001-infinite-table-home-page.md`). The layout embeds each photo's gallery, `thumb` (the `grid` image if a photo has no `thumb`, so a missing one never makes a broken print), `grid`, size, title and alt text as inline JSON, so a new photo or gallery appears on the table without further editing. The plain-JavaScript modules in `js/table/` draw it: `layout.js` lays out the tile (a seeded shuffle of all photos, each with a position, a size of 220–300 px on the long edge, 65% of that on phones, and a tilt of up to 6°, plus, from a second seeded sequence that leaves those untouched, an elevation and a paper tone from 0 to 1 and, for about one print in ten, a strip of tape on its top edge or a corner, plus, from a third seeded sequence, the print's wear (creases on about one print in six, a tear out of a corner or an edge of about one in eight) and a pin near the top of about one in six of the untaped ones; the same photos always give the same tile), `chunks.js` keeps only the chunks around the viewport in the page (each print is a `.print` holding its photo, any tape or pin, and its wear from `wear.js`, creases and a torn edge, with the torn-out piece masked out so the table shows through, stacked within its chunk by elevation; `css/home.css` turns the elevation and tilt into a layered shadow that always falls down and right, lighter on phones, with a faint sheen on desktops), `print.js` sizes a print's photo with its paper border (shared by the table and the lifted print), `media.js` holds the phone and reduced-motion media queries, `pan.js` holds the pan offset that every way of moving the table goes through, `drag.js` turns pointer input into drags (more than 5 px) and taps, `panning.js` adds momentum after a drag (`momentum.js`, none with reduced motion), the scroll wheel, the arrow keys (only while focus is on the table or nowhere) and the "Drag to explore" hint (`hint.js`), `lift.js` lifts a tapped or Enter-pressed print (a straightened, enlarged copy with the grid image, the same creases and tear but no pin or tape, and a caption, laid over the dimmed table so it survives its chunk being removed) and puts it back, growing the print's shadow into the lifted shadow as it rises, `focus.js` pans to a print that gets keyboard focus outside the view, and `table.js` wires them together, moves the table's grain texture with the pan and starts each visit at a random point on the tile. The grain and tape images in `textures/` come from `make_table_textures.py` (see [Table textures](#table-textures)). Without JavaScript the page shows a list of gallery links instead; with it, the list stays in the page for screen readers and appears when a link in it has keyboard focus.

### Adding a gallery

1. Put the images in `<slug>/images/`.
2. Add one entry to `galleries` in `_data/portfolio.json` at the position it should have in the portfolio menu. Its photos then also appear on the home page's table.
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

- runs `resize-images --output-directory <gallery>/images` three times, writing `<stem>_med` (`--target-mp 2`, quality 100, the lightbox image), `<stem>_med_q80` (`--target-mp 2`, quality 80, the grid image) and `<stem>_thumb` (`--target-mp 0.24`, quality 75, about 600×400 for a 3:2 photo, the thumbnail) with the original extension, so `L1000213.jpg` becomes `L1000213_med.jpg`, `L1000213_med_q80.jpg` and `L1000213_thumb.jpg`. The thumbnail's name is saved as the photo's `thumb`. Nothing is written next to the originals and they are never changed.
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
- Each photo has a **Show on table** tick box, ticked unless the photo is marked `"table": false`. Untick it to leave the photo off the home page's table (the photo is dimmed); it stays in the gallery.
- **Save** writes the new order and the table choice to the photo list (an unticked photo gets `"table": false`, a ticked one loses the field) and rebuilds the site; reload the page to see the saved order. A save that would drop, add or duplicate a photo is refused, the page shows the error and the file stays unchanged. If the rebuild fails after the order was saved, the page says it was saved but not rebuilt.
- Stop the server with Ctrl+C.

`--port <n>` serves on another port, `--no-browser` doesn't open the browser.

## Removing unused images

`delete_unreferenced_images.py` lists the files in a folder that nothing in the site references. Gallery pages are generated from data, so run it against the built site. With `--site` it scans every HTML, CSS and JS file: `src`/`href` attributes, CSS `url(...)` and quoted file paths in CSS and JS. Every image named in a photo list (`full`, `grid` and `thumb` of each photo in `_data/photos/*.json`) is always kept, even if no built page names it. Other paths a script builds at runtime are not found, so check the list before deleting:

```sh
bundle exec jekyll build
python3 delete_unreferenced_images.py --site _site --target munich/images            # dry run: lists the files
python3 delete_unreferenced_images.py --site _site --target munich/images --delete   # deletes them from the repo
```

## Table textures

The home page's table has no scanned objects: its paper grain and the strips of masking tape, pins, creases and tears on some prints are generated by `make_table_textures.py`. It needs only Python 3 (standard library) and ImageMagick 7 (`brew install imagemagick`), and stops with that hint if `magick` is not on your PATH. Run it from the repo root:

```sh
python3 make_table_textures.py
```

It writes `textures/table-grain.webp`, a seamless 256 px tile of warm grey card grain, `textures/tape-1.webp` to `textures/tape-3.webp`, translucent strips of masking tape with torn ends, `textures/crease-1.webp` to `textures/crease-6.webp`, the light and shadow of a print crumpled and flattened out again, always lit from the top left, `textures/tear-<n>-<edge>-gap.webp` and `textures/tear-<n>-<edge>.webp` (three shapes, each for the top, bottom, left and right edge), the piece torn out of a print and the white fibrous paper along the tear, and `textures/pin-<colour>.webp`, glossy pushpin heads in red, white, black and yellow with their cast shadows. The noise is seeded, so the same ImageMagick gives the same files, but the committed files are the source of truth: the site never runs the script. Change the colours, sizes, opacity or seeds at the top of the script, run it, look at the result on the home page and commit the images with the script.
