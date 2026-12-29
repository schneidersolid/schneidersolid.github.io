# schneidersolid.github.io

Portfolio website of Alisa Lyudinshina, live at https://schneidersolid.github.io

Two equal sections, Production & Research and Artistic Practice, joined by three shared threads. The structure follows the "Portfolio website — balanced content architecture" doc.

## How it works

The content lives in `data/` (these files play the role of a CMS). `build.mjs` turns them into HTML pages in `_site/`. GitHub Actions runs the build and publishes on every push to `main`.

| File | Holds | Feeds |
|---|---|---|
| `data/credits.json` | Production credits and the 8 groups | Production page, homepage left half, thread pages |
| `data/works.json` | Artistic works, formats, the ВАСЯRUN block | Artistic index, project pages, homepage right half, thread pages |
| `data/exhibitions.json` | Exhibitions & screenings (`id`, `title`, `year`, `venue`, `city`, `curator`, `link`) | Project pages (by `id` in a work's `exhibitions`), About |
| `data/threads.json` | The three threads | Homepage strip, thread pages, tags |
| `data/site.json` | Name, intro sentences, method text, bio, CV paths (download links on Production and Artistic pages), contact links (`emailCode` = the address reversed, then base64-encoded, so it never sits in the repo or page source as plain text) | Everywhere |

- Search engines: `build.mjs` writes `sitemap.xml`, `robots.txt` and each page's title, description and link preview from the same data. In `data/site.json`: `url` (the site's address, change it if you get your own domain), `homeTitle`, `description`, `seo` (descriptions of the two section pages), `shareImage` (link preview picture for pages without their own) and `googleVerification` (the code from Google Search Console).
- A credit in `credits.json` can have its own `seo` line for search engines; otherwise its description is used.
- An `episodes` entry with `"slideshow": true` joins the page's video slideshow; its title and text change with the video.
- A link in a credit's `links` with `"button": true` shows as a framed button instead of a text link.
- A credit's `videoCaption` (e.g. `Trailer`) is a small line under its main video. For an `episodes` entry, `"titleBelow": true` puts its title there too.
- A credit's `coverStill` (e.g. `video/generation-p.jpg`) is the cover of its main video, instead of the YouTube one.
- A credit's `stageCredit` is a small image credit shown on its opening full-screen image.
- `visible: false` hides an item without deleting it.
- `featured: true` puts an item on the homepage. Keep exactly three per side; the build shows only the first three.
- Empty fields are simply left out of the page. Empty text that the page needs shows a grey placeholder.
- CVs: put the PDFs at `static/cv/production-research.pdf` and `static/cv/artistic-practice.pdf`. The download links appear once the files exist.
- Images: put stills in `static/images/` and set a work's `still` to e.g. `images/sepe.jpg`.
- Moving image: drop a short muted loop (5–15 s, about 1 MB, .mp4) at `static/images/works/<slug>.mp4` and a still at `static/images/works/<slug>.jpg`. The loop plays in the work's tile and at the top of its page; without one, the still drifts slowly; YouTube works fall back to their YouTube thumbnail.
- Music page: `data/music.json` holds the releases (`work` points to an artistic work by slug, or give `title`, `year`, `link`, `cover`), live dates, the label and listen links.
- Homepage hero: put the selected images (or short muted .mp4 loops) in `static/images/home/hero/`, each named after its work's slug, e.g. `sepe.jpg`, `sepe-2.jpg`, `passing.mp4`. They fill the whole screen and crossfade in turn, starting from a different one on each visit, with the work's title linking to it. Only files in this folder are used. A video can also have a sharper twin named `<name>.hd.mp4` (under 100 MB): the page starts with the light file and switches to the HD one on larger screens once it has loaded; phones keep the light file.
- Visitor statistics: `statistics.goatcounter` in `data/site.json` holds the site code from goatcounter.com (the `CODE` in `CODE.goatcounter.com`). Every page then counts visits, without cookies. Empty means no statistics. The page editor and local previews are not counted.

## Preview locally

```bash
node build.mjs && python3 -m http.server 8000 -d _site
```

Then open http://localhost:8000. Run `node build.mjs` again after each change.

## Page editor (blocks and photo galleries)

Every work page (Artistic Practice or Production) is a list of blocks: the opening video, main video, description, credits, links and so on, plus any photo rows and text you add. The page editor lets you reorder or hide those blocks, add photo galleries and text anywhere among them, and shows the real page updating as you go:

```bash
node tools/gallery-editor.mjs
```

Then open http://localhost:4000 and pick a page at the top. The list on the left is the page from top to bottom: drag a block by ⋮⋮ (or use ↑↓) to move it, and Hide/Show to take it off the page. The opening full-screen video always stays at the top, but you can hide it, for example to start the page with a gallery. New photo rows and text go below the block you selected. Drop photos (or short muted .mp4 loops) onto the left panel. Each row has a layout:

| Layout | What it does |
|---|---|
| Full screen | One photo, edge to edge |
| Page width | One photo, as wide as the page |
| Narrower, centred / left / right | One photo at about two thirds of the width |
| Side by side, uncropped | 2–4 photos at the same height, nothing cut off |
| Grid, cropped | Equal cells in one shape (3:2, 1:1, 4:5…), choose the columns |
| Slideshow, click through | Several photos in one frame, one at a time, with arrows (and swipe on phones); choose the frame shape and whether photos are shown whole or fill it |
| Large + small / Small + large | Two photos, the small one cropped to the large one's height |

To split the photos into several galleries with text between them (gallery, text, gallery, text…), add a text block with **+ Text between galleries** and move it where you want it. It takes an optional heading and paragraphs separated by an empty line.

The page's own text can be edited there too: the title, year and line under it at the top (**Title and details**), and the description, credits, technical specs and key fact with **Edit** on their block. These changes go into `data/works.json` and `data/credits.json`. Credits are one per line as `Role: Name`; where a page groups its credits, each group starts with `## Heading`.

On every work page the first card is the **opening image**: the full-screen picture behind the title. **Add/Replace image** takes a file (at least 1920 px wide), **Frame from the video** downloads the Vimeo or YouTube preview frame in full size, **Loop** takes a short muted .mp4, and a gallery photo's **Use as opening image** reuses that photo. They are saved as `static/images/works/<slug>.<ext>` (Artistic Practice) or `static/images/production/<slug>.<ext>` (Production). **Crop** (and, for cropped photo layouts, clicking a photo) lets you click the point that must stay in view.

Every block also has a **Width**: auto, a share of the page width (25–100%), or full screen, and where it **sits** (left, centre, right). A photo row and a video at the same width line up exactly. On phones every block is full width.

Every block (photos, text, video, credits…) has **Space above** and **below**: auto (the usual spacing), none, S, M, L or XL. The two add up, so for no gap between two blocks set the first one's *below* and the next one's *above* to none.

Drag thumbnails to reorder them or move them between rows; drag a row by its ⋮⋮ handle. Click a photo (in the panel or in the preview) for its caption and, for cropped layouts, which part to keep. Every change saves straight away. The Phone button shows the page at phone width.

The editor writes `data/galleries/<artistic|production>/<slug>.json` (the order of the whole page) and keeps the photos in `static/images/gallery/<artistic|production>/<slug>/`. Commit both to publish. The editor itself runs only on your computer and is not part of the site. Stop it with Ctrl+C.

Resize photos before adding them (about 2400 px on the long side is plenty).

## Publish

Commit and push to `main`.
