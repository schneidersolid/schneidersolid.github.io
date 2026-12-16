// Gallery editor: arrange each page's photos and see the real page update as you go.
//
//   node tools/gallery-editor.mjs        then open http://localhost:4000
//
// It saves to data/galleries/<artistic|production>/<slug>.json, keeps the photos in
// static/images/gallery/<artistic|production>/<slug>/, and rebuilds the site after every change.
// It runs only on your computer; nothing here is published. Stop it with Ctrl+C.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4000;
const SITE = join(ROOT, '_site');
const MEDIA = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'mov'];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.pdf': 'application/pdf',
};

// a page key is "artistic/<slug>" or "production/<slug>"; nothing else may reach the disk
const validKey = (k) => typeof k === 'string' && /^(artistic|production)\/[a-z0-9][a-z0-9-]*$/.test(k);
const dataFile = (k) => join(ROOT, 'data', 'galleries', `${k}.json`);
const photoDir = (k) => join(ROOT, 'static', 'images', 'gallery', k);
const cleanName = (n) => {
  const base = String(n).split(/[\\/]/).pop().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const ext = extname(base).slice(1).toLowerCase();
  const stem = base.slice(0, base.length - ext.length - 1).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'photo';
  return MEDIA.includes(ext) ? `${stem}.${ext === 'jpeg' ? 'jpg' : ext}` : '';
};

let building = Promise.resolve();
const build = () =>
  (building = building.then(
    () =>
      new Promise((ok) =>
        execFile(process.execPath, ['build.mjs'], { cwd: ROOT, env: { ...process.env, GALLERY_EDITOR: '1' } }, (err, out, errOut) => {
          if (err) console.error(errOut || err.message);
          ok(!err);
        })
      )
  ));

const readGallery = (k) => {
  try { return JSON.parse(readFileSync(dataFile(k), 'utf8')); } catch { return { rows: [] }; }
};
const listPhotos = (k) => {
  const dir = photoDir(k);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => MEDIA.includes(extname(f).slice(1).toLowerCase()) && !f.startsWith('.'))
    .map((f) => ({ file: f, mtime: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => a.file.localeCompare(b.file, undefined, { numeric: true }));
};

const body = (req, limit = 400 * 1024 * 1024) =>
  new Promise((ok, fail) => {
    const parts = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { fail(new Error('too large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => ok(Buffer.concat(parts)));
    req.on('error', fail);
  });
const send = (res, code, data, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(data) : data);
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const key = url.searchParams.get('key');
  try {
    if (url.pathname === '/' || url.pathname === '/__editor/') {
      return send(res, 200, readFileSync(join(ROOT, 'tools', 'gallery-editor.html')), 'text/html; charset=utf-8');
    }
    if (url.pathname === '/__api/pages') {
      return send(res, 200, JSON.parse(readFileSync(join(SITE, '__editor', 'pages.json'), 'utf8')));
    }
    if (url.pathname.startsWith('/__api/') && !validKey(key)) return send(res, 400, { error: 'bad page' });
    if (url.pathname === '/__api/gallery' && req.method === 'GET') {
      return send(res, 200, { gallery: readGallery(key), photos: listPhotos(key) });
    }
    if (url.pathname === '/__api/gallery' && req.method === 'POST') {
      const g = JSON.parse((await body(req, 2e6)).toString('utf8'));
      // empty rows are kept so that row numbers match the preview; the build skips them
      const rows = g.rows || [];
      const filled = rows.some((r) => (r.layout === 'text' ? r.text || r.heading : (r.items || []).length));
      mkdirSync(dirname(dataFile(key)), { recursive: true });
      if (filled) writeFileSync(dataFile(key), JSON.stringify({ rows }, null, 2) + '\n');
      else rmSync(dataFile(key), { force: true });
      const ok = await build();
      return send(res, ok ? 200 : 500, { ok });
    }
    if (url.pathname === '/__api/upload' && req.method === 'POST') {
      let name = cleanName(url.searchParams.get('name') || '');
      if (!name) return send(res, 400, { error: 'Only photos (jpg, png, webp, gif) and videos (mp4, webm, mov) can be added.' });
      const dir = photoDir(key);
      mkdirSync(dir, { recursive: true });
      const dot = name.lastIndexOf('.');
      for (let n = 2; existsSync(join(dir, name)); n++) name = `${name.slice(0, dot).replace(/-\d+$/, '')}-${n}${name.slice(dot)}`;
      writeFileSync(join(dir, name), await body(req));
      await build();
      return send(res, 200, { file: name });
    }
    // everything else: the built site
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(SITE, '.' + path);
    if (!file.startsWith(SITE) || !existsSync(file) || statSync(file).isDirectory()) {
      return send(res, 404, existsSync(join(SITE, '404.html')) ? readFileSync(join(SITE, '404.html')) : 'Not found', 'text/html; charset=utf-8');
    }
    const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
    const stat = statSync(file);
    const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
    if (range && type.startsWith('video/')) {
      // videos need range requests to play and loop in Safari
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Number(range[2]) : stat.size - 1;
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
      return res.end(readFileSync(file).subarray(start, end + 1));
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' });
    res.end(readFileSync(file));
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
});

await build();
server.listen(PORT, '127.0.0.1', () => {
  console.log(`\nGallery editor: http://localhost:${PORT}\n(Ctrl+C to stop)\n`);
});
