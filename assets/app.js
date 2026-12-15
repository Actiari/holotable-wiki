'use strict';
/* Holotable Wiki front end. Hash routes (#/unit/ID), no framework.
   Data comes from data/*.json (made by scripts/build.js) and articles from content/*.md. */
const REPO = 'Actiari/holotable-wiki';
const GH = `https://github.com/${REPO}`;
const SITE = 'Holotable Wiki';
const GAME = 'Star Wars: Galaxy of Heroes';
const SOURCE = 'https://github.com/swgoh-utils/gamedata';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
const nf = n => Number(n).toLocaleString('en-US');
const main = $('#content');
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const joinList = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

// The browser may keep a fetched file for several minutes, so a new deploy could mix old and new files.
// Files in content/ carry the version from this script's own address (assets/app.js?v=N). data/index.json is
// always revalidated, and every other file in data/ carries the commit the data was built from (DATA_V),
// so an automatic data update is picked up as a whole.
const BUILD = (document.currentScript && new URL(document.currentScript.src).searchParams.get('v')) || '';
let DATA_V = '';
const cache = new Map();
function get(url, type = 'json') {
  if (!cache.has(url)) {
    const isIndex = url === 'data/index.json';
    const token = url.startsWith('data/') ? DATA_V : BUILD;
    cache.set(url, fetch(token && !isIndex ? `${url}?v=${token}` : url, isIndex ? { cache: 'no-cache' } : undefined)
      .then(r => { if (!r.ok) throw new Error(r.status); return r[type](); })
      .catch(e => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}
const store = {
  get: key => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } },
  set: (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};

let DB, BY_ID, GEAR = {}, ARTICLES = [], MISSING = new Set(), CATS = new Map(), LINKS = new Map();

/* ---------- small helpers ---------- */
const hasIcon = name => name && !MISSING.has(name);
const icon = (name, alt = '', size = 32) => (hasIcon(name)
  ? `<img class="icon${size < 32 ? ' sm' : ''}" src="img/${esc(name)}.webp" alt="${esc(alt)}" width="${size}" height="${size}" loading="lazy">`
  : `<span class="icon-ph${size < 32 ? ' sm' : ''}" aria-hidden="true"></span>`);
const unitLink = (id, size = 22) => {
  const u = BY_ID.get(id);
  return u ? `<a class="cell" href="#/unit/${esc(id)}">${icon(u.img, '', size)}${esc(u.n)}</a>` : esc(id);
};
const catLink = name => `<a href="#/category/${enc(name)}">${esc(name)}</a>`;
const level = r => (r.type === 'relic' ? `Relic ${r.value}` : r.type === 'gear' ? `Gear ${r.value}` : `${r.value} stars`);
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function cellHtml(c) {
  if (c === null || c === undefined) return '';
  if (typeof c !== 'object') return esc(c);
  const inner = (c.img === undefined ? '' : icon(c.img, '', 32)) + esc(c.t);
  return c.to ? `<a class="cell" href="${esc(c.to)}">${inner}</a>` : `<span class="cell">${inner}</span>`;
}

/* ---------- link resolution for [[Page]] links in articles ---------- */
function buildIndexes() {
  CATS = new Map();
  for (const u of DB.units) {
    for (const name of new Set([u.ship ? 'Ships' : 'Characters', u.a, ...u.roles, ...u.tags])) {
      if (!CATS.has(name)) CATS.set(name, []);
      CATS.get(name).push(u);
    }
  }
  const put = (title, to) => { if (!LINKS.has(title.toLowerCase())) LINKS.set(title.toLowerCase(), to); };
  [['Main page', '#/'], ['Characters', '#/characters'], ['Ships', '#/ships'], ['Galactic Legends', '#/legends'],
    ['Galactic Legend', '#/legends'], ['Game data', '#/data'], ['Categories', '#/categories'], ['All pages', '#/all']].forEach(([t, to]) => put(t, to));
  ARTICLES.forEach(a => put(a.title, `#/guide/${a.slug}`));
  (DB.files || []).forEach(f => put(f, `#/data/${enc(f)}`));
  DB.tables.forEach(t => put(t.title, `#/table/${t.id}`));
  [...DB.units].sort((a, b) => a.ship - b.ship).forEach(u => put(u.n, `#/unit/${u.id}`));
}
function resolve(title) {
  const t = title.trim();
  if (/^category:/i.test(t)) return { to: `#/category/${enc(t.replace(/^category:/i, '').trim())}`, ok: true };
  const to = LINKS.get(t.toLowerCase());
  return to ? { to, ok: true } : { to: `#/missing/${enc(t)}`, ok: false };
}

/* ---------- Markdown articles ---------- */
function inline(raw, ctx) {
  const hold = [];
  const keep = html => `\u0000${hold.push(html) - 1}\u0000`;
  let s = raw
    .replace(/`([^`]+)`/g, (m, code) => keep(`<code>${esc(code)}</code>`))
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, target, label) => {
      const r = resolve(target);
      return keep(`<a href="${esc(r.to)}"${r.ok ? '' : ' class="new"'}>${esc(label || target.replace(/^category:/i, ''))}</a>`);
    })
    .replace(/\[\^([\w-]+)\]/g, (m, name) => keep(ctx.ref(name)))
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|#\/)[^)\s]+)\)/g, (m, label, url) =>
      keep(`<a href="${esc(url)}"${url.startsWith('http') ? ' class="external" rel="noopener"' : ''}>${esc(label)}</a>`));
  s = esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => hold[i]);
}

function listHtml(lines, ctx) {
  const state = { i: 0 };
  const parse = indent => {
    let out = '', tag = '';
    while (state.i < lines.length) {
      const m = /^(\s*)([-*]|\d+\.) (.*)$/.exec(lines[state.i]);
      if (m[1].length < indent) break;
      if (m[1].length > indent) {
        const nested = parse(m[1].length);
        out = out.replace(/<\/li>$/, `${nested}</li>`);
        continue;
      }
      tag = tag || (/\d/.test(m[2]) ? 'ol' : 'ul');
      out += `<li>${inline(m[3], ctx)}</li>`;
      state.i++;
    }
    return `<${tag || 'ul'}>${out}</${tag || 'ul'}>`;
  };
  return parse(/^(\s*)/.exec(lines[0])[1].length);
}

function markdown(src) {
  const defs = {}, cats = [], refs = [], uses = {};
  const lines = [];
  for (const l of src.replace(/\r/g, '').split('\n')) {
    let m;
    if ((m = /^\[\^([\w-]+)\]:\s*(.*)$/.exec(l))) defs[m[1]] = m[2];
    else if ((m = /^\[\[Category:([^\]]+)\]\]\s*$/i.exec(l))) cats.push(m[1].trim());
    else lines.push(l);
  }
  const ctx = {
    ref: name => {
      if (!(name in defs)) return `[${esc(name)}]`;
      if (!refs.includes(name)) refs.push(name);
      uses[name] = (uses[name] || 0) + 1;
      return `<sup class="reference"${uses[name] === 1 ? ` id="cite_ref-${name}"` : ''}><a href="#cite_note-${name}">[${refs.indexOf(name) + 1}]</a></sup>`;
    },
  };
  const plain = { ref: name => `[${esc(name)}]` };
  const blockStart = l => /^(#{1,4} |\||\s*[-*] |\s*\d+\. |> |```|---+\s*$)/.test(l);
  let html = '', title = '', i = 0;
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) { i++; continue; }
    if ((m = /^(#{1,4}) (.*)/.exec(line))) {
      i++;
      if (m[1].length === 1) { title = title || m[2].trim(); continue; }
      html += `<h${m[1].length}>${inline(m[2], ctx)}</h${m[1].length}>`;
      continue;
    }
    if (/^```/.test(line)) {
      const code = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++;
      html += `<pre>${esc(code.join('\n'))}</pre>`;
      continue;
    }
    if (/^---+\s*$/.test(line)) { html += '<hr>'; i++; continue; }
    if (/^\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++].replace(/^\||\|\s*$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|')));
      const [head, sep, ...body] = rows;
      const align = (sep || []).map(c => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
      const td = (tag, c, j) => `<${tag}${align[j] ? ` style="text-align:${align[j]}"` : ''}>${inline(c, ctx)}</${tag}>`;
      html += `<div class="tablewrap"><table class="wikitable"><thead><tr>${head.map((c, j) => td('th', c, j)).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map((c, j) => td('td', c, j)).join('')}</tr>`).join('')}</tbody></table></div>`;
      continue;
    }
    if (/^\s*([-*]|\d+\.) /.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i])) items.push(lines[i++]);
      html += listHtml(items, ctx);
      continue;
    }
    if (/^> /.test(line)) {
      const quote = [];
      while (i < lines.length && /^> /.test(lines[i])) quote.push(lines[i++].slice(2));
      html += `<blockquote><p>${inline(quote.join(' '), ctx)}</p></blockquote>`;
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !blockStart(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    const text = para.join(' ');
    html += `<p${/^(Main article|See also|Further information)s?:/.test(text) ? ' class="hatnote"' : ''}>${inline(text, ctx)}</p>`;
  }
  if (refs.length) {
    html += `<h2>References</h2><ol class="references">${refs.map(n => `<li id="cite_note-${n}"><a href="#cite_ref-${n}" aria-label="Back to the text">&uarr;</a> ${inline(defs[n], plain)}</li>`).join('')}</ol>`;
  }
  return { html, title, cats };
}

