#!/usr/bin/env node
'use strict';
// Merge the source reads into _store/listings.json and write the files the site loads.
//   in:  _store/listings.json, _store/sources/faa-registry.json, _store/sources/directories.json
//   out: _store/listings.json (updated), data/map.json (compact, for the map and directory), data/meta.json
// Guard: refuses to write when the merged list is under 90% of the last good list, or the FAA read is under 90%
// of the last good FAA read. A short or empty read never replaces good data.
const fs = require('fs');
const path = require('path');
const N = require('./lib/norm');
const R = require('./lib/records');
const M = require('./lib/models');

const ROOT = path.join(__dirname, '..');
const P = f => path.join(ROOT, 'data', f);
const S = f => path.join(ROOT, '_store', f);
const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);

const SOURCE_NAMES = {
  'faa-registry': 'FAA aircraft registry',
  legacy: 'May 2026 list',
  dronedeerrecovery: 'dronedeerrecovery.com', mddrnetwork: 'mddrnetwork.com', 'p1drones-indiana': 'p1drones.com',
  agrispraydrones: 'agrispraydrones.com', flyservice: 'flyservice.ai', skyytask: 'skyytask.com', partner: 'Verified partner'
};

function toRecord(row, srcId, day) {
  const r = R.emptyRecord();
  Object.assign(r, {
    name: row.name, city: row.city || '', st: row.st, kind: row.kind || (N.looksLikePerson(row.name) ? 'person' : 'business'),
    svc: Object.keys(N.SERVICES).filter(k => (row.svc || ['ag']).includes(k)),
    phone: N.formatPhone(row.phone), email: N.cleanEmail(row.email), web: N.cleanWebsite(row.web),
    makers: row.makers || [], models: row.models || [], fleet: row.fleet || null,
    ...(row.modelCounts ? { modelCounts: row.modelCounts } : {}),
    lat: row.lat ?? null, lon: row.lon ?? null, src: { [srcId]: { first: day, last: day } }
  });
  const fix = R.fixLocation(r);
  return Object.assign(r, { lat: fix.lat, lon: fix.lon, st: fix.st, loc: fix.loc });
}

function indexOf(list) {
  const byKey = new Map(), byName = new Map(), byPhone = new Map();
  list.forEach((r, i) => {
    byKey.set(R.dedupeKey(r), i);
    const nk = N.nameKey(r.name) + '|' + r.st;
    if (!byName.has(nk)) byName.set(nk, []);
    byName.get(nk).push(i);
    const p = N.phoneDigits(r.phone);
    if (p) byPhone.set(p + '|' + N.nameKey(r.name), i);
  });
  return { byKey, byName, byPhone };
}
function findMatch(ix, list, r) {
  const k = ix.byKey.get(R.dedupeKey(r));
  if (k !== undefined) return k;
  const p = N.phoneDigits(r.phone);
  const pk = p + '|' + N.nameKey(r.name); // same phone and same name only: a shared phone alone is not a match
  if (p && ix.byPhone.has(pk)) return ix.byPhone.get(pk);
  const same = ix.byName.get(N.nameKey(r.name) + '|' + r.st) || [];
  const loose = same.find(i => !list[i].city || !r.city);
  return loose;
}

function mergeSource(list, rows, srcId, dayOf) {
  let matched = 0, added = 0;
  let ix = indexOf(list);
  for (const row of rows) {
    if (!row.name || !N.nameKey(row.name) || !N.stateAbbr(row.st)) continue; // no business identity
    const rec = toRecord({ ...row, st: N.stateAbbr(row.st) }, srcId, dayOf(row));
    const i = findMatch(ix, list, rec);
    if (i !== undefined) { list[i] = R.merge(list[i], rec); matched++; }
    else { list.push(rec); added++; ix = indexOf(list); }
  }
  return { matched, added };
}

const SVC_CODE = { ag: 'a', deer: 'd', pet: 'p', inspect: 'i', survey: 's', photo: 'v' };
const STATUS_CODE = { verified: 'v', faa: 'f', listed: 'l', unverified: 'u' };

