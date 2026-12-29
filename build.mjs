// Builds the site from data/*.json into _site/. No dependencies: run `node build.mjs`.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';

const OUT = '_site';
const read = (f) => JSON.parse(readFileSync(join('data', f), 'utf8'));

const site = read('site.json');
const threads = read('threads.json');
const { groups, credits: allCredits } = read('credits.json');
const { works: allWorks, collective } = read('works.json');
const exhibitions = read('exhibitions.json');

const credits = allCredits.filter((c) => c.visible);
// each production work gets its own page at /production/<slug>/
const slugify = (t) =>
  String(t).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/×/g, 'x').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// a credit with `page` shares another credit's page (e.g. a film and its series): own CV line, one page
// `noPage`: listed in the production CV as plain text, without its own page
credits.forEach((c) => { c.slug = c.noPage ? '' : c.page || c.slug || slugify(c.title); });
const works = allWorks.filter((w) => w.visible).sort((a, b) => b.sortYear - a.sortYear);
const threadBySlug = Object.fromEntries(threads.map((t) => [t.slug, t]));
const exhibitionById = Object.fromEntries(exhibitions.map((e) => [e.id, e]));
const P = site.sections.production;
const A = site.sections.artistic;

const CSS_VERSION = createHash('sha1').update(readFileSync('static/css/style.css')).digest('hex').slice(0, 8);

// ---------- helpers ----------
const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const join_ = (parts, sep = ' · ') => parts.filter(Boolean).join(sep);
const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp'];
// Finds an image dropped into static/images/<dir>/<name>.<ext>; returns its site path or ''.
const findImage = (dir, name) => {
  for (const ext of IMG_EXT) {
    const rel = `images/${dir}/${name}.${ext}`;
    if (existsSync(join('static', rel))) return rel;
  }
  return '';
};
const findVideo = (dir, name) => {
  for (const ext of ['mp4', 'webm']) {
    const rel = `images/${dir}/${name}.${ext}`;
    if (existsSync(join('static', rel))) return rel;
  }
  return '';
};
// a work's moving image: a short muted loop at static/images/works/<slug>.mp4 (or the home hero one)
// its still: static/images/works/<slug>.jpg, the home hero still, or the YouTube thumbnail
// a crop focus: a named side (top, left…) or a point picked in the editor, e.g. "30% 65%"
const FOCUS_NAMES = { top: 'center top', bottom: 'center bottom', left: 'left center', right: 'right center' };
const focusCss = (f) => FOCUS_NAMES[f] || (/^\d{1,3}(\.\d+)?% \d{1,3}(\.\d+)?%$/.test(f || '') ? f : '');
const ytId = (v = '') => String(v).match(/(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{6,})/)?.[1];
allWorks.forEach((w) => {
  w.still = w.still || findImage('works', w.slug) || findImage('home/hero', w.slug);
  w.loop = w.loop || findVideo('works', w.slug) || findVideo('home/hero', w.slug);
  w.thumb = w.still ? `/${w.still}` : ytId(w.video) ? `https://i.ytimg.com/vi/${ytId(w.video)}/maxresdefault.jpg` : '';
  // which part of the opening image stays in view when it's cropped, set in the page editor
  try {
    const rows = JSON.parse(readFileSync(join('data', 'galleries', 'artistic', `${w.slug}.json`), 'utf8')).rows || [];
    w.focus = focusCss(rows.find((r) => r.block === 'stage')?.focus);
  } catch { w.focus = ''; }
});
const music = existsSync('data/music.json') ? read('music.json') : null;
const cvExists = (path) => path && existsSync(join('static', path));
const cvLink = (path, label) => (cvExists(path) ? `<a class="cv-link" href="/${esc(path)}">${esc(label)}</a>` : '');
const para = (text, fallback) =>
  text ? text.split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join('\n') : fallback ? `<p class="todo">${esc(fallback)}</p>` : '';

const creditTitle = (c) => {
  const t = c.italic ? `<em>${esc(c.title)}</em>` : esc(c.title);
  // an item without its own page links straight to its outside link, if it has one
  return c.slug ? `<a href="/production/${c.slug}/">${t}</a>` : c.link ? `<a href="${esc(c.link)}" rel="noopener">${t}</a>` : t;
};
const threadTags = (slugs) =>
  slugs.length
    ? `<span class="tags">${slugs
        .map((s) => threadBySlug[s])
        .filter(Boolean)
        .map((t) => `<a class="tag" href="/threads/${t.slug}/">${esc(t.name)}</a>`)
        .join(' ')}</span>`
    : '';

function creditItem(c, { tags = true } = {}) {
  const sub = join_([c.platform, c.director && `Dir. ${c.director}`, c.keyFact]);
  return `<li class="credit">
  <div class="credit-line">${creditTitle(c)}${c.role ? ` · ${esc(c.role)}` : ''} · ${esc(c.years)}</div>
  ${sub || (tags && c.threads.length) ? `<div class="credit-sub">${esc(sub)}${tags ? threadTags(c.threads) : ''}</div>` : ''}
</li>`;
}

function workRow(w, { titleOnly = false } = {}) {
  if (titleOnly)
    return `<li class="work-row work-row-title"${w.still ? ` data-still="/${esc(w.still)}"` : ''}><a href="/artistic/${w.slug}/"><span class="work-title">${esc(w.title)}<span class="work-title-year">, ${esc(w.year)}</span></span></a></li>`;
  return `<li class="work-row" data-formats="${esc(w.formats.join('|'))}"${w.still ? ` data-still="/${esc(w.still)}"` : ''}>
  <a href="/artistic/${w.slug}/">
    <span class="work-title">${esc(w.title)}</span>
    <span class="work-format">${esc(w.formatLine || w.formats.join(', '))}</span>
    <span class="work-year">${esc(w.year)}</span>
  </a>
</li>`;
}

// thin waveform line used as a divider
const WAVE = `<svg class="wave" viewBox="0 0 1184 48" preserveAspectRatio="none" aria-hidden="true"><path d="M0 24 L40 24 L46 14 L52 34 L58 18 L64 30 L70 24 L180 24 L186 8 L192 40 L198 12 L204 36 L210 20 L216 28 L222 24 L420 24 L424 18 L428 30 L432 24 L600 24 L606 4 L612 44 L618 10 L624 38 L630 16 L636 32 L642 22 L648 26 L654 24 L880 24 L884 16 L888 32 L892 24 L1050 24 L1056 12 L1062 36 L1068 20 L1074 28 L1080 24 L1184 24"/></svg>`;