/* ---------- page frame: tabs, title, contents box, categories ---------- */
function setTabs(p) {
  const left = $('#tabs-left'), right = $('#tabs-right');
  const read = p.read || location.hash || '#/';
  if (p.special) {
    left.innerHTML = '<li class="selected"><a href="' + esc(read) + '">Special page</a></li>';
    right.innerHTML = '';
    return;
  }
  const ns = /^Help:/.test(p.title) ? 'Help page' : /^Holotable Wiki:/.test(p.title) ? 'Project page' : /^Category:/.test(p.title) ? 'Category' : 'Page';
  left.innerHTML = `<li class="selected"><a href="${esc(read)}">${ns}</a></li>
    <li><a href="${GH}/issues/new?title=${enc('Discussion: ' + p.title)}">Discussion</a></li>`;
  right.innerHTML = `<li class="selected"><a href="${esc(read)}">Read</a></li>` +
    (p.edit ? `<li><a href="${esc(p.edit)}">${esc(p.editLabel || 'Edit')}</a></li>` : '') +
    (p.source ? `<li><a href="${esc(p.source)}">View data</a></li>` : '') +
    (p.history ? `<li><a href="${esc(p.history)}">View history</a></li>` : '');
}

function decorate(p) {
  const heads = $$('#bodyContent h2, #bodyContent h3').filter(h => !h.closest('.mp, .navbox, .toc, .mbox'));
  const used = new Set();
  for (const h of heads) {
    const label = [...h.childNodes].filter(n => !(n.nodeType === 1 && n.classList.contains('editsection'))).map(n => n.textContent).join('').trim();
    const base = label.replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '') || 'section';
    let id = base, n = 2;
    while (used.has(id)) id = `${base}_${n++}`;
    used.add(id);
    h.id = id;
    h.dataset.label = label;
    if (p.editSections && h.tagName === 'H2') h.insertAdjacentHTML('beforeend', `<span class="editsection">[<a href="${esc(p.edit)}">edit</a>]</span>`);
  }
  if (p.toc === false || heads.length < 4) return;
  let out = '', inItem = false, inSub = false, a = 0, b = 0;
  for (const h of heads) {
    const link = num => `<a href="#${esc(h.id)}"><span class="tocnumber">${num}</span>${esc(h.dataset.label)}</a>`;
    if (h.tagName === 'H3' && inItem) {
      if (!inSub) { out += '<ul>'; inSub = true; }
      out += `<li>${link(`${a}.${++b}`)}</li>`;
    } else {
      if (inSub) { out += '</ul>'; inSub = false; }
      if (inItem) out += '</li>';
      b = 0;
      out += `<li>${link(++a)}`;
      inItem = true;
    }
  }
  if (inSub) out += '</ul>';
  out += '</li>';
  heads[0].insertAdjacentHTML('beforebegin',
    `<div class="toc" id="toc"><div class="toctitle"><h2>Contents</h2><button type="button" aria-expanded="true" aria-controls="toclist">hide</button></div><ul id="toclist">${out}</ul></div>`);
  $('#toc button').addEventListener('click', e => {
    const list = $('#toclist'), hide = !list.hidden;
    list.hidden = hide;
    e.currentTarget.textContent = hide ? 'show' : 'hide';
    e.currentTarget.setAttribute('aria-expanded', String(!hide));
  });
}

function show(p) {
  document.title = p.home ? SITE : `${p.title} - ${SITE}`;
  setTabs(p);
  const cats = (p.cats || []).filter(Boolean);
  main.innerHTML = `<h1 id="firstHeading"${p.home ? ' class="sr"' : ''}>${esc(p.title)}</h1>` +
    (p.home ? '' : `<div id="siteSub">${p.sub || `From ${SITE}`}</div>`) +
    `<div id="bodyContent">${p.html}</div>${p.navbox || ''}` +
    (cats.length ? `<div id="catlinks"><a href="#/categories">Categories</a>: <ul>${cats.map(c => `<li>${catLink(c)}</li>`).join('')}</ul></div>` : '');
  decorate(p);
  if (p.after) p.after();
  $$('#panel a').forEach(a => a.removeAttribute('aria-current'));
  const here = p.nav || p.read || '#/';
  const current = $$('#panel a').find(a => a.getAttribute('href') === here);
  if (current) current.setAttribute('aria-current', 'page');
  $('#panel').classList.remove('open');
  $('#menu').setAttribute('aria-expanded', 'false');
  scrollTo(0, 0);
}

