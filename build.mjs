// Builds the site from data/*.json into _site/. No dependencies: run `node build.mjs`.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const OUT = '_site';
const read = (f) => JSON.parse(readFileSync(join('data', f), 'utf8'));

const site = read('site.json');
const threads = read('threads.json');
const { groups, credits: allCredits } = read('credits.json');
const { formats, works: allWorks, collective } = read('works.json');
const exhibitions = read('exhibitions.json');

const credits = allCredits.filter((c) => c.visible);
const works = allWorks.filter((w) => w.visible).sort((a, b) => b.sortYear - a.sortYear);
const threadBySlug = Object.fromEntries(threads.map((t) => [t.slug, t]));
const exhibitionById = Object.fromEntries(exhibitions.map((e) => [e.id, e]));
const P = site.sections.production;
const A = site.sections.artistic;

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
allWorks.forEach((w) => { w.still = w.still || findImage('works', w.slug); });
const cvExists = (path) => path && existsSync(join('static', path));
const cvLink = (path, label) => (cvExists(path) ? `<a class="cv-link" href="/${esc(path)}">${esc(label)}</a>` : '');
const para = (text, fallback) =>
  text ? text.split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join('\n') : fallback ? `<p class="todo">${esc(fallback)}</p>` : '';

const creditTitle = (c) => {
  const t = c.italic ? `<em>${esc(c.title)}</em>` : esc(c.title);
  return c.link ? `<a href="${esc(c.link)}" rel="noopener">${t}</a>` : t;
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

function workCard(w) {
  const img = w.still
    ? `<img src="/${esc(w.still)}" alt="" loading="lazy">`
    : `<div class="still-placeholder" aria-hidden="true"></div>`;
  return `<li class="work-card" data-formats="${esc(w.formats.join('|'))}">
  <a href="/artistic/${w.slug}/">
    ${img}
    <span class="work-title"><em>${esc(w.title)}</em></span>
    <span class="work-meta">${esc(join_([w.year, w.formats.join(', ')]))}</span>
  </a>
</li>`;
}

function contactLinks() {
  const c = site.contact;
  const links = [
    c.email && `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`,
    c.linkedin && `<a href="${esc(c.linkedin)}" rel="me noopener">LinkedIn</a>`,
    c.imdb && `<a href="${esc(c.imdb)}" rel="me noopener">IMDb</a>`,
    c.vimeo && `<a href="${esc(c.vimeo)}" rel="me noopener">Vimeo</a>`,
    c.soundcloud && `<a href="${esc(c.soundcloud)}" rel="me noopener">SoundCloud</a>`,
    c.bandcamp && `<a href="${esc(c.bandcamp)}" rel="me noopener">Bandcamp</a>`,
  ].filter(Boolean);
  return links.join(' · ');
}

const N = site.names;
const VOICE = { production: 'v-prod', artistic: 'v-art', music: 'v-music' };
const signature = (voice) => {
  if (voice === 'production')
    return `<span class="v-prod">${esc(N.production)}<span class="sig-alt"> / ${esc(N.productionAlt)}</span></span>`;
  if (voice === 'artistic') return `<span class="v-art">${esc(N.artistic)}</span>`;
  if (voice === 'music') return `<span class="v-music">${esc(N.music)}</span>`;
  return '';
};

function page({ title, body, path, description = site.description, voice = '', home = false }) {
  const nav = [
    ['/production/', P.title, 'v-prod'],
    ['/artistic/', A.title, 'v-art'],
    ['/about/', 'About & Contact', ''],
  ]
    .filter(([href]) => !home || href === '/about/')
    .map(([href, label, cls]) => `<a href="${href}" class="${cls}"${path.startsWith(href) ? ' aria-current="page"' : ''}>${esc(label)}</a>`)
    .join('\n      ');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title ? `${title} — ${site.name}` : site.name)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="stylesheet" href="/css/style.css">
</head>
<body class="${home ? 'is-home' : ''} ${voice ? `voice-${voice}` : ''}">
  <header class="site-header">
    <a class="site-title" href="/" aria-label="Home">${home ? '' : signature(voice) || '<span class="home-mark">←</span>'}</a>
    <nav>
      ${nav}
    </nav>
  </header>
  <main>
${body}
  </main>
  <footer class="site-footer">
    <p>${contactLinks()}</p>
  </footer>
</body>
</html>
`;
}

function write(path, html) {
  const file = join(OUT, path, path.endsWith('.html') ? '' : 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

// ---------- home ----------
function creditRoll() {
  const titles = credits.slice().sort((a, b) => b.sortYear - a.sortYear).map((c) => esc(c.title));
  return `<div class="credit-roll" aria-hidden="true">${titles.map((t) => `<span>${t}</span>`).join('')}</div>`;
}

function door(key, S, href, voiceCls, fallback) {
  const img = findImage('home', key);
  const media = img ? `<img src="/${esc(img)}" alt="" decoding="async">` : fallback;
  return `<a class="door door-${key}" href="${href}">
    <div class="door-media"><div class="parallax">${media}</div></div>
    <h2 class="door-title ${voiceCls}">${esc(S.title)}</h2>
    <p class="door-line">${esc(S.intro)}</p>
  </a>`;
}

function home() {
  return `<h1 class="visually-hidden">${esc(P.title)} and ${esc(A.title)}</h1>
<div class="doors">
  ${door('production', P, '/production/', 'v-prod', creditRoll())}
  ${door('artistic', A, '/artistic/', 'v-art', '<div class="media-empty"></div>')}
</div>
<script>
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layers = [...document.querySelectorAll('.parallax')];
  let ticking = false;
  const update = () => {
    const vh = innerHeight;
    for (const el of layers) {
      const r = el.parentElement.getBoundingClientRect();
      const p = (r.top + r.height / 2 - vh / 2) / vh; // -1 .. 1 around viewport centre
      el.style.transform = 'translate3d(0,' + (p * -12).toFixed(2) + '%,0)';
    }
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();
})();
</script>`;
}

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
<div class="method">${para(P.method, 'Three or four sentences on method: sourcing, clearances, metadata and tagging policy, delivery.')}</div>
${blocks}
<p class="section-foot">${cvLink(P.cv, 'Download CV — Production & Research')}${site.contact.email ? ` <span>Contact: <a href="mailto:${esc(site.contact.email)}">${esc(site.contact.email)}</a></span>` : ''}</p>`;
}