// ---------- moving image ----------
// a muted loop if the work has one, else its still drifting slowly, else an empty dark frame
function mediaEl(w, { eager = false, alt = '' } = {}) {
  if (w.loop)
    return `<video class="media" src="/${esc(w.loop)}"${w.thumb ? ` poster="${esc(w.thumb)}"` : ''}${w.focus ? ` style="object-position:${w.focus}"` : ''} muted loop playsinline preload="${eager ? 'auto' : 'metadata'}" data-autoplay${eager ? ' autoplay' : ''}></video>`;
  if (w.thumb) return `<img class="media drift" src="${esc(w.thumb)}" alt="${esc(alt)}"${w.focus ? ` style="object-position:${w.focus}"` : ''}${eager ? '' : ' loading="lazy"'} decoding="async" onerror="${YT_FALLBACK}">`;
  return `<div class="media media-empty" aria-hidden="true">${WAVE}</div>`;
}
// YouTube's full-HD frame first; the smaller one for videos that don't have it
const YT_FALLBACK = "if(this.src.includes('maxresdefault')){this.src=this.src.replace('maxresdefault','hqdefault')}else{this.style.visibility='hidden'}";
const fmt = (w) => w.formatLine || (w.formats || []).join(', ');
function tile(w) {
  const href = w.href || `/artistic/${w.slug}/`;
  return `<li class="tile">
  <a href="${esc(href)}">
    <div class="tile-media">${mediaEl(w)}</div>
    <div class="tile-cap"><span class="tile-title">${esc(w.title)}</span><span class="tile-meta">${esc(join_([w.year, fmt(w)]))}</span></div>
  </a>
</li>`;
}
const VB_ICON = {
  sound: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2z"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6 6 0 0 1 0 9"/></svg>',
  muted: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2z"/><path d="M11 6l4 4M15 6l-4 4"/></svg>',
  full: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>',
  exit: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4"/></svg>',
};
// Vimeo players without Vimeo's own buttons: a quiet play button, progress bar, time, sound and full screen
const VIMEO_SCRIPT = `<script>
(() => {
  const ICON = ${JSON.stringify(VB_ICON)};
  const frames = [...document.querySelectorAll('iframe[src*="player.vimeo.com"][src*="controls=0"]')];
  if (!frames.length) return;
  const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const s = document.createElement('script');
  s.src = 'https://player.vimeo.com/api/player.js';
  s.onload = () => frames.forEach((f) => {
    const box = f.parentElement;
    box.classList.add('vb', 'vb-paused');
    const ui = document.createElement('div');
    ui.className = 'vb-ui';
    ui.innerHTML = '<button type="button" class="vb-hit" aria-label="Play"></button><span class="vb-big" aria-hidden="true"></span>'
      + '<div class="vb-bar"><button type="button" class="vb-play" aria-label="Play"></button>'
      + '<div class="vb-track"><span class="vb-fill"></span></div><span class="vb-time">0:00</span>'
      + '<button type="button" class="vb-mute" aria-label="Mute">' + ICON.sound + '</button><button type="button" class="vb-full" aria-label="Full screen">' + ICON.full + '</button></div>';
    box.appendChild(ui);
    const p = new Vimeo.Player(f);
    let dur = 0, playing = false;
    p.getDuration().then((d) => { dur = d; ui.querySelector('.vb-time').textContent = fmt(d); });
    const toggle = () => (playing ? p.pause() : p.play()).catch(() => {});
    ui.querySelector('.vb-hit').addEventListener('click', toggle);
    ui.querySelector('.vb-play').addEventListener('click', toggle);
    p.on('play', () => { playing = true; box.classList.remove('vb-paused'); });
    p.on('pause', () => { playing = false; box.classList.add('vb-paused'); });
    p.on('ended', () => { playing = false; box.classList.add('vb-paused'); });
    p.on('timeupdate', (e) => {
      ui.querySelector('.vb-fill').style.width = (e.percent * 100) + '%';
      ui.querySelector('.vb-time').textContent = fmt(e.seconds) + ' / ' + fmt(e.duration);
    });
    ui.querySelector('.vb-track').addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      if (dur) p.setCurrentTime(dur * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    });
    const mute = ui.querySelector('.vb-mute');
    mute.addEventListener('click', () => p.getMuted().then((m) => { p.setMuted(!m); mute.innerHTML = m ? ICON.sound : ICON.muted; mute.setAttribute('aria-label', m ? 'Mute' : 'Unmute'); }));
    const full = ui.querySelector('.vb-full');
    document.addEventListener('fullscreenchange', () => { const on = document.fullscreenElement === box; full.innerHTML = on ? ICON.exit : ICON.full; full.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); });
    ui.querySelector('.vb-full').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else (box.requestFullscreen || box.webkitRequestFullscreen).call(box);
    });
  });
  document.head.appendChild(s);
})();
</script>`;
// a video file kept on the site itself (static/video/...): same quiet controls as the Vimeo players
const LOCAL_VIDEO_SCRIPT = `<script>
(() => {
  const ICON = ${JSON.stringify(VB_ICON)};
  const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  document.querySelectorAll('video.local-video').forEach((v) => {
    const box = v.parentElement;
    v.controls = false;
    box.classList.add('vb', 'vb-paused');
    const ui = document.createElement('div');
    ui.className = 'vb-ui';
    ui.innerHTML = '<button type="button" class="vb-hit" aria-label="Play"></button><span class="vb-big" aria-hidden="true"></span>'
      + '<div class="vb-bar"><button type="button" class="vb-play" aria-label="Play"></button>'
      + '<div class="vb-track"><span class="vb-fill"></span></div><span class="vb-time">0:00</span>'
      + '<button type="button" class="vb-mute" aria-label="Mute">' + ICON.sound + '</button><button type="button" class="vb-full" aria-label="Full screen">' + ICON.full + '</button></div>';
    box.appendChild(ui);
    const $ = (c) => ui.querySelector(c);
    const toggle = () => (v.paused ? v.play().catch(() => {}) : v.pause());
    $('.vb-hit').addEventListener('click', toggle);
    $('.vb-play').addEventListener('click', toggle);
    const meta = () => { $('.vb-time').textContent = fmt(v.duration); };
    v.readyState ? meta() : v.addEventListener('loadedmetadata', meta);
    v.addEventListener('play', () => box.classList.remove('vb-paused'));
    v.addEventListener('pause', () => box.classList.add('vb-paused'));
    v.addEventListener('timeupdate', () => {
      if (!v.duration) return;
      $('.vb-fill').style.width = (v.currentTime / v.duration * 100) + '%';
      $('.vb-time').textContent = fmt(v.currentTime) + ' / ' + fmt(v.duration);
    });
    $('.vb-track').addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      if (v.duration) v.currentTime = v.duration * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    });
    const mute = $('.vb-mute');
    mute.addEventListener('click', () => { v.muted = !v.muted; mute.innerHTML = v.muted ? ICON.muted : ICON.sound; mute.setAttribute('aria-label', v.muted ? 'Unmute' : 'Mute'); });
    const full = $('.vb-full');
    document.addEventListener('fullscreenchange', () => { const on = document.fullscreenElement === box; full.innerHTML = on ? ICON.exit : ICON.full; full.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); });
    full.addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (box.requestFullscreen || box.webkitRequestFullscreen) (box.requestFullscreen || box.webkitRequestFullscreen).call(box);
      else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
    });
  });
})();
</script>`;
// YouTube covers: a click puts the player in place of the still
const YT_SCRIPT = `<script>
document.addEventListener('click', (e) => {
  const b = e.target.closest('.yt-play');
  if (!b) return;
  const c = b.closest('.yt-cover');
  const f = document.createElement('iframe');
  f.src = c.dataset.src;
  f.title = c.dataset.title || 'Video';
  f.allow = 'autoplay; fullscreen; picture-in-picture';
  f.allowFullscreen = true;
  c.replaceWith(f);
});
</script>`;
// plays loops only while they are on screen; nothing moves for people who ask for reduced motion
const AUTOPLAY_SCRIPT = `<script>
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const vids = document.querySelectorAll('video[data-autoplay]');
  if (!('IntersectionObserver' in window)) { vids.forEach((v) => v.play().catch(() => {})); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.target.closest('.slide') && !e.target.closest('.slide.on')) return;
    e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause();
  }), { threshold: 0.25 });
  vids.forEach((v) => io.observe(v));
})();
</script>`;

function workCard(w) {
  const img = w.still
    ? `<img src="/${esc(w.still)}" alt="" loading="lazy">`
    : `<div class="still-placeholder" aria-hidden="true"></div>`;
  return `<li class="work-card" data-formats="${esc(w.formats.join('|'))}">
  <a href="/artistic/${w.slug}/">
    ${img}
    <span class="work-title"><em>${esc(w.title)}</em></span>
    <span class="work-meta">${esc(join_([w.year, (w.formatLine || w.formats.join(', '))]))}</span>
  </a>
</li>`;
}

const MAIL_SCRIPT = `<script>
document.querySelectorAll('.mail-link').forEach((a) => {
  a.addEventListener('click', (e) => {
    e.preventDefault();
    location.href = 'mailto:' + atob(a.dataset.m).split('').reverse().join('');
  });
});
</script>`;

// the email shows only in the About page's Contact section.
// The address is stored encoded (base64 of the reversed address) and only
// decoded in the browser on click, so it never appears in the page source
const emailLink = () =>
  site.contact.emailCode
    ? `<a href="#contact" class="mail-link" data-m="${esc(site.contact.emailCode)}">Email</a>`
    : '';

// the other contact links live in the footer
function contactLinks() {
  const c = site.contact;
  const links = [
    c.bandcamp && `<a href="${esc(c.bandcamp)}" rel="me noopener">Bandcamp</a>`,
    c.soundcloud && `<a href="${esc(c.soundcloud)}" rel="me noopener">SoundCloud</a>`,
    c.imdb && `<a href="${esc(c.imdb)}" rel="me noopener">IMDb</a>`,
    c.instagram && `<a href="${esc(c.instagram)}" rel="me noopener">Instagram</a>`,
    c.linkedin && `<a href="${esc(c.linkedin)}" rel="me noopener">LinkedIn</a>`,
    c.vimeo && `<a href="${esc(c.vimeo)}" rel="me noopener">Vimeo</a>`,
  ].filter(Boolean);
  return links.join(' · ');
}

// visitor statistics (GoatCounter, no cookies): off until data/site.json has the site code,
// and never in the page editor's preview, so editing isn't counted as visits
const STATS_SCRIPT = site.statistics?.goatcounter && !process.env.GALLERY_EDITOR
  ? `<script data-goatcounter="https://${esc(site.statistics.goatcounter)}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>\n`
  : '';

const N = site.names;
const VOICE = { production: 'v-prod', artistic: 'v-art', music: 'v-music' };
const signature = (voice) => {
  if (voice === 'production')
    return `<span class="v-prod">${esc(N.artistic)}</span>`; // Alisa Lyudinshina for production too; Schneider is for music only
  if (voice === 'artistic') return `<span class="v-art">${esc(N.artistic)}</span>`;
  if (voice === 'music') return `<span class="v-music">${esc(N.music)}</span>`;
  return '';
};

// ---------- search engines and link previews ----------
const abs = (path) => new URL(path, site.url).href;
// a page description for search results: whole sentences up to about 160 characters, or the first one cut at a word
const summary = (text = '', max = 160) => {
  const t = String(text).replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const end = Math.max(...['. ', '? ', '! '].map((p) => t.lastIndexOf(p, max - 1)));
  return end >= 60 ? t.slice(0, end + 1) : `${t.slice(0, t.lastIndexOf(' ', max - 1)).replace(/[\s,;:–—-]+$/, '')}…`;
};
// tells search engines that the site, "Alisa Lyudinshina" and "schneider solid" are the same person
const PERSON = {
  '@type': 'Person',
  '@id': abs('/#person'),
  name: site.name,
  alternateName: N.music,
  url: abs('/'),
  description: site.description,
  sameAs: ['imdb', 'instagram', 'soundcloud', 'bandcamp', 'vimeo', 'linkedin'].map((k) => site.contact[k]).filter(Boolean),
};
const personData = () =>
  `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [{ '@type': 'WebSite', '@id': abs('/#website'), url: abs('/'), name: site.name, about: { '@id': PERSON['@id'] } }, PERSON],
  }).replace(/</g, '\\u003c')}</script>`;
const sitemap = []; // every page made by page() with an address of its own

// `path` marks the current menu item; `url` is the page's own address (empty: keep it out of search results)
function page({ title, body, path, url = path, description, image, voice = '', home = false, stage = false }) {
  const fullTitle = title ? `${title} — ${site.name}` : site.homeTitle || site.name;
  const desc = summary(description || site.description);
  if (url) sitemap.push(abs(url));
  const nav = [
    ['/artistic/', A.title, 'v-art'],
    ['/production/', P.title, 'v-prod'],
    ...(music ? [['/music/', 'Music', '']] : []),
    ['/about/', 'About & Contact', ''],
  ]
    .map(([href, label, cls]) => `<a href="${href}" class="${cls}"${path.startsWith(href) ? ' aria-current="page"' : ''}>${esc(label)}</a>`)
    .join('\n      ');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(fullTitle)}</title>
  <meta name="description" content="${esc(desc)}">
  ${url ? `<link rel="canonical" href="${esc(abs(url))}">` : '<meta name="robots" content="noindex">'}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${esc(site.name)}">
  <meta property="og:title" content="${esc(title || fullTitle)}">
  <meta property="og:description" content="${esc(desc)}">${url ? `
  <meta property="og:url" content="${esc(abs(url))}">` : ''}
  <meta property="og:image" content="${esc(abs(image || `/${site.shareImage}`))}">
  <meta name="twitter:card" content="summary_large_image">${home && site.googleVerification ? `
  <meta name="google-site-verification" content="${esc(site.googleVerification)}">` : ''}${home || url === '/about/' ? `
  ${personData()}` : ''}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500&family=JetBrains+Mono&display=swap">
  <link rel="stylesheet" href="/css/style.css?v=${CSS_VERSION}">