const navbox = (title, items) => `<div class="navbox"><div class="navbox-title">${title}</div><div class="navbox-list">${items.join(' ')}</div></div>`;
const mbox = html => `<div class="mbox">${html}</div>`;

/* ---------- sortable, filterable tables ---------- */
function dataTable(o) {
  const uid = 't' + Math.random().toString(36).slice(2, 8);
  const size = o.pageSize || 100;
  const textOf = c => (c && typeof c === 'object' ? c.t : String(c ?? ''));
  const cells = o.items.map(o.cells);
  // When none of a column's icons could be extracted, leave them out instead of drawing empty squares.
  (o.columns || []).forEach((_, j) => {
    const withImg = cells.filter(r => r[j] && typeof r[j] === 'object' && r[j].img !== undefined);
    if (withImg.length && !withImg.some(r => hasIcon(r[j].img))) withImg.forEach(r => { r[j] = { ...r[j], img: undefined }; });
  });
  const texts = cells.map(r => r.map(textOf));
  const keys = texts.map(r => r.map(t => t.replace(/(\d),(?=\d{3}\b)/g, '$1')));
  const hay = (o.search ? o.items.map(o.search) : texts.map(r => r.join(' '))).map(s => s.toLowerCase());
  const numeric = o.columns.map((c, j) => keys.length > 0 && keys.every(r => r[j] === '' || /^-?\d+(\.\d+)?%?$/.test(r[j])));
  const init = o.init || {};
  const filters = (o.filters || []).map(f => `<label>${esc(f.label)}: <select data-f="${f.name}"><option value="">All</option>${f.values.map(v => `<option${init[f.name] === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`).join('');
  const pager = '<div class="pager" data-pager hidden><button type="button" data-p="-1">Previous page</button><span data-pinfo></span><button type="button" data-p="1">Next page</button></div>';
  const html = `<div id="${uid}"><div class="filterbox"><label>Filter: <input type="search" data-q value="${esc(o.q || '')}"></label>${filters}<span data-count role="status" aria-live="polite"></span></div>${pager}
    <div class="tablewrap"><table class="wikitable sortable pre"><thead><tr>${o.columns.map((c, j) => `<th scope="col" aria-sort="none"><button type="button" data-sort="${j}">${esc(c)}</button></th>`).join('')}</tr></thead><tbody></tbody></table></div>${pager}</div>`;
  const after = () => {
    const root = document.getElementById(uid);
    const input = $('[data-q]', root), body = $('tbody', root);
    const st = { col: o.sort ? o.sort[0] : -1, dir: o.sort ? o.sort[1] : 1, page: 0 };
    const draw = () => {
      const needle = input.value.trim().toLowerCase();
      const chosen = Object.fromEntries($$('[data-f]', root).map(s => [s.dataset.f, s.value]));
      const idx = [];
      for (let i = 0; i < cells.length; i++) {
        if (needle && !hay[i].includes(needle)) continue;
        if ((o.filters || []).some(f => chosen[f.name] && !f.test(o.items[i], chosen[f.name]))) continue;
        idx.push(i);
      }
      if (st.col >= 0) idx.sort((x, y) => collator.compare(keys[x][st.col], keys[y][st.col]) * st.dir);
      const pages = Math.max(1, Math.ceil(idx.length / size));
      st.page = Math.min(Math.max(st.page, 0), pages - 1);
      const first = st.page * size;
      body.innerHTML = idx.slice(first, first + size).map(i => `<tr>${cells[i].map((c, j) => `<td${numeric[j] ? ' class="num"' : ''}>${cellHtml(c)}</td>`).join('')}</tr>`).join('')
        || `<tr><td colspan="${o.columns.length}">No entries match.</td></tr>`;
      $('[data-count]', root).textContent = idx.length === cells.length ? `${nf(idx.length)} entries` : `${nf(idx.length)} of ${nf(cells.length)} entries`;
      $$('th', root).forEach((th, j) => th.setAttribute('aria-sort', j === st.col ? (st.dir > 0 ? 'ascending' : 'descending') : 'none'));
      $$('[data-pager]', root).forEach(pg => {
        pg.hidden = pages < 2;
        $('[data-pinfo]', pg).textContent = `Page ${st.page + 1} of ${pages}`;
        $('[data-p="-1"]', pg).disabled = st.page === 0;
        $('[data-p="1"]', pg).disabled = st.page >= pages - 1;
      });
    };
    root.addEventListener('input', e => { if (e.target.matches('[data-q]')) { st.page = 0; draw(); } });
    root.addEventListener('change', e => { if (e.target.matches('[data-f]')) { st.page = 0; draw(); } });
    root.addEventListener('click', e => {
      const s = e.target.closest('[data-sort]');
      if (s) { const j = Number(s.dataset.sort); st.dir = st.col === j ? -st.dir : 1; st.col = j; st.page = 0; draw(); return; }
      const pg = e.target.closest('[data-p]');
      if (pg) { st.page += Number(pg.dataset.p); draw(); root.scrollIntoView(); }
    });
    draw();
  };
  return { html, after };
}

/* ---------- pages ---------- */
async function homePage() {
  const sets = await get('data/datasets.json').catch(() => []);
  const chars = DB.units.filter(u => !u.ship).length, ships = DB.units.length - chars;
  const legends = DB.legends.map(id => BY_ID.get(id)).filter(Boolean);
  const roles = [...new Set(DB.units.flatMap(u => u.roles))].sort();
  const box = (title, body) => `<section class="mp-box"><h2 class="mp-head">${title}</h2><div class="mp-body">${body}</div></section>`;
  const articles = ARTICLES.filter(a => a.group !== 'project');
  return {
    home: true, title: 'Main page', toc: false, read: '#/', nav: '#/', cats: [],
    html: `<div class="mp-banner"><div class="mp-welcome">Welcome to ${SITE}</div>
      <div class="mp-stats">the unofficial <i>${GAME}</i> wiki that anyone can edit.<br>
      <b>${nf(DB.units.length)}</b> units &middot; <b>${DB.tables.length}</b> data tables &middot; <b>${sets.length}</b> game data files &middot; <b>${articles.length}</b> articles</div></div>
      <p class="mp-links"><a href="#/characters">Characters</a><a href="#/ships">Ships</a><a href="#/legends">Galactic Legends</a><a href="#/table/gear">Gear</a><a href="#/table/nodes">Farming</a><a href="#/guide/game-modes">Game modes</a><a href="#/data">Game data</a></p>
      <div class="mp"><div class="mp-col">
        ${box('Units', `<p>Every unit that can currently be obtained has a page: <a href="#/characters">${chars} characters</a> and <a href="#/ships">${ships} ships</a>. The pages are generated from the game data. Community notes can be added to any of them.</p>
          <ul class="plain"><li><b>By side:</b> ${['Light Side', 'Dark Side', 'Neutral'].map(catLink).join(' &middot; ')}</li>
          <li><b>By role:</b> ${roles.map(catLink).join(' &middot; ')}</li>
          <li><b>Other:</b> <a href="#/categories">all categories</a> &middot; <a href="#/random">random unit</a></li></ul>`)}
        ${box('Galactic Legends', `<p>The ${legends.length} Galactic Legends and what it takes to unlock each. See <a href="#/legends">Galactic Legends</a>.</p>
          <div class="catcols"><ul class="plain">${legends.map(u => `<li><a class="cell" href="#/unit/${u.id}">${icon(u.img, '', 22)}${esc(u.n)}</a></li>`).join('')}</ul></div>`)}
        ${box('Contributing', `<p>Pages in this wiki are edited on GitHub. Anyone with a free account can fix an article or add notes to a unit page, and a maintainer reviews the change. See <a href="#/guide/contributing">Help:Editing</a>.</p>
          <p>Unit pages and tables are built from game data, so problems with them are reported as <a class="external" href="${GH}/issues">issues</a>.</p>`)}
      </div><div class="mp-col">
        ${box('Articles', `<ul>${articles.map(a => `<li><a href="#/guide/${a.slug}">${esc(a.title)}</a>: ${esc(a.summary)}</li>`).join('')}</ul>`)}
        ${box('Game data tables', `<p>Built directly from the game's data files.</p><div class="catcols"><ul class="plain">${DB.tables.map(t => `<li><a href="#/table/${t.id}">${esc(t.title)}</a> <span class="muted">(${nf(t.count)})</span></li>`).join('')}</ul></div>
          <p>All ${sets.length} data files are described on <a href="#/data">Game data</a>.</p>`)}
        ${box('About this wiki', `<p>${SITE} is an unofficial fan project, started in December 2026. It is not affiliated with the game's publisher. Current data: game version ${esc(DB.version.split(':')[0])}, built ${esc(DB.built)}.</p>
          <p><a href="#/guide/about">Sources, privacy and disclaimers</a></p>`)}
      </div></div>`,
  };
}

function unitListPage(ship, params) {
  const units = DB.units.filter(u => !!u.ship === ship);
  const opt = key => [...new Set(units.flatMap(u => u[key]))].sort();
  const t = dataTable({
    items: units, pageSize: 1000, q: params.get('q') || '', sort: [0, 1],
    columns: ['Name', 'Side', 'Roles', 'Tags'],
    cells: u => [{ t: u.n, img: u.img, to: `#/unit/${u.id}` }, u.a, u.roles.join(', '), u.tags.join(', ')],
    filters: [
      { name: 'a', label: 'Side', values: ['Light Side', 'Dark Side', 'Neutral'], test: (u, v) => u.a === v },
      { name: 'role', label: 'Role', values: opt('roles'), test: (u, v) => u.roles.includes(v) },
      { name: 'tag', label: 'Tag', values: opt('tags'), test: (u, v) => u.tags.includes(v) },
    ],
    init: { a: params.get('a'), role: params.get('role'), tag: params.get('tag') },
  });
  const title = ship ? 'Ships' : 'Characters';
  return {
    title, read: `#/${title.toLowerCase()}`, nav: `#/${title.toLowerCase()}`, source: `${GH}/blob/main/data/index.json`, after: t.after, toc: false, cats: [title],
    html: `<p>This is a list of all ${nf(units.length)} ${ship ? 'ships' : 'playable characters'} in <i>${GAME}</i> that can currently be obtained. Click a column heading to sort the list.</p>${t.html}`,
  };
}