// ---------- artistic index ----------
function artisticIndex() {
  const used = formats.filter((f) => works.some((w) => w.formats.includes(f)));
  const c = collective;
  return `<h1>${esc(A.title)}</h1>
<div class="filters" role="group" aria-label="Filter by format">
  <button type="button" data-filter="" aria-pressed="true">All</button>
  ${used.map((f) => `<button type="button" data-filter="${esc(f)}" aria-pressed="false">${esc(f)}</button>`).join('\n  ')}
</div>
<ul class="work-grid">${works.map(workCard).join('\n')}</ul>
${
  c
    ? `<section class="collective">
  <h2><a href="/artistic/${c.slug}/">${esc(c.title)}</a></h2>
  <p class="work-meta">${esc(join_([c.years, 'Collective']))}</p>
</section>`
    : ''
}
<p class="section-foot">${cvLink(A.cv, 'Download CV — Artistic Practice')}</p>
<script>
  const buttons = document.querySelectorAll('.filters button');
  buttons.forEach((b) => b.addEventListener('click', () => {
    const f = b.dataset.filter;
    buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    document.querySelectorAll('.work-card').forEach((card) => {
      card.hidden = f && !card.dataset.formats.split('|').includes(f);
    });
  }));
</script>`;
}

// ---------- project page ----------
function related(item, kind) {
  const pool = [
    ...works.filter((w) => !(kind === 'work' && w.slug === item.slug)).map((w) => ({ kind: 'work', w })),
    ...credits.map((c) => ({ kind: 'credit', c })),
  ];
  const hits = pool.filter((p) => (p.w || p.c).threads.some((t) => item.threads.includes(t)));
  // prefer the other section first, then cap at three
  hits.sort((a, b) => (a.kind === kind) - (b.kind === kind));
  return hits.slice(0, 3);
}
const relatedItem = (r) =>
  r.kind === 'work'
    ? `<li><a href="/artistic/${r.w.slug}/"><em>${esc(r.w.title)}</em></a> <span class="section-mark">${esc(A.title)}</span></li>`
    : `<li>${creditTitle(r.c)} <span class="section-mark">${esc(P.title)}</span></li>`;