</head>
<body class="${join_([home && 'is-home', stage && 'has-stage', voice && `voice-${voice}`], ' ')}">
  <header class="site-header">
    <a class="site-title" href="/" aria-label="Home">${home ? `<span class="v-art">${esc(site.name)}</span>` : signature(voice) || `<span class="v-art">${esc(site.name)}</span>`}</a>${home ? '' : `
    <a class="home-link" href="/">← Home</a>`}
    <nav>
      ${nav}
    </nav>
  </header>
  <main>
${body}
  </main>
  <footer class="site-footer">
    <p>${contactLinks()}</p>
    <p class="legal">© ${new Date().getFullYear()} ${esc(site.name)}. All rights reserved.</p>
  </footer>
${AUTOPLAY_SCRIPT}
${VIMEO_SCRIPT}
${LOCAL_VIDEO_SCRIPT}
${YT_SCRIPT}
${STATS_SCRIPT}</body>
</html>
`;
}

function write(path, html) {
  const file = join(OUT, path, path.endsWith('.html') ? '' : 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

// ---------- home ----------
const HERO_LINE = ['Memory, resonance', 'and place'];

// Home hero pool: every image or short video in static/images/home/hero/, named after a work's slug
// (sepe.jpg, sepe-2.jpg, passing.mp4 ...). One is picked at random on each visit.
const HERO_DIR = 'images/home/hero';
const HERO_EXT = /\.(jpe?g|png|webp|mp4|webm)$/i;
// a video can have a sharper twin named <name>.hd.mp4 (e.g. hagar-who-carries-stones.hd.mp4): the page
// starts with the light file and quietly switches to the HD one on larger screens once it can play through
const HD_EXT = /\.hd\.(mp4|webm)$/i;
function heroPool() {
  const dir = join('static', HERO_DIR);
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir);
  return files
    .filter((f) => HERO_EXT.test(f) && !HD_EXT.test(f))
    .sort()
    .map((f) => {
      const slug = f.replace(HERO_EXT, '').replace(/-\d+$/, '');
      const w = allWorks.find((x) => x.slug === slug && x.visible);
      if (!w) { console.warn(`hero: no visible work for ${f} (name it after a work's slug)`); return null; }
      const video = /\.(mp4|webm)$/i.test(f);
      const hd = video && files.find((x) => x === f.replace(/\.(mp4|webm)$/i, '.hd.$1'));
      return { src: `/${HERO_DIR}/${f}`, hd: hd ? `/${HERO_DIR}/${hd}` : '', video, href: `/artistic/${w.slug}/`, title: w.title, year: w.year };
    })
    .filter(Boolean);
}

// Full-screen stage: every file in the hero folder becomes a slide; they crossfade in turn,
// starting from a different one on each visit.
function home() {
  const pool = heroPool();
  const slides = pool.map((h, i) => {
    const w = allWorks.find((x) => `/artistic/${x.slug}/` === h.href);
    const media = h.video
      ? `<video class="media" src="${esc(h.src)}"${w && w.thumb ? ` poster="${esc(w.thumb)}"` : ''}${h.hd ? ` data-hd="${esc(h.hd)}"` : ''} muted loop playsinline preload="${i ? 'none' : 'auto'}" data-autoplay${i ? '' : ' autoplay'}></video>`
      : `<img class="media drift" src="${esc(h.src)}" alt=""${i ? ' loading="lazy"' : ''} decoding="async">`;
    return `<div class="slide${i ? '' : ' on'}" data-title="${esc(h.title)}" data-year="${esc(h.year)}" data-href="${esc(h.href)}" data-format="${esc(w ? fmt(w) : '')}" data-video="${h.video ? 1 : ''}">${media}</div>`;
  });
  const first = pool[0];
  const firstW = first && allWorks.find((x) => `/artistic/${x.slug}/` === first.href);
  const pad = (n) => String(n).padStart(2, '0');
  const sel = works.slice(0, 7);
  return `<section class="stage bleed" aria-label="Selected work">
  <div class="slides">${slides.join('\n')}</div>
  <div class="stage-cap">
    <div class="stage-work">
      ${pool.length > 1 ? `<p class="stage-count"><span class="stage-i">01</span> / ${pad(pool.length)}</p>` : ''}
      ${first ? `<p class="stage-title"><a href="${esc(first.href)}">${esc(first.title)}</a></p>
      <p class="stage-meta">${esc(join_([first.year, firstW ? fmt(firstW) : '']))}</p>` : ''}
    </div>
    <h1 class="stage-line">${esc(HERO_LINE[0])} <em>${esc(HERO_LINE[1])}</em></h1>
  </div>
  <a class="stage-down" href="#works" aria-label="Scroll to works">↓</a>
</section>
${pool.length > 1 ? `<script>
(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const cap = document.querySelector('.stage-work');
  const n = slides.length;
  let i = Math.floor(Math.random() * n);
  try { const s = sessionStorage.getItem('stage'); if (s !== null) i = (Number(s) + 1) % n || 0; } catch (e) {}
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = (k) => {
    i = (k + n) % n;
    try { sessionStorage.setItem('stage', i); } catch (e) {}
    slides.forEach((s, j) => {
      s.classList.toggle('on', j === i);
      const v = s.querySelector('video');
      if (!v) return;
      if (j === i && !still) { v.preload = 'auto'; v.currentTime = 0; v.play().catch(() => {}); } else v.pause();
    });
    const d = slides[i].dataset;
    cap.querySelector('.stage-i').textContent = String(i + 1).padStart(2, '0');
    cap.querySelector('.stage-title a').textContent = d.title;
    cap.querySelector('.stage-title a').href = d.href;
    cap.querySelector('.stage-meta').textContent = [d.year, d.format].filter(Boolean).join(' · ');
  };
  show(i);
  if (still) return;
  let t;
  const next = () => { clearTimeout(t); t = setTimeout(() => { show(i + 1); next(); }, slides[i].dataset.video ? 28000 : 14000); };
  next();
  document.querySelector('.stage').addEventListener('click', (e) => { if (e.target.closest('a')) return; show(i + 1); next(); });
})();
</script>` : ''}
${pool.some((h) => h.hd) ? HD_SWAP_SCRIPT : ''}
<section class="home-works" id="works">
  <h2><a href="/artistic/">Selected works</a></h2>
  <ul class="tiles">${sel.map(tile).join('\n')}</ul>
  <p class="home-more"><a href="/artistic/">Show more →</a></p>
</section>
<nav class="doors" aria-label="Sections">
  <a class="door" href="/artistic/"><span class="door-title">${esc(A.title)} →</span><span class="door-line">${esc(A.intro)}</span></a>
  <a class="door" href="/production/"><span class="door-title">${esc(P.title)} →</span><span class="door-line">${esc(P.intro)}</span></a>
  ${music ? `<a class="door" href="/music/"><span class="door-title">Music →</span><span class="door-line">${esc(music.line)}</span></a>` : ''}
</nav>
<nav class="threads-strip" aria-label="Threads">${threads.map((t) => `<a href="/threads/${t.slug}/">${esc(t.name)}</a>`).join('')}</nav>`;
}

// HD twin of a hero video: once its slide is showing and the light file plays, load the HD file in a hidden
// element; when it can play through, lay it over the light one at the same moment and drop the light one.
// Phones, touch screens, data saver and slow connections keep the light file.
const HD_SWAP_SCRIPT = `<script>
(() => {
  const c = navigator.connection || {};
  if (matchMedia('(max-width: 900px), (hover: none) and (pointer: coarse), (prefers-reduced-motion: reduce)').matches) return;
  if (c.saveData || /(^|-)2g|3g/.test(c.effectiveType || '')) return;
  document.querySelectorAll('video[data-hd]').forEach((light) => {
    const slide = light.closest('.slide');
    let started = false;
    const start = () => {
      if (started || (slide && !slide.classList.contains('on'))) return;
      started = true;
      const hd = light.cloneNode(false);
      hd.removeAttribute('data-hd');
      hd.removeAttribute('autoplay');
      hd.src = light.dataset.hd;
      hd.preload = 'auto';
      hd.muted = true;
      hd.style.visibility = 'hidden';
      light.after(hd);
      hd.addEventListener('canplaythrough', () => {
        const playing = !light.paused;
        hd.currentTime = (light.currentTime + (playing ? 0.15 : 0)) % (hd.duration || Infinity);
        hd.addEventListener('seeked', () => {
          const done = () => { hd.style.visibility = ''; light.remove(); };
          if (!playing) return done();
          hd.play().then(() => (hd.requestVideoFrameCallback ? hd.requestVideoFrameCallback(done) : requestAnimationFrame(done))).catch(() => hd.remove());
        }, { once: true });
      }, { once: true });
      hd.addEventListener('error', () => hd.remove(), { once: true });
    };
    const kick = () => (light.readyState > 2 && !light.paused ? start() : light.addEventListener('playing', start, { once: true }));
    kick();
    if (slide) new MutationObserver(() => slide.classList.contains('on') && kick()).observe(slide, { attributes: true, attributeFilter: ['class'] });
  });
})();
</script>`;

// shows a work's still faintly behind the list while its row is hovered
const STILL_SCRIPT = `<div class="still-peek" aria-hidden="true"></div>
<script>
(() => {
  const peek = document.querySelector('.still-peek');
  if (!peek) return;
  document.querySelectorAll('.work-row[data-still]').forEach((row) => {
    row.addEventListener('mouseenter', () => { peek.style.backgroundImage = 'url(' + row.dataset.still + ')'; peek.classList.add('on'); });
    row.addEventListener('mouseleave', () => peek.classList.remove('on'));
  });
})();
</script>`;