async function legendsPage() {
  const units = await Promise.all(DB.legends.filter(id => BY_ID.has(id)).map(id => get(`data/units/${enc(id)}.json`)));
  const t = dataTable({
    items: units, sort: [0, 1], pageSize: 100,
    columns: ['Legend', 'Side', 'Roles', 'Required units', 'Highest relic required'],
    cells: u => {
      const relics = u.unlock.filter(r => r.type === 'relic').map(r => r.value);
      return [{ t: u.name, img: u.img, to: `#/unit/${u.id}` }, u.align, u.roles.join(', '), u.unlock.length, relics.length ? `Relic ${Math.max(...relics)}` : '-'];
    },
  });
  return {
    title: 'Galactic Legends', read: '#/legends', nav: '#/legends', after: t.after, toc: false, cats: ['Characters', 'Galactic Legend'],
    html: `<p><b>Galactic Legends</b> are a group of characters that carry the Galactic Legend tag. There are currently ${units.length}. Each one is unlocked through a Journey Guide event that requires other units to reach set star, gear or relic levels. The requirements are listed on each unit's page.</p>${t.html}`,
  };
}

async function unitPage(id) {
  const u = await get(`data/units/${enc(id)}.json`);
  let notes = null;
  try { notes = markdown(await get(`content/units/${enc(id)}.md`, 'text')); } catch { /* no notes yet */ }
  const done = new Set(store.get('have:' + id));
  const kind = u.ship ? 'ship' : 'character';
  const facts = [
    u.roles.length ? `the ${u.roles.length > 1 ? 'roles' : 'role'} ${joinList(u.roles.map(catLink))}` : '',
    u.tags.length ? `the ${u.tags.length > 1 ? 'tags' : 'tag'} ${joinList(u.tags.map(catLink))}` : '',
  ].filter(Boolean);
  const lead = `<p><b>${esc(u.name)}</b> is a ${catLink(u.align)} ${kind} in <i>${GAME}</i>.${facts.length ? ` The unit has ${facts.join(' and ')}.` : ''}${u.crew.length ? ` The ship is crewed by ${joinList(u.crew.map(c => (BY_ID.has(c) ? `<a href="#/unit/${esc(c)}">${esc(BY_ID.get(c).n)}</a>` : esc(c))))}.` : ''}</p>
    ${u.description ? `<p>In-game description: <i>${esc(u.description)}</i></p>` : ''}`;
  const infobox = `<table class="infobox"><tbody>
    <tr><th colspan="2" class="ib-title ${{ 'Light Side': 'ls', 'Dark Side': 'ds' }[u.align] || ''}">${esc(u.name)}</th></tr>
    <tr><td colspan="2" class="ib-image">${hasIcon(u.img) ? `<img src="img/${esc(u.img)}.webp" alt="${esc(u.name)}" width="128" height="128">` : ''}</td></tr>
    <tr><th scope="row">Side</th><td>${catLink(u.align)}</td></tr>
    <tr><th scope="row">Type</th><td>${catLink(u.ship ? 'Ships' : 'Characters')}</td></tr>
    ${u.roles.length ? `<tr><th scope="row">Role</th><td>${u.roles.map(catLink).join(', ')}</td></tr>` : ''}
    ${u.tags.length ? `<tr><th scope="row">Tags</th><td>${u.tags.map(catLink).join(', ')}</td></tr>` : ''}
    ${u.speed ? `<tr><th scope="row">Speed</th><td>${u.speed}<br><small>${u.ship ? 'Base value' : 'Gear 13, no mods'}</small></td></tr>` : ''}
    ${u.crew.length ? `<tr><th scope="row">Crew</th><td>${u.crew.map(c => unitLink(c)).join('<br>')}</td></tr>` : ''}
    <tr><th scope="row">Game ID</th><td><code>${esc(u.id)}</code></td></tr></tbody></table>`;

  const parts = [];
  if (u.abilities.length) {
    parts.push(`<h2>Abilities</h2><p class="note">Descriptions are for the highest ability level.</p>
      <div class="tablewrap"><table class="wikitable pre"><thead><tr><th scope="col">Ability</th><th scope="col">Type</th><th scope="col">Cooldown</th><th scope="col">Description</th></tr></thead><tbody>
      ${u.abilities.map(a => `<tr><td><span class="cell">${icon(a.icon, '', 32)}<b>${esc(a.name)}</b></span>${a.zeta ? '<br><span class="zeta">Zeta ability</span>' : ''}${a.omicron ? `<br><span class="omicron">Omicron: ${esc(a.omicron)}</span>` : ''}</td><td>${esc(a.kind)}</td><td class="num">${a.cooldown || '-'}</td><td>${esc(a.text.trim().replace(/\n{3,}/g, '\n\n'))}</td></tr>`).join('')}
      </tbody></table></div>`);
  }
  const acq = [];
  if (u.farm.length) acq.push(`<h3>Shards</h3><p>Shards drop from these campaign battles.</p><ul>${u.farm.map(f => `<li>${esc(f)}</li>`).join('')}</ul>`);
  if (u.unlock.length) {
    acq.push(`<h3>Unlock requirements</h3><p>${esc(u.name)} is unlocked through an event that requires the units below. Tick the ones you have; the ticks are stored in your browser only.</p>
      <div class="tablewrap"><table class="wikitable"><thead><tr><th scope="col">Have</th><th scope="col">Unit</th><th scope="col">Required level</th></tr></thead><tbody>
      ${u.unlock.map(r => `<tr><td class="center"><input type="checkbox" data-req="${esc(r.id)}"${done.has(r.id) ? ' checked' : ''} aria-label="${esc(BY_ID.get(r.id)?.n || r.id)} at ${level(r)}"></td><td>${unitLink(r.id)}</td><td>${level(r)}</td></tr>`).join('')}
      </tbody></table></div>`);
  }
  if (!acq.length) acq.push('<p>The game data lists no campaign battle or unlock event for this unit. Check the in-game store and event calendar.</p>');
  parts.push(`<h2>Acquisition</h2>${acq.join('')}`);
  if (u.gear.length) {
    parts.push(`<h2>Gear</h2><div class="tablewrap"><table class="wikitable"><thead><tr><th scope="col">Tier</th><th scope="col">Pieces</th></tr></thead><tbody>
      ${u.gear.map(g => `<tr><th scope="row">Gear ${g.tier}</th><td>${g.items.map(i => {
        const item = GEAR[i] || { n: i };
        return `<a href="#/table/gear?q=${enc(item.n)}" title="${esc(item.n)}">${hasIcon(item.img) ? `<img class="icon" src="img/${esc(item.img)}.webp" alt="${esc(item.n)}" width="32" height="32" loading="lazy">` : esc(item.n)}</a>`;
      }).join(' ')}</td></tr>`).join('')}</tbody></table></div>`);
  }
  if (u.mods) {
    parts.push(`<h2>Recommended mods</h2><p>The game suggests ${joinList(u.mods.sets.map(s => `${s.count} &times; ${esc(s.name)}`))}.</p>
      <div class="tablewrap"><table class="wikitable"><thead><tr><th scope="col">Shape</th><th scope="col">Primary stat</th></tr></thead><tbody>
      ${u.mods.primaries.map(p => `<tr><td>${esc(p.slot)}</td><td>${esc(p.stat)}</td></tr>`).join('')}</tbody></table></div>`);
  }
  if (u.neededFor.length) {
    parts.push(`<h2>Required for</h2><p>${esc(u.name)} is part of the unlock requirements for:</p><ul>${u.neededFor.map(r => `<li>${unitLink(r.id)} (${level(r)})</li>`).join('')}</ul>`);
  }
  const notesEdit = notes ? `${GH}/edit/main/content/units/${enc(id)}.md` : `${GH}/new/main/content/units?filename=${enc(id)}.md`;
  parts.push(`<h2>Notes<span class="editsection">[<a href="${notesEdit}">${notes ? 'edit' : 'add'}</a>]</span></h2>` +
    (notes ? notes.html : mbox(`This page has no community notes yet. You can <a class="external" href="${notesEdit}">add some on GitHub</a>.`)));

  const cats = [u.ship ? 'Ships' : 'Characters', u.align, ...u.roles, ...u.tags];
  const legends = DB.legends.filter(x => BY_ID.has(x));
  return {
    title: u.name, read: `#/unit/${id}`, nav: '', source: `${GH}/blob/main/data/units/${enc(id)}.json`,
    edit: notesEdit, editLabel: notes ? 'Edit notes' : 'Add notes', history: `${GH}/commits/main/content/units/${enc(id)}.md`,
    html: infobox + lead + parts.join(''), cats,
    navbox: u.tags.includes('Galactic Legend') ? navbox('<a href="#/legends">Galactic Legends</a>', legends.map(x => (x === id ? `<b>${esc(BY_ID.get(x).n)}</b>` : `<a href="#/unit/${x}">${esc(BY_ID.get(x).n)}</a>`))) : '',
    after: () => $$('[data-req]').forEach(box => box.addEventListener('change', () => store.set('have:' + id, $$('[data-req]').filter(b => b.checked).map(b => b.dataset.req)))),
  };
}

