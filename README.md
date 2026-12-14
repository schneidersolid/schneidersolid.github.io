# schneidersolid.github.io

Personal website: plain HTML and CSS, hosted on GitHub Pages.

Live at https://schneidersolid.github.io

## Structure

- `index.html`: home page
- `404.html`: page shown for missing URLs
- `css/style.css`: styles
- `images/`: images
- `.github/workflows/deploy.yml`: publishes the site on every push to `main`

## Preview locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000

## Publish

Commit and push to `main`. The site updates within a minute or two.