// ---------- production ----------
function production() {
  const blocks = groups
    .map((g) => {
      const items = credits.filter((c) => c.group === g).sort((a, b) => b.sortYear - a.sortYear);
      if (!items.length) return '';
      return `<section class="credit-group">
  <h2>${esc(g)}</h2>
  <ul class="credit-list">${items.map((c) => creditItem(c)).join('\n')}</ul>
</section>`;
    })
    .join('\n');
  return `<h1>${esc(P.title)}</h1>
${P.method ? `<div class="method">${para(P.method)}</div>
` : ''}${blocks}
<p class="section-foot">${cvLink(P.cv, 'Download CV — Production & Research')}</p>`;
}

// ---------- artistic index ----------
// the collective sits in the works list, placed by its last year
function indexRows() {
  const c = collective;
  if (!c) return works;
  const sortYear = Number(c.sortYear || String(c.years).match(/\d{4}(?!.*\d{4})/)?.[0] || 0);
  // its tile uses the opening image or loop from the page editor (static/images/works/<slug>.*), with the same crop
  const still = c.still || findImage('works', c.slug), loop = findVideo('works', c.slug);
  const focus = focusCss(((readGallery(galleryKey('artistic', c.slug)) || {}).rows || []).find((r) => r.block === 'stage')?.focus);
  const row = { slug: c.slug, title: c.title, year: c.years, formats: c.formats || ['Performance'], formatLine: c.formatLine || 'Performance group', still, loop, focus, thumb: still ? `/${still}` : '', sortYear };
  const i = works.findIndex((w) => (w.sortYear || 0) < sortYear);
  return i < 0 ? [...works, row] : [...works.slice(0, i), row, ...works.slice(i)];
}
function artisticIndex() {
  const c = collective;
  return `<h1>${esc(A.title)}</h1>
${A.method ? `<div class="method">${para(A.method)}</div>
` : ''}<ul class="tiles tiles-index">${indexRows().map(tile).join('\n')}</ul>
<div class="more-wrap"><button type="button" class="more" hidden>Show more<span class="more-arrow" aria-hidden="true">↓</span></button></div>
<script>
(() => {
  // shows the works three rows at a time with a Show more button
  const ROWS = 3;
  const list = document.querySelector('.tiles-index');
  const tiles = [...list.querySelectorAll('.tile')];
  const more = document.querySelector('.more');
  let rows = ROWS;
  const cols = () => getComputedStyle(list).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
  const render = () => {
    const limit = rows * cols();
    tiles.forEach((t, i) => { t.hidden = i >= limit; });
    more.hidden = tiles.length <= limit;
  };
  more.addEventListener('click', () => {
    const first = tiles.findIndex((t) => t.hidden);
    rows += ROWS; render();
    const a = tiles[first] && tiles[first].querySelector('a');
    if (a) a.focus({ preventScroll: true });
  });
  addEventListener('resize', render);
  render();
})();
</script>
<p class="section-foot">${cvLink(A.cv, 'Download CV — Artistic Practice')}</p>`;
}

// ---------- project page ----------
function related(item, kind) {
  // artwork pages relate only to other artworks, never to production credits
  const pool = works.filter((w) => !(kind === 'work' && w.slug === item.slug)).map((w) => ({ kind: 'work', w }));
  const hits = pool.filter((p) => (p.w || p.c).threads.some((t) => item.threads.includes(t)));
  // prefer the other section first, then cap at three
  hits.sort((a, b) => (a.kind === kind) - (b.kind === kind));
  return hits.slice(0, 3);
}
const relatedItem = (r) =>
  r.kind === 'work'
    ? `<li><a href="/artistic/${r.w.slug}/"><em>${esc(r.w.title)}</em></a>, ${esc(r.w.year)}</li>`
    : `<li>${creditTitle(r.c)} <span class="section-mark">${esc(P.title)}</span></li>`;

// hide the title, channel name and avatar on embedded players (YouTube no longer lets a site hide its title bar)
// controls=0 also hides Vimeo's like / watch later / share buttons on the right; VIMEO_SCRIPT draws our own plain controls
const VIMEO_CLEAN = 'title=0&byline=0&portrait=0&dnt=1&controls=0';
const YT_CLEAN = 'rel=0&iv_load_policy=3&playsinline=1';

// YouTube: first a cover (the video's own still or the page's chosen still) with the same thin play button as the
// Vimeo players, so no YouTube title bar or channel name shows; a click swaps in the player, already playing
// (a video without an HD cover gets YouTube's grey 120 px placeholder, which loads without an error: use the smaller cover)
const ytCover = (id, title, still = '', extra = '') => {
  const img = still ? `/${esc(still)}` : `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
  const src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&${extra}${YT_CLEAN}`;
  return `<div class="yt-cover" data-src="${esc(src)}" data-title="${esc(title)}"><img src="${img}" alt="" loading="lazy" decoding="async" onerror="if(this.src.includes('maxresdefault')){this.src=this.src.replace('maxresdefault','hqdefault')}" onload="if(this.naturalWidth===120&&this.src.includes('maxresdefault')){this.src=this.src.replace('maxresdefault','hqdefault')}"><button type="button" class="yt-play" aria-label="Play video: ${esc(title)}"></button></div>`;
};

function embed(w) {
  const v = String(w.video || '');
  const vimeo = v.match(/vimeo\.com\/(\d+)/)?.[1];
  const yt = v.match(/(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{6,})/)?.[1];
  const frame = (src) =>
    `<div class="embed"><iframe src="${src}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy" title="${esc(w.title)}"></iframe></div>`;
  const dm = v.match(/dailymotion\.com\/(?:embed\/)?video\/([\w]+)/)?.[1];
  if (vimeo) return frame(`https://player.vimeo.com/video/${vimeo}?${VIMEO_CLEAN}`);
  if (/^\/video\/.+\.(mp4|webm)$/i.test(v)) return `<div class="embed"><video class="local-video" src="${esc(v)}"${w.coverStill || w.still ? ` poster="/${esc(w.coverStill || w.still)}"` : ''} controls playsinline preload="metadata" title="${esc(w.title)}"></video></div>`;
  if (dm) return frame(`https://www.dailymotion.com/embed/video/${dm}?ui-start-screen-info=false&queue-enable=false`);
  if (yt) return `<div class="embed">${ytCover(yt, w.title, w.coverStill)}</div>`;
  if (w.audioEmbed)
    return `<div class="embed embed-audio"><iframe src="${esc(w.audioEmbed)}" title="${esc(w.title)}" loading="lazy"></iframe></div>`;
  if (w.still) return `<img class="hero" src="/${esc(w.still)}" alt="${esc(w.title)}">`;
  return '';
}

// One exhibition as a stand-alone block: kind, title, venue, address, dates, curator.
function exItem(e) {
  const venue = e.address ? e.venue : join_([e.venue, e.city], ', ');
  const line = (cls, v) => (v ? `<span class="${cls}">${esc(v)}</span>` : '');
  return `<div class="ex-item">${line('ex-kind', e.kind)}${
    e.link ? `<a class="ex-title" href="${esc(e.link)}" rel="noopener">${esc(e.title)}</a>` : line('ex-title', e.title)
  }${line('ex-venue', venue)}${line('ex-addr', e.address)}${line('ex-when', e.dates || e.year)}${
    e.curator ? line('ex-cur', `${/,/.test(e.curator) ? 'Curators' : 'Curator'}: ${e.curator}`) : ''
  }</div>`;
}

function workPage(w, i) {
  const prev = works[i - 1];
  const next = works[i + 1];
  const ex = w.exhibitions.map((id) => exhibitionById[id]).filter(Boolean);
  const rel = related(w, 'work');
  const meta = esc(join_([w.year, (w.formatDetail || w.formatLine || w.formats.join(', ')), w.duration]));
  const key = galleryKey('artistic', w.slug);
  const hasStage = !!(w.loop || w.thumb);
  const stageOn = hasStage && !((readGallery(key) || {}).rows || []).some((r) => r.block === 'stage' && r.hidden);
  const creditsHtml = w.credits && w.credits.length
    ? `<section><h2>Credits</h2><ul>${w.credits.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></section>`
    : w.role || w.collaborators.length
    ? `<section><h2>Credits</h2><ul>${
        w.role ? `<li>${esc(w.role)}: ${esc(w.creditedAs)}</li>` : ''
      }${w.collaborators.map((c) => `<li>${esc(/:/.test(c) ? c : `With ${c}`)}</li>`).join('')}</ul></section>`
    : '';
  const blocks = [
    { id: 'stage', label: 'Opening image with title (full screen)', preview: w.loop ? `loop: ${w.loop.split('/').pop()}` : w.still ? w.still.split('/').pop() : w.thumb ? 'frame from YouTube' : 'no image yet: add one to open the page full screen', image: w.thumb, video: !!(w.video && !w.audioEmbed), html: '' },
    { id: 'video', label: w.video ? 'Main video' : 'Audio player', preview: w.video || w.audioEmbed, html: w.video || w.audioEmbed ? embed(w) : stageOn ? '' : embed(w) },
    { id: 'description', label: 'Description (with exhibitions on the right)', preview: w.description, html: ex.length
      ? `<div class="desc-row"><div class="description">${para(w.description, 'Description to come.')}</div><aside class="ex-side" aria-label="Exhibitions">${ex.map(exItem).join('')}</aside></div>`
      : `<div class="description">${para(w.description, 'Description to come.')}</div>` },
    { id: 'videos', label: 'More videos', preview: (w.videos || []).map((v) => v.title).join(' · '), html: (w.videos || []).map((v) => `<section class="episode"><h3 class="credit-block">${esc(v.title)}</h3>${embed({ title: v.title, video: v.video })}${v.text ? `<div class="description">${para(v.text)}</div>` : ''}</section>`).join('') },
    { id: 'links', label: 'Links', preview: (w.links || []).map((l) => l.label).join(' · '), html: linkList(w.links), anchor: true },
    { id: 'curator', label: "Curator's note", preview: w.curatorNote, html: w.curatorNote ? `<section class="curator-note"><h2>Curator's note</h2>${para(w.curatorNote)}</section>` : '' },
    { id: 'credits', label: 'Credits', preview: (w.credits || []).join(' · '), html: creditsHtml },
    { id: 'specs', label: 'Technical specs', preview: w.techSpecs, html: w.techSpecs ? `<section><h2>Technical specs</h2>${para(w.techSpecs)}</section>` : '' },
    { id: 'exhibitions', label: 'Exhibitions & screenings', preview: ex.map((e) => e.title).join(' · '), html: '' }, // shown beside the description
    { id: 'related', label: 'Related', preview: w.threads.join(' · '), html: w.threads.length ? `<section class="related"><h2>Related</h2><p>${threadTags(w.threads)}</p>${rel.length ? `<ul>${rel.map(relatedItem).join('')}</ul>` : ''}</section>` : '' },
  ].filter(Boolean);
  const body = `${stageOn ? `<section class="work-stage bleed">
  ${mediaEl(w, { eager: true, alt: w.title })}
  <header class="work-stage-cap">
    <h1>${esc(w.title)}</h1>
    <p class="work-meta">${meta}</p>
  </header>
</section>
` : ''}<article class="work">
  ${stageOn ? '' : `<header>
    <h1><em>${esc(w.title)}</em></h1>
    <p class="work-meta">${meta}</p>
  </header>`}
  ${pageBody(key, blocks)}
  <nav class="prev-next">
    ${prev ? `<a href="/artistic/${prev.slug}/">← <em>${esc(prev.title)}</em></a>` : '<span></span>'}
    ${next ? `<a href="/artistic/${next.slug}/"><em>${esc(next.title)}</em> →</a>` : '<span></span>'}
  </nav>
</article>`;
  return { body, stage: stageOn };
}