// Same rule as assets/udm.js: slug of "name city st", then -2, -3 for repeats, in row order.
function clientIds(list) {
  const seen = new Map();
  return list.map(r => {
    const base = N.slugify(`${r.name} ${r.city} ${r.st}`) || 'listing';
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

function compact(list, today) {
  const srcTable = [], srcIdx = new Map();
  const code = s => { if (!srcIdx.has(s)) { srcIdx.set(s, srcTable.length); srcTable.push(SOURCE_NAMES[s] || s); } return srcIdx.get(s); };
  // Models ship once in a table ([key, name, maker]); a row lists "index" or "index:aircraft".
  const models = modelTable(list);
  const fields = ['name', 'city', 'st', 'lat', 'lon', 'svc', 'status', 'kind', 'phone', 'email', 'web', 'makers', 'models', 'fleet', 'src', 'seen'];
  const rows = list.map((r, i) => {
    const seen = Object.values(r.src).map(s => s.last).filter(Boolean).sort().pop() || '';
    const mcol = models.perRow[i].map(m => models.index.get(m.key) + (m.n ? ':' + m.n : '')).join('|');
    return [r.name, r.city, r.st, r.lat, r.lon, r.svc.map(s => SVC_CODE[s]).join(''), STATUS_CODE[R.status(r, today)], r.kind === 'person' ? 'p' : 'b',
      r.phone, r.email, r.web, r.makers.join('|'), mcol, r.fleet || 0, Object.keys(r.src).map(code).join('|'), seen];
  });
  // Profile ids are rebuilt in the browser from name, city and state (see clientIds); only the ones that differ ship.
  const client = clientIds(list), ids = {};
  list.forEach((r, i) => { if (r.id !== client[i]) ids[i] = r.id; });
  return { updated: today, fields, sources: srcTable, models: models.table, ids, rows };
}

// Canonical models for every row, and one table of them sorted by how many operators fly each.
function modelTable(list) {
  const hints = M.makerHints(list);
  const perRow = list.map(r => M.rowModels(r, hints));
  const ops = new Map(), info = new Map();
  perRow.forEach(ms => ms.forEach(m => { ops.set(m.key, (ops.get(m.key) || 0) + 1); info.set(m.key, m); }));
  const keys = [...ops.keys()].sort((a, b) => ops.get(b) - ops.get(a) || info.get(a).name.localeCompare(info.get(b).name));
  return { perRow, table: keys.map(k => [k, info.get(k).name, info.get(k).maker]), index: new Map(keys.map((k, i) => [k, i])) };
}

function counts(list, today) {
  const c = { total: list.length, byStatus: {}, byService: {}, byState: {}, plotted: 0 };
  for (const r of list) {
    const s = R.status(r, today);
    c.byStatus[s] = (c.byStatus[s] || 0) + 1;
    for (const v of r.svc) c.byService[v] = (c.byService[v] || 0) + 1;
    c.byState[r.st] = (c.byState[r.st] || 0) + 1;
    if (r.loc === 'city') c.plotted++;
  }
  return c;
}

function main() {
  const today = process.env.USDM_TODAY || new Date().toISOString().slice(0, 10);
  const base = readJson(S('listings.json'), null);
  if (!base) throw new Error('_store/listings.json missing');
  const meta = readJson(P('meta.json'), {});
  let list = base.listings.map(r => ({ ...r }));
  const before = list.length;
  const report = { sources: {} };

  const faa = readJson(S('sources/faa-registry.json'), null);
  if (faa && faa.rows) {
    const last = (meta.lastGood && meta.lastGood.faa) || 0;
    if (faa.rows.length < Math.floor(last * 0.9)) throw new Error(`FAA read is short: ${faa.rows.length} vs last good ${last}. Not writing.`);
    if (!meta.faaFetched || faa.fetched >= meta.faaFetched) report.sources['faa-registry'] = mergeSource(list, faa.rows, 'faa-registry', () => faa.fetched);
  }
  const dirs = readJson(S('sources/directories.json'), null);
  if (dirs && dirs.rows) {
    const bySrc = {};
    for (const r of dirs.rows) (bySrc[r.source] = bySrc[r.source] || []).push(r);
    for (const [id, rows] of Object.entries(bySrc)) report.sources[id] = mergeSource(list, rows, id, r => r.seen || dirs.fetched);
  }

  list = R.assignIds(R.dedupe(list));
  if (list.length < Math.floor(Math.max(before, (meta.lastGood && meta.lastGood.listings) || 0) * 0.9)) {
    throw new Error(`merged list is short: ${list.length} vs ${before}. Not writing.`);
  }
  const live = list.filter(r => !r.removed); // a business that asked to be taken off stays in the store, off the site
  const c = counts(live, today);
  fs.writeFileSync(S('listings.json'), JSON.stringify({ generated: today, listings: list }, null, 1) + '\n');
  fs.writeFileSync(P('map.json'), JSON.stringify(compact(live, today)));
  const newMeta = {
    updated: today, counts: c,
    faaFetched: faa ? faa.fetched : meta.faaFetched || null,
    directories: dirs ? dirs.sources : meta.directories || {},
    lastGood: { listings: list.length, faa: faa ? faa.rows.length : (meta.lastGood && meta.lastGood.faa) || 0 },
    part137: 'The FAA does not publish a downloadable list of Part 137 certificate holders, so no row is marked Part 137 confirmed.'
  };
  fs.writeFileSync(P('meta.json'), JSON.stringify(newMeta, null, 1) + '\n');
  console.log(JSON.stringify({ before, after: list.length, merged: report.sources, status: c.byStatus, plotted: c.plotted }, null, 1));
}
if (require.main === module) { try { main(); } catch (e) { console.error(e.message); process.exit(1); } }
module.exports = { mergeSource, toRecord, compact, counts, findMatch, clientIds, modelTable };
