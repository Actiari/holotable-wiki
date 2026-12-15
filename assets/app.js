'use strict';
// Change this if the repository is renamed or forked; "Edit" links use it.
const REPO = 'Actiari/holotable-wiki';

const GUIDES = [
  ['beginner', 'Beginner guide'], ['game-modes', 'Game modes'], ['raids', 'Raid guide'], ['eras', 'Eras'],
  ['mods', 'Mod guide'], ['datacrons', 'Datacron guide'], ['gear-and-relics', 'Gear and relics'], ['glossary', 'Glossary'],
  ['contributing', 'How to edit'], ['about', 'About and sources'],
];

const $ = sel => document.querySelector(sel);
const main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cache = new Map();
function get(url, type = 'json') {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r[type](); })
      .catch(e => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}
let DB, BY_ID, GEAR, MISSING = new Set();

const initials = name => name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('');
const hasIcon = img => img && !MISSING.has(img);
const hex = (img, name, size = '') => `<span class="hex ${size}">${hasIcon(img) ? `<img src="img/${esc(img)}.webp" alt="" loading="lazy">` : esc(initials(name))}</span>`;
const icon = img => (hasIcon(img) ? `<img class="ic" src="img/${esc(img)}.webp" alt="" loading="lazy">` : '');
const alignClass = a => (a === 'Light Side' ? 'ls' : a === 'Dark Side' ? 'ds' : '');
const unitLink = (id, size) => {
  const u = BY_ID.get(id);
  return u ? `<a class="cell" href="#/unit/${esc(id)}">${hex(u.img, u.n, size)}<span>${esc(u.n)}</span></a>` : esc(id);
};
const level = r => (r.type === 'relic' ? `Relic ${r.value}` : r.type === 'gear' ? `Gear ${r.value}` : `${r.value} stars`);
const store = {
  get: key => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } },
  set: (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};