// ---------- photo galleries ----------
// A page's gallery lives in data/galleries/<artistic|production>/<slug>.json and its photos in
// static/images/gallery/<artistic|production>/<slug>/. Edit both with the gallery editor:
// `node tools/gallery-editor.mjs`. Each row has a layout and one or more photos (or short .mp4 loops).
const GALLERY_LAYOUTS = ['full', 'wide', 'centre', 'left', 'right', 'row', 'grid', 'slides', 'stack-left', 'stack-right', 'big-left', 'big-right'];
const GALLERY_ASPECTS = { '3:2': '3 / 2', '4:3': '4 / 3', '1:1': '1 / 1', '4:5': '4 / 5', '2:3': '2 / 3', '16:9': '16 / 9' };
const VIDEO_EXT = ['mp4', 'webm', 'mov'];

// width and height of a jpg/png/webp/gif, read from its header (JPEG rotation from EXIF counts)
function imageSize(file) {
  let b;
  try { b = readFileSync(file); } catch { return null; }
  if (b.length < 30) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') { const n = b.readUInt32LE(21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
    return null;
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2, turn = false;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    const len = b.readUInt16BE(i + 2);
    if (m === 0xe1 && b.toString('ascii', i + 4, i + 8) === 'Exif') {
      try {
        const t = i + 10, le = b.toString('ascii', t, t + 2) === 'II';
        const u16 = (o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
        const u32 = (o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
        const ifd = t + u32(t + 4);
        for (let k = 0, n = u16(ifd); k < n; k++) {
          const e = ifd + 2 + k * 12;
          if (u16(e) === 0x0112) turn = u16(e + 8) >= 5;
        }
      } catch {}
    }
    if ((m >= 0xc0 && m <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(m)) {
      const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7);
      return turn ? { w: h, h: w } : { w, h };
    }
    i += 2 + len;
  }
  return null;
}

const galleryKey = (kind, slug) => `${kind}/${slug}`;
function readGallery(key) {
  const f = join('data', 'galleries', `${key}.json`);
  if (!existsSync(f)) return null;
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { console.warn(`! ${f}: ${e.message}`); return null; }
}

// a Vimeo or YouTube link as a gallery item: the player, 16:9
function embedSrc(url) {
  const v = String(url || '');
  const vimeo = v.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];
  const yt = ytId(v) || v.match(/youtube\.com\/(?:shorts|embed)\/([\w-]{6,})/)?.[1];
  if (vimeo) return `https://player.vimeo.com/video/${vimeo}?${VIMEO_CLEAN}`;
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt}?enablejsapi=1&${YT_CLEAN}`;
  return '';
}
function galleryItem(key, it, { aspect = '', eager = false } = {}) {
  if (it.url) {
    const src = embedSrc(it.url);
    if (!src) return '';
    const ytv = src.includes('youtube-nocookie') ? src.match(/embed\/([\w-]+)/)[1] : '';
    if (ytv) return `<figure class="g-item g-embed" style="--r:1.7778;${aspect ? `--a:${aspect};` : ''}"><div class="g-media">${ytCover(ytv, it.title || it.caption || 'Video', '', 'enablejsapi=1&')}</div>${it.caption ? `<figcaption>${esc(it.caption)}</figcaption>` : ''}</figure>`;
    return `<figure class="g-item g-embed" style="--r:1.7778;${aspect ? `--a:${aspect};` : ''}"><div class="g-media"><iframe src="${esc(src)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy" title="${esc(it.title || it.caption || 'Video')}"></iframe></div>${it.caption ? `<figcaption>${esc(it.caption)}</figcaption>` : ''}</figure>`;
  }
  const rel = `images/gallery/${key}/${it.file}`;
  if (!existsSync(join('static', rel))) return '';
  const isVideo = VIDEO_EXT.includes(it.file.split('.').pop().toLowerCase());
  const size = isVideo ? null : imageSize(join('static', rel));
  const ratio = it.ratio || (size ? size.w / size.h : 16 / 9);
  const pos = focusCss(it.focus) ? `object-position:${focusCss(it.focus)};` : '';
  const style = `--r:${ratio.toFixed(4)};${aspect ? `--a:${aspect};` : ''}`;
  const media = isVideo
    ? `<video src="/${esc(rel)}" muted loop playsinline preload="metadata" data-autoplay${pos ? ` style="${pos}"` : ''}></video>`
    : `<img src="/${esc(rel)}" alt="${esc(it.alt || it.caption || '')}"${size ? ` width="${size.w}" height="${size.h}"` : ''}${eager ? '' : ' loading="lazy"'} decoding="async"${pos ? ` style="${pos}"` : ''}>`;
  return `<figure class="g-item" style="${style}" data-file="${esc(it.file)}"><div class="g-media">${media}</div>${it.caption ? `<figcaption>${esc(it.caption)}</figcaption>` : ''}</figure>`;
}

// The page's own parts (video, description, credits…) are blocks; photo rows and text blocks sit
// among them. A page's file in data/galleries/ lists them all in order. Without one, or for parts
// it doesn't name yet, the usual order applies, with photos and text before the `anchor` block.
const editorPages = {};
function pageLayout(key, blocks) {
  const rows = (readGallery(key) || {}).rows || [];
  const named = rows.some((r) => r.layout === 'block');
  let seq;
  if (named) {
    const have = new Set(blocks.map((b) => b.id));
    seq = rows.filter((r) => r.layout !== 'block' || have.has(r.block));
    const listed = new Set(seq.filter((r) => r.layout === 'block').map((r) => r.block));
    blocks.forEach((b) => { if (!listed.has(b.id)) seq.push({ layout: 'block', block: b.id }); });
  } else {
    seq = [];
    let placed = false;
    blocks.forEach((b) => {
      if (b.anchor && !placed) { seq.push(...rows); placed = true; }
      seq.push({ layout: 'block', block: b.id });
    });
    if (!placed) seq.push(...rows);
  }
  // the opening video stays at the top
  seq.sort((x, y) => (y.block === 'stage') - (x.block === 'stage'));
  return { seq };
}

// space above and below any block: none, S, M, L, XL (unset = the usual spacing)
const SPACE = { 0: '0px', s: '0.75rem', m: '1.75rem', l: 'clamp(2.5rem, 6vw, 4rem)', xl: 'clamp(4rem, 10vw, 7rem)' };
const spaceVars = (r) => {
  const above = r.above ?? (r.space === 'tight' ? '0' : r.space === 'loose' ? 'l' : undefined);
  return `${SPACE[above] ? `--above:${SPACE[above]};` : ''}${SPACE[r.below] ? `--below:${SPACE[r.below]};` : ''}`;
};
const styleAttr = (css) => (css ? ` style="${css}"` : '');
// width of any block as a share of the page width (or full screen), and where it sits
const boxAttrs = (r) => {
  const w = r.width === 'full' ? 'full' : Number(r.width) > 0 && Number(r.width) <= 100 ? Math.round(Number(r.width)) : 0;
  const al = ['centre', 'right'].includes(r.align) ? r.align : '';
  return {
    css: `${spaceVars(r)}${w && w !== 'full' ? `--w:${w}%;` : ''}`,
    attrs: `${w ? ` data-w="${w}"` : ''}${al && w !== 'full' ? ` data-align="${al}"` : ''}`,
    bleed: w === 'full' ? ' bleed' : '',
  };
};

function pageBody(key, blocks) {
  const { seq } = pageLayout(key, blocks);
  const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));
  if (process.env.GALLERY_EDITOR) {
    editorPages[key] = {
      rows: seq,
      blocks: Object.fromEntries(blocks.map((b) => [b.id, { label: b.label, preview: String(b.preview || '').slice(0, 140), empty: b.id !== 'stage' && !b.html, image: b.image, video: b.video }])),
    };
  }
  const out = [];
  let run = [], slides = false;
  const flush = () => {
    if (run.length) out.push(`<section class="gallery flow-item" aria-label="Photos">
  ${run.join('\n  ')}