function embed(w) {
  const v = String(w.video || '');
  const vimeo = v.match(/vimeo\.com\/(\d+)/)?.[1];
  const yt = v.match(/(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{6,})/)?.[1];
  const frame = (src) =>
    `<div class="embed"><iframe src="${src}" allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy" title="${esc(w.title)}"></iframe></div>`;
  if (vimeo) return frame(`https://player.vimeo.com/video/${vimeo}`);
  if (yt) return frame(`https://www.youtube-nocookie.com/embed/${yt}`);
  if (w.audioEmbed)
    return `<div class="embed embed-audio"><iframe src="${esc(w.audioEmbed)}" title="${esc(w.title)}" loading="lazy"></iframe></div>`;
  if (w.still) return `<img class="hero" src="/${esc(w.still)}" alt="">`;
  return '';
}

function workPage(w, i) {
  const prev = works[i - 1];
  const next = works[i + 1];
  const ex = w.exhibitions.map((id) => exhibitionById[id]).filter(Boolean);
  const rel = related(w, 'work');
  return `<article class="work">
  <header>
    <h1><em>${esc(w.title)}</em></h1>
    <p class="work-meta">${esc(join_([w.year, w.formats.join(', '), w.duration]))}</p>
  </header>
  ${embed(w)}
  <div class="description">${para(w.description, 'Description to come.')}</div>
  ${linkList(w.links)}
  ${
    w.role || w.collaborators.length
      ? `<section><h2>Credits</h2><ul>${
          w.role ? `<li>${esc(w.creditedAs)}: ${esc(w.role)}</li>` : ''
        }${w.collaborators.map((c) => `<li>${esc(/:/.test(c) ? c : `With ${c}`)}</li>`).join('')}</ul></section>`
      : ''
  }
  ${w.techSpecs ? `<section><h2>Technical specs</h2>${para(w.techSpecs)}</section>` : ''}
  ${
    ex.length
      ? `<section><h2>Exhibitions &amp; screenings</h2><ul>${ex
          .map((e) => `<li>${esc(join_([e.title, e.venue, e.city, e.year], ', '))}</li>`)
          .join('')}</ul></section>`
      : ''
  }
  ${
    w.threads.length
      ? `<section class="related"><h2>Related</h2><p>${threadTags(w.threads)}</p>${rel.length ? `<ul>${rel.map(relatedItem).join('')}</ul>` : ''}</section>`
      : ''
  }
  <nav class="prev-next">
    ${prev ? `<a href="/artistic/${prev.slug}/">← <em>${esc(prev.title)}</em></a>` : '<span></span>'}
    ${next ? `<a href="/artistic/${next.slug}/"><em>${esc(next.title)}</em> →</a>` : '<span></span>'}
  </nav>
</article>`;
}

function linkList(links = []) {
  return links.length
    ? `<p class="ext-links">${links.map((l) => `<a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`).join(' · ')}</p>`
    : '';
}

