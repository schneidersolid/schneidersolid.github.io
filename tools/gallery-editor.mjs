// Page editor: arrange each work page's blocks (video, text, credits…) and photo galleries,
// and see the real page update as you go.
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


// ---------- the page's own text, kept in data/works.json and data/credits.json ----------
const slugify = (t) =>
  String(t).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/×/g, 'x').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
function record(key) {
  const [kind, slug] = key.split('/');
  const file = join(ROOT, 'data', kind === 'artistic' ? 'works.json' : 'credits.json');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const rec = kind === 'artistic'
    ? data.works.find((w) => w.slug === slug) || (data.collective && data.collective.slug === slug ? data.collective : null)
    : data.credits.find((c) => !c.noPage && !c.page && (c.slug || slugify(c.title)) === slug);
  return { kind, file, data, rec };
}
const blocksToText = (bs) => bs.map((b) => [`## ${b.heading}`, ...b.lines].join('\n')).join('\n\n');
const textToBlocks = (t) =>
  String(t).split(/\n(?=## )/).map((part) => {
    const [h, ...lines] = part.trim().split('\n');
    return { heading: h.replace(/^##\s*/, '').trim(), lines: lines.map((l) => l.trim()).filter(Boolean) };
  }).filter((b) => b.heading || b.lines.length);
const toLines = (t) => String(t).split('\n').map((l) => l.trim()).filter(Boolean);
function fields(key) {
  const { kind, rec } = record(key);
  if (!rec) return [];
  if (kind === 'artistic' && rec.productions) {
    // the collective (ВАСЯRUN)
    return [
      { id: 'title', label: 'Title', type: 'line', value: rec.title || '' },
      { id: 'years', label: 'Years', type: 'line', value: rec.years || '' },
      { id: 'description', label: 'Description', type: 'text', value: rec.description || '', block: 'description', hint: 'Leave an empty line between paragraphs.' },
      { id: 'credits', label: 'Credits', type: 'text', value: (rec.credits && rec.credits.length ? rec.credits : [rec.role && `${rec.role}: Alisa Lyudinshina`].filter(Boolean)).join('\n'), block: 'credits', hint: 'One credit per line, as Role: Name.' },
    ];
  }
  if (kind === 'artistic') {
    return [
      { id: 'title', label: 'Title', type: 'line', value: rec.title || '' },
      { id: 'year', label: 'Year', type: 'line', value: rec.year || '' },
      { id: 'formatDetail', label: 'Line under the title', type: 'line', value: rec.formatDetail || rec.formatLine || (rec.formats || []).join(', ') },
      { id: 'duration', label: 'Duration', type: 'line', value: rec.duration || '' },
      { id: 'description', label: 'Description', type: 'text', value: rec.description || '', block: 'description', hint: 'Leave an empty line between paragraphs.' },
      { id: 'credits', label: 'Credits', type: 'text', value: (rec.credits && rec.credits.length ? rec.credits : [rec.role && `${rec.role}: ${rec.creditedAs}`, ...(rec.collaborators || [])].filter(Boolean)).join('\n'), block: 'credits', hint: 'One credit per line, as Role: Name.' },
      { id: 'techSpecs', label: 'Technical specs', type: 'text', value: rec.techSpecs || '', block: 'specs' },
    ];
  }
  return [
    { id: 'title', label: 'Title', type: 'line', value: rec.title || '' },
    { id: 'pageYears', label: 'Years', type: 'line', value: rec.pageYears || rec.years || '' },
    { id: 'pageFormat', label: 'Line under the title', type: 'line', value: rec.pageFormat || rec.format || '' },
    { id: 'description', label: 'Description', type: 'text', value: rec.description || '', block: 'description', hint: 'Leave an empty line between paragraphs.' },
    { id: 'keyFact', label: 'Key fact', type: 'line', value: rec.keyFact || '', block: 'keyfact' },
    rec.creditBlocks
      ? { id: 'creditBlocks', label: 'Credits', type: 'text', value: blocksToText(rec.creditBlocks), block: 'credits', hint: 'Start each group with ## and its heading, then one credit per line as Role: Name.' }
      : { id: 'credits', label: 'Credits', type: 'text', value: (rec.credits && rec.credits.length ? rec.credits : [rec.director && `Director: ${rec.director}`, rec.platform && `Platform: ${rec.platform}`, rec.role && `${rec.role}: Alisa Lyudinshina`].filter(Boolean)).join('\n'), block: 'credits', hint: 'One credit per line, as Role: Name.' },
  ];
}
function setField(key, id, value) {
  const { kind, file, data, rec } = record(key);
  const allowed = fields(key).map((f) => f.id);
  if (!rec || !allowed.includes(id)) throw new Error('unknown field');
  value = String(value);
  if (id === 'credits') {
    rec.credits = toLines(value);
  } else if (id === 'creditBlocks') rec.creditBlocks = textToBlocks(value);
  else if (id === 'title' || id === 'year' || id === 'years') {
    // a production page's address comes from its title: keep the address when the title changes
    if (id === 'title' && kind === 'production' && !rec.slug) rec.slug = key.split('/')[1];
    rec[id] = value.trim();
  }
  else rec[id] = value.replace(/\s+$/, '');
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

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
      // a plain `node build.mjs` (run while the editor is open) wipes this list: rebuild it
      if (!existsSync(join(SITE, '__editor', 'pages.json'))) await build();
      return send(res, 200, JSON.parse(readFileSync(join(SITE, '__editor', 'pages.json'), 'utf8')));
    }
    if (url.pathname.startsWith('/__api/') && !validKey(key)) return send(res, 400, { error: 'bad page' });
    if (url.pathname === '/__api/fields' && req.method === 'GET') return send(res, 200, fields(key));
    if (url.pathname === '/__api/fields' && req.method === 'POST') {
      const { id, value } = JSON.parse((await body(req, 2e6)).toString('utf8'));
      setField(key, id, value);
      const ok = await build();
      return send(res, ok ? 200 : 500, { ok });
    }
    if (url.pathname === '/__api/gallery' && req.method === 'GET') {
      return send(res, 200, { gallery: readGallery(key), photos: listPhotos(key) });
    }
    if (url.pathname === '/__api/gallery' && req.method === 'POST') {
      const g = JSON.parse((await body(req, 2e6)).toString('utf8'));
      // empty rows are kept so that row numbers match the preview; the build skips them
      const rows = g.rows || [];
      const filled = rows.length > 0;
      mkdirSync(dirname(dataFile(key)), { recursive: true });
      if (filled) writeFileSync(dataFile(key), JSON.stringify({ rows }, null, 2) + '\n');
      else rmSync(dataFile(key), { force: true });
      const ok = await build();
      return send(res, ok ? 200 : 500, { ok });
    }
    if (url.pathname.startsWith('/__api/still') && req.method === 'POST') {
      // the opening image (or loop) of a page: static/images/works/<slug>.<ext> (artistic) or images/production/
      const [kind, slug] = key.split('/');
      let ext, data;
      if (url.pathname === '/__api/still') {
        // a file from the computer
        ext = cleanName(url.searchParams.get('name') || '').split('.').pop();
        data = await body(req);
      } else if (url.pathname === '/__api/still-from-gallery') {
        const file = cleanName(url.searchParams.get('file') || '');
        const src = join(photoDir(key), file);
        if (!file || !existsSync(src)) return send(res, 404, { error: 'That photo is not in this page’s folder.' });
        ext = file.split('.').pop();
        data = readFileSync(src);
      } else if (url.pathname === '/__api/still-from-video') {
        const { rec } = record(key);
        const v = String(rec?.video || rec?.link || '');
        const vimeo = v.match(/vimeo\.com\/(\d+)/)?.[1];
        const yt = v.match(/(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{6,})/)?.[1];
        const urls = [];
        if (vimeo) {
          const o = await (await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${vimeo}`)}&width=1920`)).json().catch(() => ({}));
          if (o.thumbnail_url) urls.push(o.thumbnail_url.replace(/_\d+x\d+/, '_1920').replace(/-d_\d+x\d+/, '-d_1920'));
          if (o.thumbnail_url) urls.push(o.thumbnail_url);
        }
        if (yt) urls.push(`https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`);
        for (const u of urls) {
          const r = await fetch(u).catch(() => null);
          if (r && r.ok) { data = Buffer.from(await r.arrayBuffer()); ext = 'jpg'; break; }
        }
        if (!data) return send(res, 400, { error: urls.length ? 'Could not download a frame. Are you online?' : 'This page has no Vimeo or YouTube video to take a frame from.' });
      }
      if (!ext || !MEDIA.includes(ext)) return send(res, 400, { error: 'Only photos (jpg, png, webp) and videos (mp4, webm) can be used here.' });
      const isVideo = ['mp4', 'webm', 'mov'].includes(ext);
      const dir = join(ROOT, 'static', 'images', kind === 'artistic' ? 'works' : 'production');
      mkdirSync(dir, { recursive: true });
      // the new file wins over any older one of the same kind
      for (const e of isVideo ? ['mp4', 'webm', 'mov'] : ['jpg', 'jpeg', 'png', 'webp', 'gif']) rmSync(join(dir, `${slug}.${e}`), { force: true });
      writeFileSync(join(dir, `${slug}.${ext === 'mov' ? 'mp4' : ext}`), data);
      await build();
      return send(res, 200, { ok: true });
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
  console.log(`\nPage editor: http://localhost:${PORT}\n(Ctrl+C to stop)\n`);
});
