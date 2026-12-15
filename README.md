# schneidersolid.github.io

Portfolio website of Alisa Lyudinshina, live at https://schneidersolid.github.io

Two equal sections, Production & Research and Artistic Practice, joined by three shared threads. The structure follows the "Portfolio website — balanced content architecture" doc.

## How it works

The content lives in `data/` (these files play the role of a CMS). `build.mjs` turns them into HTML pages in `_site/`. GitHub Actions runs the build and publishes on every push to `main`.

| File | Holds | Feeds |
|---|---|---|
| `data/credits.json` | Production credits and the 7 groups | Production page, homepage left half, thread pages |
| `data/works.json` | Artistic works, formats, the ВАСЯRUN block | Artistic index, project pages, homepage right half, thread pages |
| `data/exhibitions.json` | Exhibitions & screenings (`id`, `title`, `year`, `venue`, `city`, `curator`, `link`) | Project pages (by `id` in a work's `exhibitions`), About |
| `data/threads.json` | The three threads | Homepage strip, thread pages, tags |
| `data/site.json` | Name, intro sentences, method text, bio, CV paths, contact links | Everywhere |

- `visible: false` hides an item without deleting it.
- `featured: true` puts an item on the homepage. Keep exactly three per side; the build shows only the first three.
- Empty fields are simply left out of the page. Empty text that the page needs shows a grey placeholder.
- CVs: put the PDFs at `static/cv/production-research.pdf` and `static/cv/artistic-practice.pdf`. The download links appear once the files exist.
- Images: put stills in `static/images/` and set a work's `still` to e.g. `images/sepe.jpg`.
- Homepage hero: put the selected images (or short muted .mp4 loops) in `static/images/home/hero/`, each named after its work's slug, e.g. `sepe.jpg`, `sepe-2.jpg`, `passing.mp4`. A different one is shown on each visit, with a "Now showing" link to that work. Only files in this folder are used.

## Preview locally

```bash
node build.mjs && python3 -m http.server 8000 -d _site
```

Then open http://localhost:8000. Run `node build.mjs` again after each change.

## Publish

Commit and push to `main`.