/* ---------- markdown (headings, lists, tables, links) ---------- */
function inline(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/\[\[([^\]]+)\]\]/g, (m, name) => {
      const u = DB.units.find(x => esc(x.n) === name);
      return u ? `<a href="#/unit/${u.id}">${name}</a>` : name;
    })
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|#\/)[^)\s]+)\)/g, '<a href="$2">$1</a>');
}
function markdown(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  let html = '', i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const heading = /^(#{1,3}) (.*)/.exec(line);
    if (heading) { html += `<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`; i++; continue; }
    if (/^\|/.test(line)) {
      const rows = [];
      while (/^\|/.test(lines[i] || '')) rows.push(lines[i++].replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
      const [head, , ...body] = rows;
      html += `<div class="scroll"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      continue;
    }
    const list = /^(-|\d+\.) /.exec(line);
    if (list) {
      const tag = list[1] === '-' ? 'ul' : 'ol';
      const items = [];
      while (/^(-|\d+\.) /.test(lines[i] || '')) items.push(lines[i++].replace(/^(-|\d+\.) /, ''));
      html += `<${tag}>${items.map(x => `<li>${inline(x)}</li>`).join('')}</${tag}>`;
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const para = [];
    while (lines[i] && !/^(#{1,3} |\||-\s|\d+\. )/.test(lines[i])) para.push(lines[i++]);
    html += `<p>${inline(para.join(' '))}</p>`;
  }
  return html;
}

/* ---------- pages ---------- */
function home() {
  const chars = DB.units.filter(u => !u.ship).length, ships = DB.units.length - chars;
  const tiles = [['#/characters', 'Characters', chars], ['#/ships', 'Ships', ships], ['#/legends', 'Galactic Legends', DB.legends.length],
    ...DB.tables.map(t => [`#/table/${t.id}`, t.title, t.count])];
  return `<div class="hero"><h1>Holotable Wiki</h1>
    <p>A community wiki for <em>Star Wars: Galaxy of Heroes</em>. Unit pages, requirements and farming locations come straight from the game data.</p>
    <p><a href="#/guide/beginner">New to the game? Start with the beginner guide</a></p></div>
    <h2>Galactic Legends</h2><ul class="tiles">${DB.legends.filter(id => BY_ID.has(id)).map(id => { const u = BY_ID.get(id); return `<li><a href="#/unit/${id}">${hex(u.img, u.n, 'md')}<span>${esc(u.n)}</span></a></li>`; }).join('')}</ul>
    <h2>Browse the data</h2><ul class="tiles">${tiles.map(([to, name, n]) => `<li><a href="${to}"><span>${esc(name)}</span><small>${n.toLocaleString()} entries</small></a></li>`).join('')}</ul>`;
}

function unitList(ship, params) {
  const units = DB.units.filter(u => u.ship === (ship ? 1 : 0));
  const options = key => [...new Set(units.flatMap(u => u[key]))].sort();
  const select = (name, label, values) => `<label class="sr" for="f-${name}">${label}</label><select id="f-${name}" data-filter="${name}"><option value="">${label}: all</option>${values.map(v => `<option ${params.get(name) === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  main.innerHTML = `<h1>${ship ? 'Ships' : 'Characters'}</h1>
    <div class="filters"><label class="sr" for="f-q">Name</label><input id="f-q" data-filter="q" placeholder="Filter by name" value="${esc(params.get('q') || '')}">
    ${select('a', 'Side', ['Light Side', 'Dark Side', 'Neutral'])}${select('role', 'Role', options('roles'))}${select('tag', 'Faction or tag', options('tags'))}
    <span class="muted" id="count" role="status"></span></div><ul class="tiles" id="list"></ul>`;
  const draw = () => {
    const f = Object.fromEntries([...main.querySelectorAll('[data-filter]')].map(el => [el.dataset.filter, el.value]));
    const hits = units.filter(u => u.n.toLowerCase().includes(f.q.toLowerCase()) && (!f.a || u.a === f.a) && (!f.role || u.roles.includes(f.role)) && (!f.tag || u.tags.includes(f.tag)));
    $('#count').textContent = `${hits.length} of ${units.length}`;
    $('#list').innerHTML = hits.map(u => `<li><a href="#/unit/${u.id}">${hex(u.img, u.n, 'md')}<span>${esc(u.n)}</span><small class="${alignClass(u.a)}">${esc(u.a)}</small></a></li>`).join('') || '<li class="muted">No units match. Clear a filter to see more.</li>';
  };
  main.querySelectorAll('[data-filter]').forEach(el => el.addEventListener('input', draw));
  draw();
}

function legendPage() {
  return `<h1>Galactic Legends</h1><p>Open a Legend to see its full requirements and track your progress.</p>
    <ul class="tiles">${DB.legends.filter(id => BY_ID.has(id)).map(id => { const u = BY_ID.get(id); return `<li><a href="#/unit/${id}">${hex(u.img, u.n, 'lg')}<span>${esc(u.n)}</span><small class="${alignClass(u.a)}">${esc(u.a)}</small></a></li>`; }).join('')}</ul>`;
}

async function unitPage(id) {
  const u = await get(`data/units/${encodeURIComponent(id)}.json`);
  let notes = '';
  try { notes = markdown(await get(`content/units/${id}.md`, 'text')); } catch { /* no community notes yet */ }
  const done = new Set(store.get('have:' + id));
  const chips = list => list.map(x => `<span class="chip">${esc(x)}</span>`).join('') || '—';
  const unlock = u.unlock.length ? `<h2>Unlock requirements</h2>
    <p>Tick what you already have. Your ticks stay in this browser.</p>
    <p id="progtext" class="muted" role="status">${u.unlock.filter(r => done.has(r.id)).length} of ${u.unlock.length} ready</p>
    <progress id="prog" max="${u.unlock.length}" value="${u.unlock.filter(r => done.has(r.id)).length}" aria-label="Requirements met"></progress>
    <ul class="req">${u.unlock.map(r => `<li><input type="checkbox" data-req="${r.id}" ${done.has(r.id) ? 'checked' : ''} aria-label="I have ${esc(BY_ID.get(r.id)?.n)} at ${level(r)}">${unitLink(r.id)}<span>${level(r)}</span></li>`).join('')}</ul>` : '';
  const abilities = u.abilities.map(a => `<div class="card">${icon(a.icon)}<div><h3>${esc(a.name)}</h3>
    <span class="chip">${esc(a.kind)}</span>${a.cooldown ? `<span class="chip">Cooldown ${a.cooldown}</span>` : ''}${a.zeta ? '<span class="chip gold">Zeta</span>' : ''}${a.omicron ? `<span class="chip gold">Omicron: ${esc(a.omicron)}</span>` : ''}
    <p>${esc(a.text)}</p></div></div>`).join('');
  const gear = u.gear.length ? `<h2>Gear by tier</h2>${u.gear.map(g => `<div class="gear"><b>Gear ${g.tier}</b>${g.items.map(i => { const item = GEAR[i] || { n: i }; return `<a href="#/table/gear?q=${encodeURIComponent(item.n)}" title="${esc(item.n)}">${icon(item.img) || esc(item.n)}<span class="sr">${esc(item.n)}</span></a>`; }).join('')}</div>`).join('')}` : '';
  const mods = u.mods ? `<h2>Suggested mods</h2><p>The game's own recommendation. ${u.mods.sets.map(s => `<span class="chip">${s.count} × ${esc(s.name)} set</span>`).join('')}</p>
    <div class="scroll"><table><thead><tr><th>Slot</th><th>Primary stat</th></tr></thead><tbody>${u.mods.primaries.map(p => `<tr><td>${esc(p.slot)}</td><td>${esc(p.stat)}</td></tr>`).join('')}</tbody></table></div>` : '';
  const needed = u.neededFor.length ? `<h2>Needed to unlock</h2><ul class="req">${u.neededFor.map(r => `<li>${unitLink(r.id)}<span>at ${level(r)}</span></li>`).join('')}</ul>` : '';
  const tagLinks = u.tags.map(x => `<a class="chip" href="#/${u.ship ? 'ships' : 'characters'}?tag=${encodeURIComponent(x)}">${esc(x)}</a>`).join('') || '—';
  return `<h1>${esc(u.name)}</h1><div class="article"><div>
    <p>${esc(u.description)}</p>
    <h2>Community notes</h2>${notes || '<p class="muted">No notes yet. Add strategy, team ideas or farming tips.</p>'}
    <p><a href="https://github.com/${REPO}/${notes ? `edit/main/content/units/${id}.md` : `new/main/content/units?filename=${id}.md`}">${notes ? 'Edit these notes' : 'Add notes'} on GitHub</a></p>
    ${unlock}<h2>Abilities</h2><p class="muted">Text is for the highest ability level.</p>${abilities}${mods}${gear}${needed}</div>
    <aside class="infobox">${hex(u.img, u.name, 'lg')}<dl>
      <dt>Side</dt><dd class="${alignClass(u.align)}">${esc(u.align)}</dd>
      <dt>Type</dt><dd>${u.ship ? 'Ship' : 'Character'}</dd>
      <dt>Role</dt><dd>${chips(u.roles)}</dd>
      <dt>Tags</dt><dd>${tagLinks}</dd>
      ${u.speed ? `<dt>Speed</dt><dd>${u.speed}<br><small class="muted">${u.ship ? 'Base value' : 'At Gear 13, no mods'}</small></dd>` : ''}
      ${u.crew.length ? `<dt>Crew</dt><dd>${u.crew.map(c => unitLink(c)).join('<br>')}</dd>` : ''}
      <dt>Shards</dt><dd>${u.farm.map(esc).join('<br>') || 'No campaign node. Check events and stores in game.'}</dd>
    </dl></aside></div>`;
}

async function tablePage(id, params) {
  const t = await get(`data/tables/${encodeURIComponent(id)}.json`);
  const text = c => (c && typeof c === 'object' ? c.t : String(c));
  const cell = c => {
    if (!c || typeof c !== 'object') return esc(c);
    const inner = (c.img === undefined ? '' : icon(c.img) || '<span class="ic" aria-hidden="true"></span>') + `<span>${esc(c.t)}</span>`;
    return c.to ? `<a class="cell" href="${esc(c.to)}">${inner}</a>` : `<span class="cell">${inner}</span>`;
  };
  const index = t.rows.map(r => r.map(text).join(' ').toLowerCase());
  const SIZE = 100;
  let page = 0;
  main.innerHTML = `<h1>${esc(t.title)}</h1><p>${esc(t.blurb)}</p>
    <div class="filters"><label class="sr" for="tq">Filter this table</label><input id="tq" placeholder="Filter this table" value="${esc(params.get('q') || '')}">
    <span class="muted" id="count" role="status"></span><button class="btn" id="prev">Previous</button><button class="btn" id="next">Next</button></div>
    <div class="scroll"><table><thead><tr>${t.columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div>`;
  const draw = () => {
    const q = $('#tq').value.toLowerCase().trim();
    const hits = t.rows.filter((r, i) => index[i].includes(q));
    const pages = Math.max(1, Math.ceil(hits.length / SIZE));
    page = Math.min(page, pages - 1);
    $('#count').textContent = `${hits.length.toLocaleString()} entries, page ${page + 1} of ${pages}`;
    $('#prev').disabled = page === 0;
    $('#next').disabled = page >= pages - 1;
    $('#rows').innerHTML = hits.slice(page * SIZE, (page + 1) * SIZE).map(r => `<tr>${r.map(c => `<td>${cell(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${t.columns.length}">Nothing matches that filter.</td></tr>`;
  };
  $('#tq').addEventListener('input', () => { page = 0; draw(); });
  $('#prev').addEventListener('click', () => { page--; draw(); });
  $('#next').addEventListener('click', () => { page++; draw(); });
  draw();
}

async function dataPage(file) {
  const sets = await get('data/datasets.json');
  const d = sets.find(x => x.file === file);
  if (!d) {
    return `<h1>Game data files</h1><p>Every file in the public game data dump, with its size and fields. Open one to see a sample record.</p>
      <div class="scroll"><table><thead><tr><th>File</th><th>Records</th><th>Fields</th></tr></thead><tbody>${sets.map(x => `<tr><td><a href="#/data/${esc(x.file)}">${esc(x.file)}</a></td><td>${x.count.toLocaleString()}</td><td>${esc(x.fields.slice(0, 6).join(', '))}${x.fields.length > 6 ? '…' : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }
  return `<h1>${esc(d.file)}</h1><p><a href="#/data">All data files</a> · ${d.count.toLocaleString()} records · <a href="https://github.com/swgoh-utils/gamedata">Source repository</a></p>
    ${d.fields.length ? `<h2>Fields</h2><p>${d.fields.map(f => `<span class="chip">${esc(f)}</span>`).join('')}</p>` : ''}
    <h2>Sample record</h2><pre>${esc(d.sample)}</pre>
    ${d.named.length ? `<h2>Named records</h2><p class="muted">Up to 400 names.</p><p>${d.named.map(n => `<span class="chip">${esc(n)}</span>`).join('')}</p>` : ''}`;
}

async function guidePage(slug) {
  const known = GUIDES.find(g => g[0] === slug);
  if (!known) throw new Error('missing');
  const src = await get(`content/${slug}.md`, 'text');
  return `<article class="prose">${markdown(src)}<p><a href="https://github.com/${REPO}/edit/main/content/${slug}.md">Edit this page on GitHub</a> · <a href="https://github.com/${REPO}/commits/main/content/${slug}.md">Page history</a></p></article>`;
}

/* ---------- shell ---------- */
function nav() {
  const group = (title, links) => `<h2>${title}</h2><ul>${links.map(([to, name]) => `<li><a href="${to}">${esc(name)}</a></li>`).join('')}</ul>`;
  const byGroup = {};
  for (const t of DB.tables) (byGroup[t.group] = byGroup[t.group] || []).push([`#/table/${t.id}`, t.title]);
  $('#nav').innerHTML = group('Wiki', [['#/', 'Main page'], ['#/random', 'Random unit']]) +
    group('Units', [['#/characters', 'Characters'], ['#/ships', 'Ships'], ['#/legends', 'Galactic Legends']]) +
    group('Guides', GUIDES.map(([slug, name]) => [`#/guide/${slug}`, name])) +
    Object.entries(byGroup).map(([g, links]) => group(g, links)).join('') +
    group('Reference', [['#/data', 'Game data files']]);
}

let turn = 0;
async function route() {
  const mine = ++turn;
  const [pathPart, query] = location.hash.replace(/^#\/?/, '').split('?');
  if (location.hash === '#main') return;
  const [page, arg] = pathPart.split('/').map(decodeURIComponent);
  const params = new URLSearchParams(query);
  if (page === 'random') { location.replace('#/unit/' + DB.units[Math.floor(Math.random() * DB.units.length)].id); return; }
  try {
    let html;
    if (!page) html = home();
    else if (page === 'characters') unitList(false, params);
    else if (page === 'ships') unitList(true, params);
    else if (page === 'legends') html = legendPage();
    else if (page === 'unit') html = await unitPage(arg);
    else if (page === 'table') await tablePage(arg, params);
    else if (page === 'data') html = await dataPage(arg);
    else if (page === 'guide') html = await guidePage(arg);
    else throw new Error('missing');
    if (mine !== turn) return;
    if (html !== undefined) main.innerHTML = html;
  } catch (error) {
    if (mine !== turn) return;
    main.innerHTML = `<h1>Page not found</h1><p>There is no page at this address. <a href="#/">Go to the main page</a> or search above.</p>`;
  }
  main.querySelectorAll('[data-req]').forEach(box => box.addEventListener('change', () => {
    const boxes = [...main.querySelectorAll('[data-req]')];
    store.set('have:' + arg, boxes.filter(b => b.checked).map(b => b.dataset.req));
    const ready = boxes.filter(b => b.checked).length;
    $('#prog').value = ready;
    $('#progtext').textContent = `${ready} of ${boxes.length} ready`;
  }));
  const title = main.querySelector('h1');
  document.title = page && title ? `${title.textContent} · Holotable Wiki` : 'Holotable Wiki';
  document.querySelectorAll('#nav a').forEach(a => a.toggleAttribute('aria-current', false));
  $(`#nav a[href="${CSS.escape ? location.hash.split('?')[0] || '#/' : '#/'}"]`)?.setAttribute('aria-current', 'page');
  $('#nav').classList.remove('open');
  $('#menu').setAttribute('aria-expanded', 'false');
  scrollTo(0, 0);
}

function search() {
  const input = $('#q'), list = $('#results');
  let selected = -1;
  const entries = [
    ...GUIDES.map(([slug, name]) => ({ n: name, to: `#/guide/${slug}`, kind: 'Guide' })),
    ...DB.units.map(u => ({ n: u.n, to: `#/unit/${u.id}`, kind: u.ship ? 'Ship' : 'Character', img: u.img, tags: u.tags.join(' ') })),
    ...DB.tables.map(t => ({ n: t.title, to: `#/table/${t.id}`, kind: 'Table' })),
    ...Object.values(GEAR).map(g => ({ n: g.n, to: `#/table/gear?q=${encodeURIComponent(g.n)}`, kind: 'Gear', img: g.img })),
  ];
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); selected = -1; };
  const mark = () => {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', i === selected));
    if (selected >= 0) input.setAttribute('aria-activedescendant', 'r' + selected);
    list.children[selected]?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase().trim();
    if (!q) return close();
    const score = e => (e.n.toLowerCase().startsWith(q) ? 0 : e.n.toLowerCase().includes(q) ? 1 : e.tags?.toLowerCase().includes(q) ? 2 : 9);
    const hits = entries.map(e => [score(e), e]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 12);
    list.innerHTML = hits.map(([, e], i) => `<li role="option" id="r${i}"><a href="${e.to}">${e.img ? hex(e.img, e.n) : ''}<span>${esc(e.n)}</span><small>${e.kind}</small></a></li>`).join('') || '<li class="muted">No results. Try part of a name or a faction.</li>';
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    selected = -1;
  });
  input.addEventListener('keydown', e => {
    const links = list.querySelectorAll('a');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!links.length) return;
      e.preventDefault();
      selected = (selected + (e.key === 'ArrowDown' ? 1 : selected < 0 ? 0 : -1) + links.length) % links.length;
      mark();
    } else if (e.key === 'Enter') {
      const link = links[Math.max(selected, 0)];
      if (link && !list.hidden) { location.hash = link.getAttribute('href'); input.value = ''; close(); input.blur(); }
    } else if (e.key === 'Escape') close();
  });
  list.addEventListener('click', () => { input.value = ''; close(); });
  document.addEventListener('click', e => { if (!e.target.closest('.search')) close(); });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
  });
}

$('#theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('theme', next); } catch { /* private mode */ }
});
$('#menu').addEventListener('click', () => $('#menu').setAttribute('aria-expanded', $('#nav').classList.toggle('open')));
$('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); });

(async () => {
  try {
    DB = await get('data/index.json');
    GEAR = await get('data/gear.json');
    try { MISSING = new Set(await get('data/missing-icons.json')); } catch { /* none recorded */ }
  } catch {
    main.innerHTML = '<h1>The wiki data did not load</h1><p>Check your connection and reload. If you opened the file directly, serve the folder over HTTP instead.</p>';
    return;
  }
  BY_ID = new Map(DB.units.map(u => [u.id, u]));
  $('#build').textContent = `Data built ${DB.built} from game data version ${DB.version.split(':')[0]}.`;
  nav();
  search();
  addEventListener('hashchange', route);
  route();
})();
