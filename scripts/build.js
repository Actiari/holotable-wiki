// Builds data/*.json for the wiki from a folder of swgoh-utils/gamedata files.
// Usage: node scripts/build.js <gamedata folder>
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { execFileSync } = require('child_process');
const SRC = process.argv[2];
if (!SRC) { console.error('Usage: node scripts/build.js <gamedata folder>'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'data');

function raw(name) {
  let file = path.join(SRC, name);
  if (!fs.existsSync(file) && fs.existsSync(file + '.br')) file += '.br';
  let buf = fs.readFileSync(file);
  if (file.endsWith('.br')) buf = zlib.brotliDecompressSync(buf);
  return JSON.parse(buf.toString('utf8'));
}
const load = n => { const j = raw(n); return j.data !== undefined ? j.data : j; };
const write = (name, value) => {
  const file = path.join(OUT, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
};

const loc = load('Loc_ENG_US.txt.json');
// Game strings carry markup such as [c][ffff33]...[-][/c] and literal \n.
const clean = s => String(s).replace(/\\n/g, '\n').replace(/\[\/?[a-zA-Z]\]|\[-\]|\[[0-9a-fA-F]{6,8}\]/g, '').trim();
const t = key => (key && loc[key] !== undefined ? clean(loc[key]) : '');
const nice = id => String(id).replace(/[_-]+/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

const icons = new Set();
const icon = key => {
  if (!key) return '';
  const name = String(key).replace(/^(tex|ex)\./, '').replace(/\.png$/, '').toLowerCase();
  icons.add(name);
  return name;
};

fs.rmSync(OUT, { recursive: true, force: true });

/* ---------- units ---------- */
const allUnits = load('units.json');
const playable = allUnits.filter(u => u.rarity === 7 && u.obtainable === true && String(u.obtainableTime) === '0');
const unitMap = new Map(playable.map(u => [u.baseId, u]));
const uname = id => (unitMap.has(id) ? t(unitMap.get(id).nameKey) : nice(id));
const cats = new Map(load('category.json').map(c => [c.id, c]));
const skills = new Map(load('skill.json').map(s => [s.id, s]));
const abilities = new Map(load('ability.json').map(a => [a.id, a]));
const OMICRON = { 1: 'All modes', 2: 'PvE', 3: 'PvP', 4: 'Raids', 5: 'TB combat missions', 6: 'TB special missions', 7: 'Territory Battles', 8: 'Territory War', 9: 'Grand Arena', 10: 'War', 11: 'Conquest', 12: 'Galactic Challenges', 13: 'PvE events', 14: 'Grand Arena 3v3', 15: 'Grand Arena 5v5', 16: 'Galactic Challenges 3', 17: 'Galactic Challenges 5' };

function abilityInfo(abilityId, skill) {
  const a = abilities.get(abilityId);
  if (!a) return null;
  const tiers = a.tier || [];
  const top = tiers[tiers.length - 1] || {};
  const prefix = (skill ? skill.id : abilityId).split(/skill|ability|_/)[0];
  const kinds = { basic: 'Basic', special: 'Special', leader: 'Leader', unique: 'Unique', contract: 'Contract', hardware: 'Hardware', command: 'Command', ultimate: 'Ultimate', limit: 'Ultimate' };
  const st = skill ? skill.tier || [] : [];
  return {
    name: t(a.nameKey) || nice(abilityId),
    kind: kinds[prefix] || 'Ability',
    text: t(top.descKey) || t(a.descKey),
    cooldown: (top.cooldownMaxOverride > 0 ? top.cooldownMaxOverride : a.cooldown) || 0,
    zeta: st.some(x => x.isZetaTier),
    omicron: st.some(x => x.isOmicronTier) ? OMICRON[skill.omicronMode] || 'Yes' : '',
    levels: skill ? st.length + 1 : 0,
    // skill.json's iconKey is a placeholder for almost every skill; the real art is on the ability.
    icon: icon(a.icon),
  };
}

/* farming: campaign rewards */
const campaigns = load('campaign.json');
const NODE_GROUP = { C01L: 'Light Side', C01D: 'Dark Side', C01H: 'Cantina', C01SP: 'Fleet', C01MB: 'Mod Battles', C00: 'Training' };
const equipment = load('equipment.json');
const materials = load('material.json');
const gearName = new Map(equipment.map(e => [e.id, t(e.nameKey)]));
const matName = new Map(materials.map(m => [m.id, t(m.nameKey)]));
const sources = new Map(); // reward id -> Set of node labels
const nodeRows = [];
for (const c of campaigns) {
  if (!NODE_GROUP[c.id]) continue;
  for (const map of c.campaignMap || []) for (const diff of map.campaignNodeDifficultyGroup || []) for (const node of diff.campaignNode || []) {
    for (const mi of node.campaignNodeMission || []) {
      const mode = NODE_GROUP[c.id] + (diff.campaignNodeDifficulty === 5 ? ' (Hard)' : '');
      const short = t(mi.shortNameKey) || t(mi.nameKey);
      const label = `${mode} ${short}`.trim();
      const energy = (mi.entryCostRequirement || []).map(e => e.minQuantity).join(' + ');
      const drops = [];
      for (const r of [...(mi.rewardPreview || []), ...(mi.firstCompleteRewardPreview || [])]) {
        const shard = /^unitshard_(.+)$/.exec(r.id);
        const name = shard ? (unitMap.has(shard[1]) ? uname(shard[1]) + ' shards' : '') : gearName.get(r.id) || matName.get(r.id) || '';
        if (!name) continue;
        const key = shard ? shard[1] : r.id;
        if (!sources.has(key)) sources.set(key, new Set());
        sources.get(key).add(energy ? `${label} (${energy} energy)` : label);
        if (!drops.includes(name)) drops.push(name);
      }
      if (drops.length) nodeRows.push([mode, short, energy, drops.join(', ')]);
    }
  }
}
const farm = id => [...(sources.get(id) || [])];

/* unlock requirements from the Journey Guide */
const requirements = new Map(load('requirement.json').map(r => [r.id, r]));
const challenges = new Map(load('challenge.json').map(c => [c.id, c]));
const unlock = {}, neededFor = {}, legends = [];
for (const g of load('unitGuideDefinition.json')) {
  if (g.galacticLegend) legends.push(g.unitBaseId);
  const req = requirements.get(g.additionalActivationRequirementId);
  if (!req) continue;
  const list = [];
  for (const item of req.requirementItem) {
    for (const task of (challenges.get(item.id) || {}).task || []) {
      const unit = /base_id=([A-Z0-9_]+)/.exec((task.actionLinkDef || {}).link || '');
      const need = /PREREQ_(RELIC|STAR|GEAR)_(\d+)/.exec(task.descKey);
      if (unit && need && unitMap.has(unit[1])) list.push({ id: unit[1], type: need[1].toLowerCase(), value: +need[2] });
    }
  }
  if (!list.length) continue;
  unlock[g.unitBaseId] = list;
  for (const r of list) (neededFor[r.id] = neededFor[r.id] || []).push({ id: g.unitBaseId, type: r.type, value: r.value });
}

const sets = load('statModSet.json');
const STAT_RENAME = { MAX_HEALTH: 'Health', MAX_SHIELD: 'Protection', ATTACK_DAMAGE: 'Physical Damage', ABILITY_POWER: 'Special Damage', ATTACK_CRITICAL_RATING: 'Physical Critical Rating', ABILITY_CRITICAL_RATING: 'Special Critical Rating', SUPPRESSION: 'Resistance', RESISTANCE: 'Tenacity', ACCURACY: 'Potency', EVASION_NEGATE: 'Accuracy', CRITICAL_NEGATE_CHANCE: 'Critical Avoidance' };
const STAT = {};
for (const [key, value] of Object.entries(load('enums.json').UnitStat)) {
  const base = key.replace(/^UNIT_STAT_/, '').replace(/_PERCENT_ADDITIVE$/, '');
  STAT[value] = (STAT_RENAME[base] || nice(base)) + (/_PERCENT_ADDITIVE$/.test(key) ? ' %' : '');
}
Object.assign(STAT, { 48: 'Offense %', 49: 'Defense %', 53: 'Critical Chance', 54: 'Critical Avoidance', 55: 'Health %', 56: 'Protection %', 52: 'Accuracy' });
const setName = new Map(sets.map(s => [String(s.id), t(s.name).replace(/ %$| bonus$/i, '') || STAT[s.completeBonus.stat.unitStatId]]));
const modRecs = new Map(load('modRecommendation.json').map(m => [m.id, m]));
const slotName = { 2: 'Square', 3: 'Arrow', 4: 'Diamond', 5: 'Triangle', 6: 'Circle', 7: 'Cross' };

const usedIn = new Map(); // gear id -> Set of unit ids
const index = [];
for (const u of playable) {
  const id = u.baseId;
  const tags = [], roles = [];
  for (const c of u.categoryId) {
    const cat = cats.get(c);
    if (!cat || !cat.visible || c.startsWith('raid_') || c.startsWith('alignment_')) continue;
    const label = t(cat.descKey);
    if (!label) continue;
    (c.startsWith('role_') ? roles : tags).push(label);
  }
  const seen = new Set(), ab = [];
  const addSkill = ref => {
    const skill = skills.get(ref.skillId);
    if (!skill || seen.has(skill.abilityReference)) return;
    seen.add(skill.abilityReference);
    const info = abilityInfo(skill.abilityReference, skill);
    if (info && !/^placeholder$/i.test(info.name)) ab.push(info);
  };
  (u.skillReference || []).forEach(addSkill);
  (u.crew || []).forEach(c => (c.skillReference || []).forEach(addSkill));
  for (const ref of [...(u.limitBreakRef || []), ...(u.uniqueAbilityRef || [])]) {
    if (!ref.abilityId || seen.has(ref.abilityId)) continue;
    seen.add(ref.abilityId);
    const info = abilityInfo(ref.abilityId, null);
    if (info && info.text && !/^placeholder$/i.test(info.name)) { if (/^ultimate/.test(ref.abilityId)) info.kind = 'Ultimate'; ab.push(info); }
  }
  const gear = u.combatType === 1 ? (u.unitTier || []).map(tier => (tier.equipmentSet || []).filter(g => gearName.has(g) && g !== '9999')) : [];
  gear.forEach(list => list.forEach(g => { if (!usedIn.has(g)) usedIn.set(g, new Set()); usedIn.get(g).add(id); }));
  // Characters: the Gear 13 row includes the speed gained from gear. Ships have no gear tiers.
  const top = u.combatType === 1 && (u.unitTier || []).find(x => x.tier === 13);
  const speed = (((top || u).baseStat || {}).stat || []).find(s => s.unitStatId === 5);
  const rec = (u.modRecommendation || []).map(m => modRecs.get(m.recommendationSetId)).filter(Boolean)[0];
  const align = { 1: 'Neutral', 2: 'Light Side', 3: 'Dark Side' }[u.forceAlignment] || 'Neutral';
  const img = icon(u.thumbnailName);
  const isLegend = legends.includes(id);
  index.push({ id, n: t(u.nameKey), ship: u.combatType === 2 ? 1 : 0, a: align, roles, tags, img, gl: isLegend ? 1 : 0 });
  write(`units/${id}.json`, {
    id, name: t(u.nameKey), ship: u.combatType === 2, align, roles, tags, img,
    description: t(u.descKey),
    // Galactic Legends use a different stat scale in the data (about 3x), so no speed is shown for them.
    speed: speed && !isLegend ? Math.round(Number(speed.statValueDecimal) / 10000) : 0,
    abilities: ab,
    crew: (u.crew || []).map(c => c.unitId),
    gear: gear.map((items, i) => ({ tier: i + 1, items })).filter(g => g.items.length),
    farm: farm(id),
    unlock: unlock[id] || [],
    neededFor: neededFor[id] || [],
    mods: rec ? {
      sets: (rec.setRecommendation || []).map(s => ({ name: setName.get(String(s.modSetId)) || 'Set ' + s.modSetId, count: s.quantity })),
      primaries: (rec.primaryStatRecommendation || []).map(p => ({ slot: slotName[p.slot] || 'Slot ' + p.slot, stat: (p.stat || []).map(s => STAT[s] || 'Stat ' + s).join(' or ') })),
    } : null,
  });
}
index.sort((a, b) => a.n.localeCompare(b.n));

/* ---------- tables ---------- */
const tables = [];
// A cell is a string, or {t: text, img, to: "#/route"}.
function table(id, group, title, blurb, columns, rows) {
  tables.push({ id, group, title, blurb, count: rows.length });
  write(`tables/${id}.json`, { id, title, blurb, columns, rows });
}
const unitCell = id => ({ t: uname(id), img: unitMap.has(id) ? icon(unitMap.get(id).thumbnailName) : '', to: unitMap.has(id) ? '#/unit/' + id : '' });
const num = v => Number(v).toLocaleString('en-US');

// Gear
const recipes = new Map(load('recipe.json').map(r => [r.id, r]));
const gearStats = e => ((e.equipmentStat || {}).stat || []).map(s => {
  const v = Number(s.statValueDecimal) / 10000;
  const pct = (s.unitStatId >= 16 && s.unitStatId <= 18) || /%$/.test(STAT[s.unitStatId] || '');
  return `${(STAT[s.unitStatId] || 'Stat ' + s.unitStatId).replace(/ %$/, '')} +${pct ? +(v * 100).toFixed(2) + '%' : num(Math.round(v))}`;
}).join(', ');
const ingredients = rid => ((recipes.get(rid) || {}).ingredients || [])
  .map(i => { const n = gearName.get(i.id) || matName.get(i.id); return n ? `${i.minQuantity}× ${n}` : i.id === 'GRIND' ? `${num(i.minQuantity)} Credits` : ''; })
  .filter(Boolean).join(', ');
table('gear', 'Items', 'Gear', 'Every gear piece and salvage item, with stats, recipe and where it drops.',
  ['Gear', 'Level', 'Stats', 'Recipe', 'Drops from', 'Worn by'],
  equipment.filter(e => t(e.nameKey)).map(e => [
    { t: t(e.nameKey), img: icon(e.iconKey) }, String(e.requiredLevel || ''), gearStats(e), ingredients(e.recipeId),
    farm(e.id).join(', '), usedIn.has(e.id) ? `${usedIn.get(e.id).size} characters` : '']));
write('gear.json', Object.fromEntries(equipment.filter(e => t(e.nameKey)).map(e => [e.id, { n: t(e.nameKey), img: icon(e.iconKey) }])));

table('materials', 'Items', 'Materials', 'Upgrade materials, currencies of progression and salvage.',
  ['Material', 'Description', 'Drops from'],
  materials.filter(m => t(m.nameKey)).map(m => [{ t: t(m.nameKey), img: icon(m.iconKey) }, t(m.descKey), farm(m.id).join(', ')]));

table('nodes', 'Farming', 'Farming nodes', 'Every campaign battle with its energy cost and listed drops.',
  ['Mode', 'Node', 'Energy', 'Listed drops'], nodeRows);

table('requirements', 'Farming', 'Unlock requirements', 'What the Journey Guide asks for before each unlock event.',
  ['Unlocks', 'Requires', 'Level'],
  Object.entries(unlock).flatMap(([id, list]) => list.map(r => [unitCell(id), unitCell(r.id), r.type === 'relic' ? 'Relic ' + r.value : r.type === 'gear' ? 'Gear ' + r.value : r.value + ' stars'])));

// Mods
table('mod-sets', 'Mods', 'Mod sets', 'Set sizes and bonuses as listed in the game data. The data also has a max-level bonus, which equals the normal bonus for every set.',
  ['Set', 'Pieces', 'Bonus'],
  sets.map(s => {
    const f = b => `+${+(Number(b.stat.statValueDecimal) / 100).toFixed(2)}%`;
    return [{ t: setName.get(String(s.id)), img: icon(s.icon) }, String(s.setCount), f(s.completeBonus)];
  }));

// Datacrons
const dcSets = load('datacronSet.json');
table('datacron-sets', 'Datacrons', 'Datacron sets', 'Every datacron set in the data, newest first.',
  ['Set', 'Tiers', 'Expires'],
  [...dcSets].sort((a, b) => b.id - a.id).map(s => [{ t: `Set ${s.id}: ${t(s.displayName)}`, img: icon(s.icon) }, String(s.tier.length - 1), s.expirationTimeMs > 0 ? new Date(+s.expirationTimeMs).toISOString().slice(0, 10) : '']));
const affixSets = new Map(load('datacronAffixTemplateSet.json').map(a => [a.id, a]));
const cronRows = [], cronSeen = new Set();
for (const tpl of load('datacronTemplate.json')) {
  const set = dcSets.find(s => s.id === tpl.setId);
  if (!set) continue;
  (tpl.tier || []).forEach((tier, i) => {
    for (const sid of tier.affixTemplateSetId || []) for (const a of (affixSets.get(sid) || {}).affix || []) {
      if (!a.abilityId) continue;
      const ab = abilities.get(a.abilityId);
      if (!ab) continue;
      const target = (a.targetRule || '').replace(/^target_datacron_/, '');
      const who = unitMap.has(target.toUpperCase()) ? uname(target.toUpperCase()) : (cats.has(target) && t(cats.get(target).descKey)) || nice(target);
      const text = (t(ab.descKey) || t(((ab.tier || []).slice(-1)[0] || {}).descKey)).replace(/\{0\}/g, who);
      const key = `${set.id}|${i}|${a.abilityId}|${target}`;
      if (cronSeen.has(key) || !text) continue;
      cronSeen.add(key);
      cronRows.push([`Set ${set.id}: ${t(set.displayName)}`, String(i + 1), who, text]);
    }
  });
}
table('datacron-bonuses', 'Datacrons', 'Datacron ability bonuses', 'The alignment, faction and character bonuses each set can roll.', ['Set', 'Tier', 'Applies to', 'Bonus'], cronRows.reverse());

// Raids, territory modes
const raids = load('guildRaid.json');
table('raids', 'Guild', 'List of raids', 'Every guild raid defined in the data.', ['Raid', 'Tagline', 'Description'],
  raids.map(r => [{ t: t(r.nameKey), img: icon(r.portraitIcon) }, t(r.summaryKey), t(r.descKey)]));

const tbs = load('territoryBattleDefinition.json');
table('territory-battles', 'Guild', 'Territory Battles', 'Each Territory Battle and its territories.', ['Territory Battle', 'Territory', 'Combat type'],
  tbs.flatMap(tb => (tb.conflictZoneDefinition || []).map(z => [t(tb.nameKey), t(z.zoneDefinition.nameKey) || nice(z.zoneDefinition.zoneId), z.combatType === 2 ? 'Fleet' : 'Squad'])));

const ops = load('swgoh_rote_operations.json'), missions = load('rote_mission_map.json');
const planetByConflict = new Map(Object.values(missions).map(m => [m.conflict_id, nice(m.planet_name)]));
table('rote-operations', 'Guild', 'Rise of the Empire operations', 'The units every Operations squad asks for, by phase and planet.',
  ['Phase', 'Planet', 'Squad', 'Unit', 'Minimum'],
  Object.values(ops).flatMap(o => (o.squads || []).flatMap(s => s.units.map(u => [
    o.phase, planetByConflict.get(o.linkedConflictId) || o.conflict, nice(s.id).replace(/^Tb3 /, ''), unitCell(u.baseId),
    u.combatType === 2 ? u.rarity + ' stars' : 'Relic ' + Math.max(0, u.unitRelicTier - 2)]))));
table('rote-missions', 'Guild', 'Rise of the Empire missions', 'Combat, special and operations zones on each planet, with entry minimums.',
  ['Planet', 'Type', 'Minimum stars', 'Minimum relic', 'Allowed or required'],
  Object.values(missions).map(m => {
    const r = m.requirements || {};
    const names = [...(r.forced || []), ...(r.leader || []), ...(r.allowed || [])].map(x => typeof x === 'string' ? (unitMap.has(x) ? uname(x) : (cats.has(x) && t(cats.get(x).descKey)) || nice(x)) : '').filter(Boolean);
    return [nice(m.planet_name), nice(m.kind), String(r.min_stars || ''), r.min_relic ? String(r.min_relic) : '', names.join(', ')];
  }));

const tw = load('territoryWarDefinition.json');
table('territory-war', 'Guild', 'Territory War zones', 'Zones for each Territory War map size.', ['War', 'Zone', 'Combat type'],
  tw.flatMap(w => (w.warConflictZoneDefinition || []).map(z => [nice(w.id), t(z.zoneDefinition.nameKey) || nice(z.zoneDefinition.zoneId), z.combatType === 2 ? 'Fleet' : 'Squad'])));

// Arena and Conquest
table('grand-arena', 'Arena', 'Grand Arena leagues and divisions', 'League ranks and divisions.', ['Kind', 'Name', 'Minimum galactic power'],
  [...load('seasonLeagueDefinition.json').filter(l => l.rank).map(l => ['League', { t: t(l.nameKey), img: icon(l.icon) }, '']),
   ...load('seasonDivisionDefinition.json').map(d => ['Division', t(d.nameKey) || String(d.id), d.minPower ? num(d.minPower) : ''])]);
table('conquest-disks', 'Conquest', 'Conquest data disks', 'Every data disk and what it does.', ['Disk', 'Cost', 'Effect'],
  load('artifactDefinition.json').map(a => [{ t: t(a.nameKey), img: icon(a.texture) }, String(a.powerLevel), t(a.descriptionKey)]));
table('consumables', 'Conquest', 'Conquest consumables', 'Stims, med packs and boosts.', ['Consumable', 'Effect'],
  load('consumableDefinition.json').map(c => [{ t: t(c.nameKey), img: icon(c.iconKey) }, t(c.descriptionKey)]));

// Eras
const eras = load('eraDefinition.json');
const day = ms => new Date(+ms).toISOString().slice(0, 10);
table('eras', 'Eras', 'List of eras', 'Era dates and the units tied to each.', ['Era', 'Starts', 'Ends', 'Era units', 'Loaned units'],
  [...eras].sort((a, b) => b.startTimeMs - a.startTimeMs).map(e => [t(e.nameKey), day(e.startTimeMs), day(e.endTimeMs),
    (e.eraUnitId || []).map(uname).join(', '), (e.loanedUnit || []).map(l => uname(l.id)).join(', ')]));

// Events and cosmetics
const events = campaigns.find(c => c.id === 'EVENTS');
table('events', 'Events', 'Events', 'Every event battle listed in the data.', ['Group', 'Event', 'Description'],
  events.campaignMap.flatMap(m => m.campaignNodeDifficultyGroup.flatMap(d => d.campaignNode).map(n =>
    [t(m.nameKey) || nice(m.id), t(n.nameKey) || nice(n.id), t(n.descKey)])).filter(r => !/^Placeholder/i.test(r[1])));
table('titles', 'Cosmetics', 'Player titles', 'Profile titles and how to earn them.', ['Title', 'How to earn it'],
  load('playerTitle.json').filter(p => !p.hidden && t(p.nameKey)).map(p => [t(p.nameKey), t(p.descKey)]));
table('portraits', 'Cosmetics', 'Player portraits', 'Profile portraits.', ['Portrait', 'How to earn it'],
  load('playerPortrait.json').filter(p => !p.hidden && t(p.nameKey)).map(p => [{ t: t(p.nameKey), img: icon(p.icon) }, t(p.descKey)]));
table('lightspeed', 'Items', 'Lightspeed tokens', 'Tokens that upgrade a unit directly.', ['Token', 'Description'],
  load('lightspeedToken.json').filter(x => t(x.nameKey)).map(x => [t(x.nameKey), t(x.descriptionKey)]));

/* ---------- every file in gamedata ---------- */
// Files are wrapped as {version, data}. data is usually a list of records, but can also be
// a map (name -> value or record) or a single text value, so each file is described by its shape.
const versions = load('allVersions.json');
const kindOf = v => (Array.isArray(v) ? 'list' : v === null ? 'empty' : typeof v === 'object' ? 'map' : typeof v);
const size = v => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : null);
const pretty = v => { const s = JSON.stringify(v, null, 1) || ''; return s.length > 2500 ? s.slice(0, 2500) + '\n… (cut)' : s; };
const datasets = [];
for (const file of fs.readdirSync(SRC).sort()) {
  if (!/\.json(\.br)?$/.test(file) || file === 'loc.json') continue;
  if (/^Loc_/.test(file) && !/^Loc_ENG_US\./.test(file)) continue; // other languages repeat the same keys
  if (file.endsWith('.br') && fs.existsSync(path.join(SRC, file.slice(0, -3)))) continue;
  const base = file.replace(/\.br$/, '');
  let d;
  try { d = load(base); } catch (e) { continue; }
  const kind = kindOf(d);
  const entry = { file: base, kind, count: size(d) ?? 1, version: String(versions[file] || versions[base] || '').split(':')[0], fields: [], sample: '', named: [], sections: [] };
  if (kind === 'list') {
    const first = d.find(r => r && typeof r === 'object') || d[0];
    entry.fields = first && typeof first === 'object' && !Array.isArray(first) ? Object.keys(first).slice(0, 60) : [];
    entry.sample = pretty(first);
    for (const r of d) {
      const name = r && t(r.nameKey);
      if (name && !entry.named.includes(name)) entry.named.push(name);
      if (entry.named.length >= 400) break;
    }
  } else if (kind === 'map') {
    const keys = Object.keys(d);
    entry.sample = pretty(Object.fromEntries(keys.slice(0, 6).map(k => [k, d[k]])));
    if (keys.length <= 150) entry.sections = keys.map(k => ({ key: k, type: kindOf(d[k]), size: size(d[k]) }));
  } else {
    entry.sample = pretty(d);
  }
  datasets.push(entry);
}
write('datasets.json', datasets);

const version = load('allVersions.json')['units.json.br'] || '';
// The commit of the data repository that this build used. The update workflow compares it with the
// latest commit to decide whether to rebuild. It comes from GAMEDATA_COMMIT or, for a git checkout, from git.
const commit = process.env.GAMEDATA_COMMIT || (() => {
  if (!fs.existsSync(path.join(SRC, '.git'))) return '';
  try { return execFileSync('git', ['-C', SRC, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
})();
write('index.json', {
  built: new Date().toISOString().slice(0, 10), version, source: { repo: 'swgoh-utils/gamedata', commit },
  units: index, tables, legends, files: datasets.map(d => d.file),
});
write('icons.json', [...icons].sort());
// Icons that the data refers to but that have no image in img/. The site shows a plain placeholder for them.
const IMG = path.join(__dirname, '..', 'img');
write('missing-icons.json', [...icons].filter(n => !fs.existsSync(path.join(IMG, `${n}.webp`))).sort());
console.log(`units ${index.length} (ships ${index.filter(u => u.ship).length}), tables ${tables.length}, icons ${icons.size}, datasets ${datasets.length}`);
for (const x of tables) console.log(' ', x.id, x.count);