</section>`);
    run = [];
  };
  seq.forEach((r, i) => {
    if (r.layout === 'block') {
      const b = byId[r.block];
      if (!b || r.hidden || !b.html) return;
      flush();
      if (b.html.includes(' data-slides')) slides = true;
      const x = boxAttrs(r);
      out.push(`<div class="page-block flow-item${x.bleed}" data-g-row="${i}"${x.attrs}${styleAttr(x.css)}>${b.html}</div>`);
      return;
    }
    if (r.layout === 'text') {
      if (!r.text && !r.heading) return;
      flush();
      const x = boxAttrs(r);
      out.push(`<div class="g-text description flow-item${x.bleed}" data-g-row="${i}"${x.attrs}${styleAttr(x.css)}>${r.heading ? `<h2>${esc(r.heading)}</h2>` : ''}${para(r.text)}</div>`);
      return;
    }
    let layout = GALLERY_LAYOUTS.includes(r.layout) ? r.layout : 'wide';
    const items = (r.items || []).filter((it) => it && (it.url ? embedSrc(it.url) : it.file && existsSync(join('static', 'images', 'gallery', key, it.file))));
    // single-photo layouts show the first photo, large + small the first two
    const keep = ['full', 'wide', 'centre', 'left', 'right'].includes(layout) ? 1 : layout.startsWith('big-') ? 2 : Infinity;
    items.splice(keep);
    if (layout.startsWith('big-') && items.length < 2) layout = 'wide';
    const aspect = layout === 'grid' || layout === 'slides' ? GALLERY_ASPECTS[r.aspect] || GALLERY_ASPECTS['3:2'] : '';
    const html = items.map((it) => galleryItem(key, it, { aspect })).filter(Boolean);
    if (!html.length) return;
    if (layout === 'slides') {
      slides = true;
      const players = items.some((it) => it.url);
      const x = boxAttrs(r);
      run.push(`<div class="g-row gl-slides${r.fit === 'crop' ? ' g-crop' : ''}${players ? ' g-players' : ''}${x.bleed}" data-g-row="${i}" data-slides${x.attrs}${styleAttr(x.css)}>
    <div class="g-track"><div class="g-items" tabindex="0" aria-label="Slideshow">${html.join('')}</div>${html.length > 1 ? `<button class="g-prev" aria-label="Previous photo">←</button><button class="g-next" aria-label="Next photo">→</button>` : ''}</div>
    <p class="g-count">${html.length > 1 ? `1 / ${html.length}` : ''}</p>${r.caption ? `\n    <p class="g-caption">${esc(r.caption)}</p>` : ''}
  </div>`);
      return;
    }
    if (layout.startsWith('stack-') && html.length > 1) {
      // one large photo beside a column of the others, nothing cropped: the column's width is
      // chosen so that its photos, stacked, come out exactly as tall as the large one
      const ratio = (it) => {
        if (it.url) return 16 / 9;
        const f = join('static', 'images', 'gallery', key, it.file);
        const sz = VIDEO_EXT.includes(it.file.split('.').pop().toLowerCase()) ? null : imageSize(f);
        return sz ? sz.w / sz.h : 16 / 9;
      };
      const kept = items.filter((it) => galleryItem(key, it));
      // big width W, column width w, gap g: W / rBig = w * sum(1 / r) + (n - 1) * g, and W + g + w = 100%
      const rb = ratio(kept[0]), sum = kept.slice(1).reduce((a, it) => a + 1 / ratio(it), 0), n = kept.length - 1;
      const x = boxAttrs(r);
      const big = html[0], col = `<div class="g-stack" style="width:calc((100% - var(--g-gap) * ${(1 + rb * (n - 1)).toFixed(4)}) / ${(1 + rb * sum).toFixed(4)})">${html.slice(1).join('')}</div>`;
      run.push(`<div class="g-row gl-stack gl-${layout}${x.bleed}" data-g-row="${i}"${x.attrs}${styleAttr(x.css)}>
    <div class="g-items">${layout === 'stack-left' ? big + col : col + big}</div>${r.caption ? `\n    <p class="g-caption">${esc(r.caption)}</p>` : ''}
  </div>`);
      return;
    }
    const x = boxAttrs(r);
    const cols = `${x.attrs}${styleAttr(`${layout === 'grid' ? `--cols:${Math.min(Number(r.columns) || Math.min(html.length, 3), 6)};` : ''}${x.css}`)}`;
    run.push(`<div class="g-row gl-${layout}${layout === 'full' && !x.bleed ? ' bleed' : ''}${x.bleed}" data-g-row="${i}"${cols}>
    <div class="g-items">${html.join('')}</div>${r.caption ? `\n    <p class="g-caption">${esc(r.caption)}</p>` : ''}
  </div>`);
  });
  flush();
  if (slides) out.push(SLIDES_SCRIPT);
  return `<div class="page-flow">
  ${out.join('\n  ')}
  </div>`;
}

// slideshow rows: arrows, keys and the counter; swiping is the browser's own scroll
const SLIDES_SCRIPT = `<script>
document.querySelectorAll('[data-slides]').forEach((row) => {
  const track = row.querySelector('.g-items');
  const n = track.children.length;
  const count = row.querySelector('.g-count');
  const texts = row.querySelectorAll('.g-text-slide');
  const at = () => Math.round(track.scrollLeft / track.clientWidth);
  const go = (k) => track.scrollTo({ left: ((k + n) % n) * track.clientWidth, behavior: 'smooth' });
  row.querySelector('.g-prev')?.addEventListener('click', () => go(at() - 1));
  row.querySelector('.g-next')?.addEventListener('click', () => go(at() + 1));
  track.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); go(at() - 1); } if (e.key === 'ArrowRight') { e.preventDefault(); go(at() + 1); } });
  let shown = 0;
  track.addEventListener('scroll', () => {
    if (count && n > 1) count.textContent = (at() + 1) + ' / ' + n;
    if (at() === shown) return;
    // a video that slides away stops playing
    const f = track.children[shown]?.querySelector('iframe');
    if (f) { f.contentWindow.postMessage('{"method":"pause"}', '*'); f.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*'); }
    shown = at();
    texts.forEach((t, k) => t.classList.toggle('on', k === shown));
  }, { passive: true });
});
</script>`;

// ---------- production work page ----------
// Episodes run down the page, each with its heading, player and text. Those marked `"slideshow": true`
// share one slideshow instead: the heading and text under the arrows change with the video.
function episodeList(episodes = []) {
  const intro = (e) => (e.intro ? `<div class="description episode-intro">${para(e.intro)}</div>` : '');
  const text = (e) => `<h3 class="credit-block">${esc(e.title)}</h3>${e.text ? `<div class="description">${para(e.text)}</div>` : ''}`;
  const slides = episodes.filter((e) => e.slideshow && embedSrc(e.video));
  if (slides.length < 2) slides.length = 0;
  return episodes.map((e) => {
    // `"titleBelow": true`: the title is a small line under the video, like a slideshow caption
    if (e.titleBelow) return `${intro(e)}<section class="episode">${embed({ title: e.title, video: e.video, still: e.video ? e.still : '' })}<p class="g-caption embed-caption">${esc(e.title)}</p>${e.text ? `<div class="description">${para(e.text)}</div>` : ''}</section>`;
    if (!slides.includes(e)) return `${intro(e)}<section class="episode"><h3 class="credit-block">${esc(e.title)}</h3>${embed({ title: e.title, video: e.video, still: e.video ? e.still : '' })}${e.text ? `<div class="description">${para(e.text)}</div>` : ''}</section>`;
    if (e !== slides[0]) return '';
    const players = slides.map((x) => galleryItem('', { url: x.video, title: x.title }, { aspect: '16 / 9' })).join('');
    return `${slides.map(intro).join('')}<section class="episode gl-slides g-players" data-slides>
    <div class="g-track"><div class="g-items" tabindex="0" aria-label="Video slideshow">${players}</div><button class="g-prev" aria-label="Previous video">←</button><button class="g-next" aria-label="Next video">→</button></div>
    <p class="g-count">1 / ${slides.length}</p>
    <div class="g-texts" aria-live="polite">${slides.map((x, k) => `<div class="g-text-slide${k ? '' : ' on'}">${text(x)}</div>`).join('')}</div>
  </section>`;
  }).join('');
}

const productionOrder = () => {
  const out = [];
  groups.forEach((g) => credits.filter((c) => c.group === g && !c.page && !c.noPage).sort((a, b) => b.sortYear - a.sortYear).forEach((c) => out.push(c)));
  return out;
};

function productionPage(c, i, list) {
  const prev = list[i - 1];
  const next = list[i + 1];
  const t = (x) => (x.italic ? `<em>${esc(x.title)}</em>` : esc(x.title));
  const creditsList = c.credits && c.credits.length ? c.credits.map((x) => `<li>${esc(x)}</li>`).join('') : [
    c.director && `<li>Director: ${esc(c.director)}</li>`,
    c.platform && `<li>Platform: ${esc(c.platform)}</li>`,
    c.role && `<li>${esc(c.role)}: ${esc(N.artistic)}</li>`,
  ].filter(Boolean).join('');
  const links = [...(c.link ? [{ label: c.linkLabel || 'Watch', url: c.link }] : []), ...(c.links || [])];
  // an opening image or loop of its own: static/images/production/<slug>.jpg / .mp4 (added in the page editor)
  const key = galleryKey('production', c.slug);
  const still = findImage('production', c.slug), loop = findVideo('production', c.slug);
  const rows = (readGallery(key) || {}).rows || [];
  const stageOn = !!(still || loop) && !rows.some((r) => r.block === 'stage' && r.hidden);
  const media = { loop, thumb: still ? `/${still}` : '', focus: focusCss(rows.find((r) => r.block === 'stage')?.focus) };
  const meta = esc(join_([c.pageYears || c.years, c.pageFormat || c.format, c.group]));
  const blocks = [
    { id: 'stage', label: 'Opening image with title (full screen)', preview: loop ? `loop: ${loop.split('/').pop()}` : still ? still.split('/').pop() : 'no image yet: add one to open the page full screen', image: media.thumb, video: !!(c.video || c.link), html: '' },
    { id: 'video', label: 'Main video', preview: c.video || c.link, html: embed({ title: c.title, video: c.video || c.link, coverStill: c.coverStill }) + (c.videoCaption ? `<p class="g-caption embed-caption">${esc(c.videoCaption)}</p>` : '') },
    { id: 'description', label: 'Description', preview: c.description, html: c.description ? `<div class="description">${para(c.description)}</div>` : '' },
    { id: 'links', label: 'Links', preview: links.map((l) => l.label).join(' · '), html: linkList(links) },
    { id: 'episodes', label: 'Episodes', preview: (c.episodes || []).map((e) => e.title).join(' · '), html: episodeList(c.episodes) },
    { id: 'mixes', label: 'Mixes', preview: (c.mixes || []).map((m) => m.title).join(' · '), html: mixList(c.mixes) },
    { id: 'keyfact', label: 'Key fact', preview: c.keyFact, html: c.keyFact && c.keyFact !== c.format ? `<p class="key-fact">${esc(c.keyFact)}</p>` : '', anchor: true },
    { id: 'credits', label: 'Credits', preview: c.creditBlocks ? c.creditBlocks.map((b) => b.heading).join(' · ') : (c.credits || []).join(' · '), html: c.creditBlocks
      ? `<section><h2>Credits</h2>${c.creditBlocks.map((b) => `<h3 class="credit-block">${esc(b.heading)}</h3><ul>${b.lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</section>`
      : creditsList ? `<section><h2>Credits</h2><ul>${creditsList}</ul></section>` : '' },
  ];
  const body = `${stageOn ? `<section class="work-stage bleed">
  ${mediaEl(media, { eager: true, alt: c.title })}
  <header class="work-stage-cap">
    <h1>${t(c)}</h1>
    <p class="work-meta">${meta}</p>
    ${c.stageCredit ? `<p class="stage-credit">${esc(c.stageCredit)}</p>` : ''}
  </header>