async function tablePage(id, params) {
  const t = await get(`data/tables/${enc(id)}.json`);
  const meta = DB.tables.find(x => x.id === id) || {};
  const grid = dataTable({
    items: t.rows, q: params.get('q') || '', pageSize: 100,
    columns: t.columns, cells: r => r,
  });
  return {
    title: t.title, read: `#/table/${id}`, nav: `#/table/${id}`, source: `${GH}/blob/main/data/tables/${enc(id)}.json`, after: grid.after, toc: false,
    cats: ['Data tables', meta.group],
    html: `<p>${esc(t.blurb)} The table has ${nf(t.rows.length)} entries and is generated from the <a class="external" href="${SOURCE}">public game data</a>.</p>${grid.html}`,
  };
}

async function dataPage(file) {
  const sets = await get('data/datasets.json');
  const docs = await get('content/data-files.json').catch(() => ({}));
  const d = file && sets.find(x => x.file === file);
  if (file && !d) throw new Error('missing');
  const format = x => ({ list: 'List', map: 'Map', string: 'Text' }[x.kind] || x.kind);
  if (!d) {
    const grid = dataTable({
      items: sets, sort: [0, 1], pageSize: 200,
      columns: ['File', 'Format', 'Entries', 'Description'],
      cells: x => [{ t: x.file, to: `#/data/${enc(x.file)}` }, format(x), x.count, docs[x.file] || ''],
    });
    return {
      title: 'Game data', read: '#/data', nav: '#/data', toc: false, after: grid.after, cats: ['Game data'],
      html: `<p>The game's configuration is published as a set of JSON files in the <a class="external" href="${SOURCE}">swgoh-utils/gamedata</a> repository. This wiki is built from ${sets.length} of them. The table lists each file with its format and a description. Open a file to see its fields and a sample.</p>
        <p>Most files are lists of records. Some are maps of names to values, and two hold a single text value. The entries column counts records in a list and keys in a map.</p>
        <p>Text such as unit names is not stored in these files. They hold translation keys instead, which are resolved with <code>Loc_ENG_US.txt.json</code>. Many files refer to each other by ID. For example, a unit in <code>units.json</code> lists skill IDs that are defined in <code>skill.json</code>, and each skill points to an ability in <code>ability.json</code>.</p>${grid.html}`,
    };
  }
  const what = d.kind === 'list' ? `a list of ${nf(d.count)} ${d.count === 1 ? 'record' : 'records'}` : d.kind === 'map' ? `a map with ${nf(d.count)} keys` : 'a single text value';
  let body = '';
  if (d.kind === 'list') {
    try {
      const rec = JSON.parse(d.sample);
      const kind = v => (Array.isArray(v) ? `list (${v.length})` : v === null ? 'empty' : typeof v === 'object' ? 'object' : typeof v);
      const example = v => { const t = typeof v === 'object' ? JSON.stringify(v) : String(v); return t.length > 70 ? `${t.slice(0, 70)}...` : t; };
      body += `<h2>Fields</h2><p>Types and example values come from the first record.</p><div class="tablewrap"><table class="wikitable"><thead><tr><th scope="col">Field</th><th scope="col">Type</th><th scope="col">Example</th></tr></thead><tbody>
        ${Object.entries(rec).map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td>${kind(v)}</td><td><code>${esc(example(v))}</code></td></tr>`).join('')}</tbody></table></div>`;
    } catch {
      if (d.fields.length) body += `<h2>Fields</h2><div class="catcols"><ul>${d.fields.map(f => `<li><code>${esc(f)}</code></li>`).join('')}</ul></div>`;
    }
  } else if (d.sections.some(x => x.size !== null)) {
    body += `<h2>Sections</h2><div class="tablewrap"><table class="wikitable"><thead><tr><th scope="col">Key</th><th scope="col">Type</th><th scope="col">Size</th></tr></thead><tbody>
      ${d.sections.map(x => `<tr><td><code>${esc(x.key)}</code></td><td>${esc(x.type)}</td><td class="num">${x.size === null ? '' : nf(x.size)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  body += `<h2>${d.kind === 'list' ? 'Sample record' : 'Sample'}</h2><pre>${esc(d.sample)}</pre>`;
  if (d.named.length) body += `<h2>Named records</h2><p>Records that carry a name, up to 400.</p><div class="catcols"><ul>${d.named.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`;
  return {
    title: d.file, read: `#/data/${enc(d.file)}`, nav: '#/data', source: SOURCE, cats: ['Game data'],
    html: `<p><code>${esc(d.file)}</code> is ${what}.${d.version ? ` It was last changed in game data version ${esc(d.version)}.` : ''} ${esc(docs[d.file] || '')}</p><p class="hatnote">See also: <a href="#/data">Game data</a></p>${body}`,
  };
}

async function articlePage(slug) {
  const meta = ARTICLES.find(a => a.slug === slug);
  const md = markdown(await get(`content/${enc(slug)}.md`, 'text'));
  const title = meta ? meta.title : md.title || slug;
  return {
    title, read: `#/guide/${slug}`, nav: `#/guide/${slug}`, edit: `${GH}/edit/main/content/${enc(slug)}.md`, history: `${GH}/commits/main/content/${enc(slug)}.md`,
    editSections: true, html: md.html, cats: md.cats.length ? md.cats : [meta && meta.group === 'project' ? 'Project pages' : 'Articles'],
  };
}

function categoryPage(name) {
  const units = CATS.get(name) || [];
  const tables = DB.tables.filter(t => name === 'Data tables' || t.group === name);
  const articles = ARTICLES.filter(a => (name === 'Articles' && a.group !== 'project') || (name === 'Project pages' && a.group === 'project'));
  const chars = units.filter(u => !u.ship), ships = units.filter(u => u.ship);
  const list = items => `<div class="catcols"><ul>${items.join('')}</ul></div>`;
  let html = '';
  const total = units.length + tables.length + articles.length;
  html += total ? `<p>This category has ${nf(total)} ${total === 1 ? 'page' : 'pages'}.</p>` : '<p>This category has no pages.</p>';
  if (chars.length) html += `<h2>Characters (${nf(chars.length)})</h2>${list(chars.map(u => `<li><a href="#/unit/${u.id}">${esc(u.n)}</a></li>`))}`;
  if (ships.length) html += `<h2>Ships (${nf(ships.length)})</h2>${list(ships.map(u => `<li><a href="#/unit/${u.id}">${esc(u.n)}</a></li>`))}`;
  if (tables.length) html += `<h2>Data tables (${tables.length})</h2>${list(tables.map(t => `<li><a href="#/table/${t.id}">${esc(t.title)}</a></li>`))}`;
  if (articles.length) html += `<h2>Articles (${articles.length})</h2>${list(articles.map(a => `<li><a href="#/guide/${a.slug}">${esc(a.title)}</a></li>`))}`;
  return { title: `Category:${name}`, read: `#/category/${enc(name)}`, nav: '', html, toc: false, cats: [] };
}

function categoriesPage() {
  const group = (title, names) => `<h2>${title}</h2><div class="catcols"><ul>${names.map(n => `<li>${catLink(n)} <span class="muted">(${CATS.get(n).length})</span></li>`).join('')}</ul></div>`;
  const roles = [...new Set(DB.units.flatMap(u => u.roles))].sort(), tags = [...new Set(DB.units.flatMap(u => u.tags))].sort();
  return {
    title: 'Categories', special: true, read: '#/categories', nav: '#/categories', toc: false,
    html: `<p>Every unit belongs to a category for its type, side, roles and tags.</p>${group('Type', ['Characters', 'Ships'])}${group('Side', ['Light Side', 'Dark Side', 'Neutral'].filter(n => CATS.has(n)))}${group('Role', roles)}${group('Tag', tags)}
      <h2>Other</h2><div class="catcols"><ul><li>${catLink('Articles')}</li><li>${catLink('Project pages')}</li><li>${catLink('Data tables')}</li><li>${catLink('Game data')}</li></ul></div>`,
  };
}

async function allPage() {
  const sets = await get('data/datasets.json').catch(() => []);
  const all = [...DB.units.map(u => [u.n, `#/unit/${u.id}`]), ...ARTICLES.map(a => [a.title, `#/guide/${a.slug}`]), ...DB.tables.map(t => [t.title, `#/table/${t.id}`]),
    ...sets.map(d => [d.file, `#/data/${enc(d.file)}`]), ['Characters', '#/characters'], ['Ships', '#/ships'], ['Galactic Legends', '#/legends'], ['Game data', '#/data']];
  all.sort((a, b) => collator.compare(a[0], b[0]));
  const groups = new Map();
  for (const [n, to] of all) {
    const letter = /^[a-z]/i.test(n) ? n[0].toUpperCase() : /^\d/.test(n) ? '0-9' : 'Other';
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter).push(`<li><a href="${esc(to)}">${esc(n)}</a></li>`);
  }
  return {
    title: 'All pages', special: true, read: '#/all', nav: '#/all',
    html: `<p>${nf(all.length)} pages in alphabetical order.</p>${[...groups].map(([l, items]) => `<h2>${l}</h2><div class="catcols"><ul>${items.join('')}</ul></div>`).join('')}`,
  };
}

async function searchPage(arg, params) {
  const q = (params.get('q') || '').trim();
  if (!q) return { title: 'Search', special: true, read: '#/search', html: '<p>Type a name in the search box.</p>', toc: false };
  $('#q').value = q;
  const needle = q.toLowerCase();
  const texts = await Promise.all(ARTICLES.map(a => get(`content/${enc(a.slug)}.md`, 'text').catch(() => '')));
  const plainText = md => md.replace(/\[\[|\]\]|\*\*|[#`|]/g, ' ').replace(/\s+/g, ' ');
  const mark = (s, n) => { const k = s.toLowerCase().indexOf(n); return k < 0 ? esc(s.slice(0, 140)) : `${esc(s.slice(Math.max(0, k - 60), k))}<b>${esc(s.slice(k, k + n.length))}</b>${esc(s.slice(k + n.length, k + n.length + 80))}`; };
  const rows = [];
  for (const u of DB.units) {
    const extra = `${u.tags.join(' ')} ${u.roles.join(' ')} ${u.a}`.toLowerCase();
    if (u.n.toLowerCase().includes(needle)) rows.push([0, `<a href="#/unit/${u.id}">${esc(u.n)}</a>`, `${u.a} ${u.ship ? 'ship' : 'character'}. ${u.roles.concat(u.tags).join(', ')}`]);
    else if (extra.includes(needle)) rows.push([2, `<a href="#/unit/${u.id}">${esc(u.n)}</a>`, `${u.a} ${u.ship ? 'ship' : 'character'}. ${u.roles.concat(u.tags).join(', ')}`]);
  }
  ARTICLES.forEach((a, i) => {
    const text = plainText(texts[i]);
    if (a.title.toLowerCase().includes(needle)) rows.push([0, `<a href="#/guide/${a.slug}">${esc(a.title)}</a>`, esc(a.summary)]);
    else if (text.toLowerCase().includes(needle)) rows.push([1, `<a href="#/guide/${a.slug}">${esc(a.title)}</a>`, mark(text, needle)]);
  });
  DB.tables.forEach(t => { if (`${t.title} ${t.group}`.toLowerCase().includes(needle)) rows.push([1, `<a href="#/table/${t.id}">${esc(t.title)}</a>`, 'Data table']); });
  const seen = new Set();
  for (const g of Object.values(GEAR)) {
    if (g.n.toLowerCase().includes(needle) && !seen.has(g.n) && seen.size < 15) { seen.add(g.n); rows.push([3, `<a href="#/table/gear?q=${enc(g.n)}">${esc(g.n)}</a>`, 'Gear']); }
  }
  rows.sort((a, b) => a[0] - b[0]);
  return {
    title: 'Search results', special: true, read: `#/search?q=${enc(q)}`, toc: false,
    html: rows.length ? `<p>${nf(rows.length)} ${rows.length === 1 ? 'result' : 'results'} for <b>${esc(q)}</b>.</p><ol class="results">${rows.slice(0, 100).map(r => `<li>${r[1]}<div class="snip">${r[2]}</div></li>`).join('')}</ol>`
      : `<p>No results for <b>${esc(q)}</b>. Try part of a name, a faction such as <i>Empire</i>, or a role.</p>`,
  };
}

function missingPage(title) {
  return {
    title, read: `#/missing/${enc(title)}`, cats: [], toc: false,
    html: `${mbox('This page does not exist yet.')}<p>You can <a href="#/search?q=${enc(title)}">search for &ldquo;${esc(title)}&rdquo;</a> or <a class="external" href="${GH}/new/main/content?filename=${slugify(title) || 'new-page'}.md">create it on GitHub</a>. New articles start with a <code># Title</code> line. See <a href="#/guide/contributing">Help:Editing</a>.</p>`,
  };
}

/* ---------- shell ---------- */
function buildPanel() {
  const li = ([to, name]) => `<li><a href="${esc(to)}">${esc(name)}</a></li>`;
  const group = (title, items) => `<h3>${title}</h3><ul>${items.map(li).join('')}</ul>`;
  const articles = ARTICLES.filter(a => a.group !== 'project').map(a => [`#/guide/${a.slug}`, a.title]);
  $('#panel').innerHTML =
    group('Navigation', [['#/', 'Main page'], ['#/characters', 'Characters'], ['#/ships', 'Ships'], ['#/legends', 'Galactic Legends'], ['#/categories', 'Categories'], ['#/all', 'All pages'], ['#/random', 'Random unit']]) +
    group('Articles', articles) +
    group('Game data', [['#/table/gear', 'Gear'], ['#/table/materials', 'Materials'], ['#/table/nodes', 'Farming nodes'], ['#/table/requirements', 'Unlock requirements'], ['#/table/mod-sets', 'Mod sets'], ['#/table/datacron-sets', 'Datacron sets'], ['#/table/territory-battles', 'Territory Battles'], ['#/table/events', 'Events'], ['#/data', 'All game data']]) +
    group('Community', [['#/guide/contributing', 'Help:Editing'], ['#/guide/about', 'About'], [`${GH}/commits/main`, 'Recent changes'], [GH, 'Source code']]) +
    '<h3>Appearance</h3><ul class="theme"><li><button type="button" data-theme="light">Light</button></li><li><button type="button" data-theme="dark">Dark</button></li></ul>';
  const mark = () => $$('#panel .theme button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === document.documentElement.dataset.theme)));
  $('#panel .theme').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    document.documentElement.dataset.theme = b.dataset.theme;
    try { localStorage.setItem('theme', b.dataset.theme); } catch { /* private mode */ }
    mark();
  });
  mark();
  $('#p-personal').innerHTML = `<a href="#/guide/contributing">Contribute</a><a href="${GH}">GitHub</a>`;
  $('#footer').innerHTML = `<ul><li><a href="#/guide/about">About ${SITE}</a></li><li><a href="#/guide/about">Privacy</a></li><li><a href="#/guide/about">Disclaimers</a></li><li><a href="${GH}">Source code</a></li></ul>
    <p>Game data version ${esc(DB.version.split(':')[0])}, built ${esc(DB.built)}.</p>
    <p>${SITE} is an unofficial fan project. It is not affiliated with or endorsed by Electronic Arts, Capital Games, Lucasfilm or Disney. Game text and images belong to their owners.</p>`;
}

const routes = {
  '': homePage, characters: (a, p) => unitListPage(false, p), ships: (a, p) => unitListPage(true, p), legends: legendsPage,
  unit: unitPage, table: tablePage, data: dataPage, guide: articlePage, category: categoryPage, categories: categoriesPage,
  all: allPage, search: searchPage, missing: missingPage,
};
let turn = 0;
async function route() {
  const mine = ++turn;
  const hash = location.hash;
  if (hash && !hash.startsWith('#/')) return;
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page = '', ...rest] = path.split('/').filter((x, i) => i === 0 || x).map(decodeURIComponent);
  const arg = rest.join('/');
  const params = new URLSearchParams(query);
  if (page === 'random') { location.replace(`#/unit/${DB.units[Math.floor(Math.random() * DB.units.length)].id}`); return; }
  let result;
  try {
    if (!routes[page]) throw new Error('missing');
    result = await routes[page](arg, params);
  } catch {
    result = { title: 'Page not found', cats: [], toc: false, special: true, html: `${mbox('There is no page at this address.')}<p>Try the search box, or go to the <a href="#/">main page</a> or <a href="#/all">all pages</a>.</p>` };
  }
  if (mine !== turn) return;
  if (page !== 'search' && document.activeElement !== $('#q')) $('#q').value = '';
  show(result);
}

function setupSearch() {
  const input = $('#q'), list = $('#results'), form = $('#search');
  const seen = new Set();
  const entries = [
    ...ARTICLES.map(a => ({ n: a.title, to: `#/guide/${a.slug}`, kind: 'Article' })),
    ...DB.units.map(u => ({ n: u.n, to: `#/unit/${u.id}`, kind: u.ship ? 'Ship' : 'Character', img: u.img, extra: `${u.tags.join(' ')} ${u.roles.join(' ')}`.toLowerCase() })),
    ...DB.tables.map(t => ({ n: t.title, to: `#/table/${t.id}`, kind: 'Data table' })),
    ...Object.values(GEAR).map(g => ({ n: g.n, to: `#/table/gear?q=${enc(g.n)}`, kind: 'Gear', img: g.img })),
  ].filter(e => { const k = e.kind + e.n; if (seen.has(k)) return false; seen.add(k); return true; });
  let selected = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); selected = -1; };
  const go = href => { location.hash = href; input.blur(); close(); };
  const mark = () => {
    $$('li', list).forEach((li, i) => li.setAttribute('aria-selected', String(i === selected)));
    if (selected >= 0) input.setAttribute('aria-activedescendant', `r${selected}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const hits = q => {
    const n = q.toLowerCase();
    const score = e => { const name = e.n.toLowerCase(); return name === n ? 0 : name.startsWith(n) ? 1 : name.includes(n) ? 2 : e.extra && e.extra.includes(n) ? 3 : 9; };
    return entries.map(e => [score(e), e]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || collator.compare(a[1].n, b[1].n)).slice(0, 10).map(x => x[1]);
  };
  input.addEventListener('input', () => {
    const q = input.value.trim();
    if (!q) return close();
    list.innerHTML = hits(q).map((e, i) => `<li role="option" id="r${i}" aria-selected="false"><a href="${esc(e.to)}">${e.img ? icon(e.img, '', 22) : ''}<span>${esc(e.n)}</span><small>${e.kind}</small></a></li>`).join('') +
      `<li class="none" role="option" id="rmore" aria-selected="false"><a href="#/search?q=${enc(q)}">Search for pages containing &ldquo;${esc(q)}&rdquo;</a></li>`;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    selected = -1;
  });
  input.addEventListener('keydown', e => {
    const items = $$('li', list);
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !list.hidden && items.length) {
      e.preventDefault();
      selected = (selected + (e.key === 'ArrowDown' ? 1 : selected < 0 ? 0 : -1) + items.length) % items.length;
      mark();
      items[selected].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Escape') close();
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    const items = $$('li a', list);
    if (selected >= 0 && items[selected]) return go(items[selected].getAttribute('href'));
    const first = hits(q)[0];
    go(first && first.n.toLowerCase() === q.toLowerCase() ? first.to : `#/search?q=${enc(q)}`);
  });
  list.addEventListener('click', e => { if (e.target.closest('a')) { input.value = ''; close(); } });
  document.addEventListener('click', e => { if (!e.target.closest('#search')) close(); });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
    if (e.key === 'Escape') { $('#panel').classList.remove('open'); $('#menu').setAttribute('aria-expanded', 'false'); }
  });
}

main.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  const href = a && a.getAttribute('href');
  if (!href || href.startsWith('#/')) return;
  e.preventDefault();
  const target = document.getElementById(decodeURIComponent(href.slice(1)));
  if (!target) return;
  target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
});
$('#menu').addEventListener('click', () => $('#menu').setAttribute('aria-expanded', String($('#panel').classList.toggle('open'))));
$('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); });

(async () => {
  try {
    DB = await get('data/index.json');
    DATA_V = (DB.source && DB.source.commit ? DB.source.commit.slice(0, 7) : DB.built) || '';
    [GEAR, ARTICLES] = await Promise.all([get('data/gear.json'), get('content/pages.json')]);
    try { MISSING = new Set(await get('data/missing-icons.json')); } catch { /* none recorded */ }
  } catch {
    main.innerHTML = '<h1 id="firstHeading">The wiki data did not load</h1><div id="bodyContent"><p>Check your connection and reload the page. If you opened the file directly, serve the folder over HTTP instead.</p></div>';
    return;
  }
  BY_ID = new Map(DB.units.map(u => [u.id, u]));
  buildIndexes();
  buildPanel();
  setupSearch();
  addEventListener('hashchange', route);
  route();
})();
