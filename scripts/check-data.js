// Checks a freshly built data/ folder and describes what changed.
// It exits with an error when the build looks broken, so an automated update never publishes bad data.
// Usage: node scripts/check-data.js [previous index.json] [summary file]
'use strict';
const fs = require('fs'), path = require('path');

const root = path.join(__dirname, '..');
const data = path.join(root, 'data');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const [previousPath, summaryPath] = process.argv.slice(2);
const nf = n => Number(n).toLocaleString('en-US');
const plural = (n, word) => `${nf(n)} ${word}${n === 1 ? '' : 's'}`;

const errors = [], warnings = [];
let index;
try { index = read(path.join(data, 'index.json')); } catch {
  console.error('::error::data/index.json is missing or not valid JSON');
  process.exit(1);
}
const previous = previousPath && fs.existsSync(previousPath) ? read(previousPath) : null;

// The content must not shrink suddenly. A change this big means the game data or the build went wrong.
const atLeast = (name, now, before, minimum) => {
  const limit = Math.max(minimum, before ? Math.floor(before * 0.9) : 0);
  if (now < limit) errors.push(`${name}: found ${nf(now)}, expected at least ${nf(limit)}${before ? ` (it was ${nf(before)})` : ''}`);
};
atLeast('units', index.units.length, previous && previous.units.length, 300);
atLeast('data files', index.files.length, previous && previous.files.length, 80);
atLeast('tables', index.tables.length, previous && previous.tables.length, 10);

// Every file that the index points to must exist and parse.
for (const name of ['datasets.json', 'gear.json', 'icons.json', 'missing-icons.json']) {
  try { read(path.join(data, name)); } catch { errors.push(`data/${name} is missing or not valid JSON`); }
}
for (const u of index.units) {
  if (!String(u.n || '').trim()) errors.push(`unit ${u.id} has no name`);
  const file = path.join(data, 'units', `${u.id}.json`);
  try { read(file); } catch { errors.push(`data/units/${u.id}.json is missing or not valid JSON`); }
}
for (const t of index.tables) {
  try {
    const table = read(path.join(data, 'tables', `${t.id}.json`));
    if (!Array.isArray(table.rows)) errors.push(`table ${t.id} has no list of rows`);
    const before = previous && (previous.tables.find(x => x.id === t.id) || {}).count;
    if (before >= 20 && table.rows.length < before / 2) warnings.push(`table ${t.id} went from ${nf(before)} to ${nf(table.rows.length)} rows`);
  } catch { errors.push(`data/tables/${t.id}.json is missing or not valid JSON`); }
}

// Files without a description show an empty cell on the Game data page.
let docs = {};
try { docs = read(path.join(root, 'content', 'data-files.json')); } catch { /* optional */ }
const undocumented = index.files.filter(f => !docs[f]);
if (undocumented.length) warnings.push(`${plural(undocumented.length, 'data file')} without a description in content/data-files.json: ${undocumented.join(', ')}`);

// Describe the change.
const missing = new Set(read(path.join(data, 'missing-icons.json')));
const iconCount = read(path.join(data, 'icons.json')).length;
const before = new Map(previous ? previous.units.map(u => [u.id, u]) : []);
const after = new Map(index.units.map(u => [u.id, u]));
const kind = u => (u.ship ? 'ship' : 'character');
const added = previous ? index.units.filter(u => !before.has(u.id)) : [];
const removed = previous ? previous.units.filter(u => !after.has(u.id)) : [];
// A broken build could add or drop hundreds of units, so keep the lists short.
const names = (units, text = u => u.n) => {
  const shown = units.slice(0, 12).map(text).join(', ');
  return units.length > 12 ? `${shown} and ${nf(units.length - 12)} more` : shown;
};
const list = units => names(units, u => `${u.n} (${kind(u)})`);
const noPortrait = added.filter(u => missing.has(u.img));
const paragraphs = [
  [
    `Built from swgoh-utils/gamedata${index.source && index.source.commit ? `@${index.source.commit.slice(0, 7)}` : ''}, game data version ${index.version}.`,
    previous && previous.version !== index.version ? `The previous version was ${previous.version}.` : '',
  ],
  [
    `Units: ${nf(index.units.length)}${previous ? ` (${added.length} added, ${removed.length} removed)` : ''}.`,
    added.length ? `Added: ${list(added)}.` : '',
    removed.length ? `Removed: ${list(removed)}.` : '',
    noPortrait.length ? `New units without a portrait: ${names(noPortrait)}. Run scripts/fetch_icons.py to add them.` : '',
  ],
  [`Data files: ${nf(index.files.length)}. Tables: ${nf(index.tables.length)}.`, `Icons: ${nf(missing.size)} of ${nf(iconCount)} have no image in img/.`],
].map(sentences => sentences.filter(Boolean).join(' '));
if (warnings.length) paragraphs.push(warnings.map(w => `Warning: ${w}.`).join('\n'));
const summary = paragraphs.join('\n\n');
console.log(summary);
if (summaryPath) fs.writeFileSync(summaryPath, `${summary}\n`);

const annotate = process.env.GITHUB_ACTIONS === 'true';
for (const w of warnings) console.log(annotate ? `::warning::${w}` : `Warning: ${w}`);
if (errors.length) {
  for (const e of errors.slice(0, 20)) console.error(annotate ? `::error::${e}` : `Error: ${e}`);
  if (errors.length > 20) console.error(`...and ${errors.length - 20} more.`);
  process.exit(1);
}
console.log('Data checks passed.');