</section>
` : ''}<article class="work">
  ${stageOn ? '' : `<header>
    <h1>${t(c)}</h1>
    <p class="work-meta">${meta}</p>
  </header>`}
  ${pageBody(key, blocks)}
  <nav class="prev-next">
    ${prev ? `<a href="/production/${prev.slug}/">← ${t(prev)}</a>` : `<a href="/production/">← ${esc(P.title)}</a>`}
    ${next ? `<a href="/production/${next.slug}/">${t(next)} →</a>` : '<span></span>'}
  </nav>
</article>`;
  return { body, stage: stageOn };
}

// A list of separate SoundCloud mixes ({ title, time, url, cover }) in the look of the Music page's track list:
// one hidden widget loads whichever mix is pressed. If the widget can't load, the button opens the mix on SoundCloud.
function mixList(mixes = []) {
  if (!mixes.length) return '';
  const src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(mixes[0].url)}&auto_play=false&visual=false&hide_related=true`;
  return `<section class="mixes sc-ready">
  <h2>Exclusive mixes</h2>
  <ol class="sc-list">${mixes.map((m) => `<li class="sc-track" data-url="${esc(m.url)}"><button type="button" class="sc-play" aria-label="Play ${esc(m.title)}"></button><span class="sc-art">${m.cover ? `<img src="${esc(m.cover)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ''}</span><span class="sc-title">${esc(m.title)}</span><span class="sc-time">${esc(m.time)}</span><span class="sc-bar"><span></span></span></li>`).join('')}</ol>
  <iframe class="sc-frame" src="${esc(src)}" allow="autoplay" title="SoundCloud player" tabindex="-1" aria-hidden="true"></iframe>
</section>
<script src="https://w.soundcloud.com/player/api.js"></script>
<script>
(() => {
  const box = document.querySelector('.mixes');
  const rows = [...box.querySelectorAll('.sc-track')];
  const w = window.SC && SC.Widget(box.querySelector('iframe'));
  let cur = 0, ready = false;
  const mark = (playing) => rows.forEach((li, j) => {
    li.classList.toggle('on', j === cur);
    li.classList.toggle('playing', j === cur && playing);
    li.querySelector('.sc-play').setAttribute('aria-label', (j === cur && playing ? 'Pause ' : 'Play ') + li.querySelector('.sc-title').textContent);
  });
  rows.forEach((li, i) => {
    li.querySelector('.sc-play').addEventListener('click', () => {
      if (!ready) return window.open(li.dataset.url, '_blank', 'noopener');
      if (cur === i) return w.toggle();
      rows[cur].querySelector('.sc-bar span').style.width = 0;
      cur = i;
      mark(false);
      w.load(li.dataset.url, { auto_play: true });
    });
    li.querySelector('.sc-bar').addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      w.getDuration((d) => w.seekTo(d * (e.clientX - r.left) / r.width));
    });
  });
  if (!w) return;
  w.bind(SC.Widget.Events.READY, () => { ready = true; });
  w.bind(SC.Widget.Events.PLAY, () => mark(true));
  w.bind(SC.Widget.Events.PAUSE, () => mark(false));
  w.bind(SC.Widget.Events.FINISH, () => mark(false));
  w.bind(SC.Widget.Events.PLAY_PROGRESS, (e) => {
    rows[cur].querySelector('.sc-bar span').style.width = (e.relativePosition * 100) + '%';
  });
})();
</script>`;
}

// Text links in one line; those marked `button: true` (a project's own website) stand above them as framed buttons.
function linkList(links = []) {
  const button = (l) => `<a class="link-button" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} <span aria-hidden="true">↗</span></a>`;
  const text = (l) => `<a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`;
  const line = (items, sep) => (items.length ? `<p class="ext-links">${items.join(sep)}</p>` : '');
  return line(links.filter((l) => l.button).map(button), ' ') + line(links.filter((l) => !l.button).map(text), ' · ');
}

function collectivePage(c) {
  const key = galleryKey('artistic', c.slug);
  // an opening image or loop: static/images/works/<slug>.jpg / .mp4 (added in the page editor)
  const still = findImage('works', c.slug), loop = findVideo('works', c.slug);
  const rows = (readGallery(key) || {}).rows || [];
  const stageOn = !!(still || loop) && !rows.some((r) => r.block === 'stage' && r.hidden);
  const media = { loop, thumb: still ? `/${still}` : '', focus: focusCss(rows.find((r) => r.block === 'stage')?.focus) };
  const meta = esc(join_([c.years, 'Collective']));
  const prods = c.productions.length
    ? `<ul class="credit-list">${c.productions
        .map((p) => `<li class="credit"><div class="credit-line"><em>${esc(p.title)}</em>${p.year ? ` · ${esc(p.year)}` : ''}</div>${p.note ? `<div class="credit-sub">${esc(p.note)}</div>` : ''}</li>`)
        .join('')}</ul>`
    : '<p class="todo">The nine productions are listed here.</p>';
  const blocks = [
    { id: 'stage', label: 'Opening image with title (full screen)', preview: loop ? `loop: ${loop.split('/').pop()}` : still ? still.split('/').pop() : 'no image yet: add one to open the page full screen', image: media.thumb, video: false, html: '' },
    { id: 'still', label: 'Photo under the title', preview: c.still, html: c.still ? `<img class="hero" src="/${esc(c.still)}" alt="${esc(c.title)}">` : '' },
    { id: 'description', label: 'Description', preview: c.description, html: `<div class="description">${para(c.description, 'Description of the group to come.')}</div>` },
    { id: 'credits', label: 'Credits', preview: (c.credits || []).join(' · ') || c.role, html: c.credits && c.credits.length
      ? `<section><h2>Credits</h2><ul>${c.credits.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`
      : c.role ? `<section><h2>Credits</h2><ul><li>${esc(c.role)}: ${esc(N.artistic)}</li></ul></section>` : '' },
    { id: 'links', label: 'Links', preview: (c.links || []).map((l) => l.label).join(' · '), html: linkList(c.links), anchor: true },
    { id: 'productions', label: 'Productions', preview: c.productions.map((p) => p.title).join(' · '), html: `<section><h2>Productions</h2>${prods}</section>` },
  ];
  const body = `${stageOn ? `<section class="work-stage bleed">
  ${mediaEl(media, { eager: true, alt: c.title })}
  <header class="work-stage-cap">
    <h1>${esc(c.title)}</h1>
    <p class="work-meta">${meta}</p>
  </header>
</section>
` : ''}<article class="work">
  ${stageOn ? '' : `<header>
    <h1>${esc(c.title)}</h1>
    <p class="work-meta">${meta}</p>
  </header>`}
  ${pageBody(key, blocks)}
  <nav class="prev-next"><a href="/artistic/">← ${esc(A.title)}</a><span></span></nav>
</article>`;
  return { body, stage: stageOn };
}

// ---------- threads ----------
function threadPage(t) {
  const ws = works.filter((w) => w.threads.includes(t.slug));
  const cs = credits.filter((c) => c.threads.includes(t.slug)).sort((a, b) => b.sortYear - a.sortYear);
  return `<h1>${esc(t.name)}</h1>
${para(t.description)}
<div class="split">
  <section class="half">
    <h2><a href="/production/">${esc(P.title)}</a></h2>
    ${cs.length ? `<ul class="credit-list">${cs.map((c) => creditItem(c, { tags: false })).join('\n')}</ul>` : '<p class="todo">Nothing here yet.</p>'}
  </section>
  <section class="half">
    <h2><a href="/artistic/">${esc(A.title)}</a></h2>
    ${ws.length ? `<ul class="work-grid work-grid-home">${ws.map(workCard).join('\n')}</ul>` : '<p class="todo">Nothing here yet.</p>'}
  </section>
</div>`;
}

// ---------- music ----------
// SoundCloud: the widget runs hidden and the page draws its own track list over it
// (play/pause, time, a thin progress line). If the widget can't load, the plain player shows instead.
function soundcloudPlayer(url) {
  const src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=false&visual=false&show_artwork=false&show_comments=false&show_user=false&show_reposts=false&show_teaser=false&hide_related=true&color=%23ffffff`;
  return `<section class="sc">
  <h2 class="label">Listen</h2>
  <ol class="sc-list"></ol>
  <p class="sc-loading">Loading tracks from <a href="${esc(url)}" rel="noopener">SoundCloud</a>…</p>
  <iframe class="sc-frame" src="${esc(src)}" allow="autoplay" title="SoundCloud player" loading="lazy"></iframe>
</section>
<script src="https://w.soundcloud.com/player/api.js"></script>
<script>
(() => {
  const box = document.querySelector('.sc');
  const fallback = () => box.classList.add('sc-fallback');
  if (!box || !window.SC) return fallback();
  const list = box.querySelector('.sc-list');
  const w = SC.Widget(box.querySelector('iframe'));
  const time = (ms) => { const s = Math.round((ms || 0) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  let cur = -1, done = false;
  const timer = setTimeout(() => { if (!done) fallback(); }, 9000);
  const render = (sounds) => {
    done = true; clearTimeout(timer); box.classList.add('sc-ready');
    sounds.forEach((s, i) => {
      const li = document.createElement('li');
      li.className = 'sc-track';
      li.innerHTML = '<button type="button" class="sc-play" aria-label="Play"></button><span class="sc-art"></span><span class="sc-title"></span><span class="sc-time"></span><span class="sc-bar"><span></span></span>';
      li.querySelector('.sc-title').textContent = s.title;
      li.querySelector('.sc-time').textContent = time(s.duration || s.full_duration);
      const art = s.artwork_url || (s.user && s.user.avatar_url);
      if (art) {
        const img = document.createElement('img');
        img.src = art.replace('-large.', '-t200x200.'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
        img.onerror = () => img.remove();
        li.querySelector('.sc-art').appendChild(img);
      }
      li.querySelector('.sc-play').addEventListener('click', () => { if (cur === i) w.toggle(); else { w.skip(i); } });
      li.querySelector('.sc-bar').addEventListener('click', (e) => {
        if (cur !== i) return;
        const r = e.currentTarget.getBoundingClientRect();
        w.getDuration((d) => w.seekTo(d * (e.clientX - r.left) / r.width));
      });
      list.appendChild(li);
    });
  };
  w.bind(SC.Widget.Events.READY, () => {
    const load = (n) => w.getSounds((s) => {
      if (s.some((x) => !x.title) && n < 10) return setTimeout(() => load(n + 1), 600);
      render(s.filter((x) => x.title));
    });
    load(0);
  });
  const mark = (playing) => w.getCurrentSoundIndex((i) => {
    cur = i;
    [...list.children].forEach((li, j) => {
      li.classList.toggle('on', j === i);
      li.classList.toggle('playing', j === i && playing);
      li.querySelector('.sc-play').setAttribute('aria-label', j === i && playing ? 'Pause' : 'Play');
    });
  });
  w.bind(SC.Widget.Events.PLAY, () => mark(true));
  w.bind(SC.Widget.Events.PAUSE, () => mark(false));
  w.bind(SC.Widget.Events.FINISH, () => mark(false));
  w.bind(SC.Widget.Events.PLAY_PROGRESS, (e) => {
    const li = list.children[cur];
    if (li) li.querySelector('.sc-bar span').style.width = (e.relativePosition * 100) + '%';
  });
})();
</script>`;
}