function collectivePage(c) {
  return `<article class="work">
  <header>
    <h1>${esc(c.title)}</h1>
    <p class="work-meta">${esc(join_([c.years, 'Collective']))}</p>
  </header>
  ${c.still ? `<img class="hero" src="/${esc(c.still)}" alt="">` : ''}
  <div class="description">${para(c.description, 'Description of the group to come.')}</div>
  ${c.role ? `<p class="work-meta">${esc(c.role)}</p>` : ''}
  ${linkList(c.links)}
  <section>
    <h2>Productions</h2>
    ${
      c.productions.length
        ? `<ul class="credit-list">${c.productions
            .map((p) => `<li class="credit"><div class="credit-line"><em>${esc(p.title)}</em>${p.year ? ` · ${esc(p.year)}` : ''}</div>${p.note ? `<div class="credit-sub">${esc(p.note)}</div>` : ''}</li>`)
            .join('')}</ul>`
        : '<p class="todo">The nine productions are listed here.</p>'
    }
  </section>
  <nav class="prev-next"><a href="/artistic/">← ${esc(A.title)}</a><span></span></nav>
</article>`;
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

// ---------- about ----------
function about() {
  const a = site.about;
  const shown = exhibitions.slice().sort((x, y) => (y.year || 0) - (x.year || 0));
  return `<h1 class="visually-hidden">About</h1>
<div class="lockup" aria-label="${esc(N.artistic)}, also ${esc(N.production)} and ${esc(N.music)}">
  <span class="l-a1 v-art">Alisa</span><span class="l-b1 v-art">Lyudinshina</span><span class="l-tag l-t1">artistic practice</span>
  <span class="l-a2 v-prod">Alisa</span><span class="l-b2 v-prod">Schneider</span><span class="l-tag l-t2">production</span>
  <span class="l-b3 v-music">schneider</span><span class="l-c3 v-music">solid</span><span class="l-tag l-t3">music</span>
</div>
<div class="bio">
  ${para(a.opening, 'Opening sentence naming both practices as one.')}
  ${para(a.production, 'Production paragraph, 60–80 words.')}
  ${para(a.artistic, 'Artistic paragraph, 60–80 words.')}
</div>
<p class="languages">${esc(a.languages)}</p>
<div class="cv-pair">
  ${cvLink(P.cv, 'CV — Production & Research') || '<span class="cv-link cv-missing">CV — Production &amp; Research</span>'}
  ${cvLink(A.cv, 'CV — Artistic Practice') || '<span class="cv-link cv-missing">CV — Artistic Practice</span>'}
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
  <p>${contactLinks() || '<span class="todo">Contact links to come.</span>'}</p>
</section>`;
}

// ---------- build ----------
rmSync(OUT, { recursive: true, force: true });
cpSync('static', OUT, { recursive: true });

write('/', page({ title: '', path: '/', body: home(), home: true }));
write('/production/', page({ title: P.title, path: '/production/', body: production(), voice: 'production' }));
write('/artistic/', page({ title: A.title, path: '/artistic/', body: artisticIndex(), voice: 'artistic' }));
works.forEach((w, i) =>
  write(`/artistic/${w.slug}/`, page({ title: w.title, path: '/artistic/', body: workPage(w, i), voice: w.creditedAs === N.music ? 'music' : 'artistic' })));
if (collective) write(`/artistic/${collective.slug}/`, page({ title: collective.title, path: '/artistic/', body: collectivePage(collective), voice: 'artistic' }));
threads.forEach((t) => write(`/threads/${t.slug}/`, page({ title: t.name, path: '/threads/', body: threadPage(t) })));
write('/about/', page({ title: 'About & Contact', path: '/about/', body: about() }));
write('/contact/', `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/about/#contact"><link rel="canonical" href="/about/#contact"><title>Contact</title>`);
write('404.html', page({ title: 'Page not found', path: '/404', body: `<h1>Page not found</h1>\n<p><a href="/">Back to the home page</a></p>` }));

const count = 6 + works.length + threads.length + (collective ? 1 : 0);
console.log(`Built ${count} pages into ${OUT}/`);