// data/music.json: releases (each may point to an artistic work by `work` slug), live, label, listen links
function musicPage() {
  const m = music;
  const rel = (m.releases || []).filter((r) => r.visible !== false).map((r) => {
    const w = r.work && allWorks.find((x) => x.slug === r.work);
    return { ...r, title: r.title || (w && w.title), year: r.year || (w && w.year), formats: [], formatLine: r.format,
      href: r.work ? `/artistic/${r.work}/` : r.link || '', loop: w && w.loop, thumb: r.cover ? `/${r.cover}` : w ? w.thumb : '' };
  });
  return `<header class="music-head">
  <h1>Music</h1>
  ${para(m.intro)}
</header>
${m.soundcloud ? soundcloudPlayer(m.soundcloud) : ''}
${rel.length ? `<section>
  <h2 class="label">Releases</h2>
  <ul class="tiles tiles-music">${rel.map((r) => tile(r)).join('\n')}</ul>
</section>` : ''}
${(m.live || []).length ? `<section>
  <h2 class="label">Live</h2>
  <ul class="credit-list">${m.live.map((l) => `<li class="credit"><div class="credit-line">${esc(l.title)}</div>${l.note ? `<div class="credit-sub">${esc(l.note)}</div>` : ''}</li>`).join('')}</ul>
</section>` : ''}
${m.label ? `<section>
  <h2 class="label">Label</h2>
  <p>${m.label.link ? `<a href="${esc(m.label.link)}" rel="noopener">${esc(m.label.name)}</a>` : esc(m.label.name)}${m.label.note ? ` · <span class="muted">${esc(m.label.note)}</span>` : ''}</p>
</section>` : ''}
${linkList(m.listen)}`;
}

// ---------- about ----------
function about() {
  const a = site.about;
  const shown = exhibitions.slice().sort((x, y) => (y.year || 0) - (x.year || 0));
  return `<h1 class="visually-hidden">About</h1>
<div class="lockup" aria-label="${esc(N.artistic)}, also ${esc(N.music)}">
  <span class="l-a1 v-art">Alisa</span><span class="l-b1 v-art">Lyudinshina</span><span class="l-tag l-t1">artistic practice · production</span>
  <span class="l-b3 v-music">schneider</span><span class="l-c3 v-music">solid</span><span class="l-tag l-t3">music</span>
</div>
<div class="bio">
  ${para(a.bio, 'About text.')}
</div>
${
  shown.length
    ? `<section><h2>Exhibitions &amp; screenings</h2><ul>${shown
        .map((e) => `<li>${esc(join_([e.year, e.title, e.venue, e.city], ', '))}</li>`)
        .join('')}</ul></section>`
    : ''
}
${
  a.press.length
    ? `<section><h2>Selected press</h2><ul>${a.press
        .map((p) => `<li>${p.link ? `<a href="${esc(p.link)}" rel="noopener">${esc(p.title)}</a>` : esc(p.title)}${p.outlet ? `, ${esc(p.outlet)}` : ''}</li>`)
        .join('')}</ul></section>`
    : ''
}
<section id="contact">
  <h2>Contact</h2>
  <p>${emailLink() || '<span class="todo">Contact links to come.</span>'}</p>
</section>
${site.contact.emailCode ? MAIL_SCRIPT : ''}`;
}

// ---------- build ----------
rmSync(OUT, { recursive: true, force: true });
cpSync('static', OUT, { recursive: true });

write('/', page({ title: '', path: '/', body: home(), home: true, stage: true }));
if (music) write('/music/', page({ title: 'Music', path: '/music/', body: musicPage(), description: music.intro, voice: 'music' }));
write('/production/', page({ title: P.title, path: '/production/', body: production(), description: P.seo, voice: 'production' }));
write('/artistic/', page({ title: A.title, path: '/artistic/', body: artisticIndex(), description: A.seo, voice: 'artistic' }));
works.forEach((w, i) =>
  { const wp = workPage(w, i); write(`/artistic/${w.slug}/`, page({ title: w.title, path: '/artistic/', url: `/artistic/${w.slug}/`, description: w.description, image: w.thumb, body: wp.body, voice: w.creditedAs === N.music ? 'music' : 'artistic', stage: wp.stage })); });
if (collective) write(`/artistic/${collective.slug}/`, page({ title: collective.title, path: '/artistic/', url: `/artistic/${collective.slug}/`, description: collective.description, image: collective.still || findImage('works', collective.slug), ...(() => { const cp = collectivePage(collective); return { body: cp.body, stage: cp.stage }; })(), voice: 'artistic' }));
{
  const list = productionOrder();
  const productionImage = (c) => c.still || findImage('production', c.slug) || (ytId(c.video) ? `https://i.ytimg.com/vi/${ytId(c.video)}/hqdefault.jpg` : '');
  list.forEach((c, i) => { const pp = productionPage(c, i, list); write(`/production/${c.slug}/`, page({ title: c.title, path: '/production/', url: `/production/${c.slug}/`, image: productionImage(c), body: pp.body, stage: pp.stage, voice: 'production', description: c.seo || c.description })); });
}
// old production URLs keep working after a rename
credits.forEach((c) => (c.oldSlugs || []).forEach((o) => write(`/production/${o}/`, `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/production/${c.slug}/"><link rel="canonical" href="${abs(`/production/${c.slug}/`)}"><title>${esc(c.title)}</title>`)));
threads.forEach((t) => write(`/threads/${t.slug}/`, page({ title: t.name, path: '/threads/', url: `/threads/${t.slug}/`, description: t.description, body: threadPage(t) })));
write('/about/', page({ title: 'About & Contact', path: '/about/', description: site.about.bio, body: about() }));
write('/contact/', `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/about/#contact"><link rel="canonical" href="${abs('/about/')}"><title>Contact</title>`);
write('404.html', page({ title: 'Page not found', path: '/404', url: '', body: `<h1>Page not found</h1>\n<p><a href="/">Back to the home page</a></p>` }));

writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}
</urlset>
`);
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`);

// the gallery editor (tools/gallery-editor.mjs) asks for the list of pages that can hold a gallery
if (process.env.GALLERY_EDITOR) {
  const pages = [
    ...works.map((w) => ({ key: galleryKey('artistic', w.slug), title: w.title, year: w.year, url: `/artistic/${w.slug}/`, section: A.title })),
    ...(collective ? [{ key: galleryKey('artistic', collective.slug), title: collective.title, year: collective.years, url: `/artistic/${collective.slug}/`, section: A.title }] : []),
    ...productionOrder().map((c) => ({ key: galleryKey('production', c.slug), title: c.title, year: c.years, url: `/production/${c.slug}/`, section: P.title })),
  ].map((p) => ({ ...p, ...editorPages[p.key] }));
  mkdirSync(join(OUT, '__editor'), { recursive: true });
  writeFileSync(join(OUT, '__editor', 'pages.json'), JSON.stringify(pages));
}

const count = 6 + credits.length + works.length + threads.length + (collective ? 1 : 0);
console.log(`Built ${count} pages into ${OUT}/`);
