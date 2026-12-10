#!/usr/bin/env node
'use strict';
// One-time move of the May 2026 pilots.json into _store/listings.json (kept) and _store/excluded.json (with reasons).
// Usage: node tools/migrate-legacy.js <old pilots.json>
// Nothing is dropped silently: every input row ends up in listings.json, merged into a duplicate, or in excluded.json.
const fs = require('fs');
const path = require('path');
const N = require('./lib/norm');
const R = require('./lib/records');
const G = require('./lib/geo');

const LEGACY_DATE = '2026-05-01';
const ROOT = path.join(__dirname, '..');

function splitMulti(row) {
  const parts = k => String(row[k] || '').split(';').map(s => s.trim());
  const sts = parts('st');
  if (sts.length < 2) return [row];
  const names = parts('c'), cities = parts('ct');
  return sts.map((st, i) => ({ ...row, st, c: names[i] || names[0], ct: cities[i] || cities[0] || '' }));
}

function convert(row) {
  const makersRaw = String(row.mf || '').split(';').map(s => s.trim()).filter(Boolean);
  const classes = makersRaw.map(N.makerClass);
  const fromRegistry = !!(row.m || row.mf);
  const st = N.stateAbbr(row.st);
  const rawName = String(row.c || '').trim();
  const r = R.emptyRecord();
  r.st = st;
  r.verified = row.v === true;
  r.src = { legacy: { first: LEGACY_DATE, last: LEGACY_DATE } };
  if (!st) return { exclude: 'no valid state', r: { ...r, name: rawName } };
  if (!rawName) return { exclude: 'no business name', r };

  const person = fromRegistry && N.looksLikePerson(rawName);
  r.kind = person || (!fromRegistry && N.looksLikePerson(rawName) && !row.w) ? 'person' : 'business';
  r.name = N.displayName(rawName); // as stored, never reordered or re-cased
  let city = String(row.ct || '').trim();
  const lat = Number(row.la), lon = Number(row.lo);
  if (R.isPlaceholderPoint(lat, lon) && st !== 'GA') city = ''; // placeholder city and point from an old geocoder
  // Directory rows: the old import filled the city from the phone's area code ("Nashville" for every 615 number,
  // "Omaha, IA" for a 402 number). A city that is not a place in the stated state is not trusted.
  if (!fromRegistry && city && (!G.place(city, st) || (/^nashville$/i.test(city) && st !== 'TN'))) city = '';
  r.city = N.displayCity(city);
  r.lat = (R.isPlaceholderPoint(lat, lon) && st !== 'GA') || (!fromRegistry && !city) ? null : lat;
  r.lon = r.lat === null ? null : lon;

  r.svc = N.serviceKeys(row.i);
  if (classes.includes('ag')) r.svc = [...new Set(['ag', ...r.svc])];
  r.svc = Object.keys(N.SERVICES).filter(k => r.svc.includes(k));
  r.makers = [...new Set(makersRaw.filter((m, i) => classes[i] !== 'manned').map(N.cleanMaker).filter(Boolean))].sort();
  r.models = [...new Set(String(row.m || '').split(';').map(s => s.trim()).filter(Boolean).map(N.titleCase))].sort();
  const f = parseInt(row.f, 10);
  r.fleet = Number.isFinite(f) && f > 0 ? f : null;
  r.phone = N.formatPhone(row.p);
  r.email = N.cleanEmail(row.e);
  r.web = N.cleanWebsite(row.w);

  if (fromRegistry && !r.verified) {
    const nf = N.notForHireReason(rawName);
    if (nf) return { exclude: nf, r };
    if (makersRaw.length && classes.every(c => c === 'manned')) return { exclude: 'manned aircraft only, not a drone operator', r };
    if (!classes.includes('ag') && !r.svc.some(s => s !== 'ag')) return { exclude: 'no spray drone and no listed service', r };
  }
  if (!r.svc.length) r.svc = fromRegistry ? ['ag'] : [];
  if (!r.svc.length) return { exclude: 'no service listed', r };

  const fix = require('./lib/records').fixLocation(r);
  Object.assign(r, { lat: fix.lat, lon: fix.lon, st: fix.st, loc: fix.loc });
  return { r, note: fix.note };
}

function main() {
  const file = process.argv[2];
  if (!file) { console.error('usage: node tools/migrate-legacy.js <pilots.json>'); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = (Array.isArray(raw) ? raw : raw.pilots).flatMap(splitMulti);
  const kept = [], excluded = [], notes = {};
  for (const row of rows) {
    const { r, exclude, note } = convert(row);
    if (exclude) { excluded.push({ name: N.displayName(row.c), city: N.displayCity(row.ct), st: r.st || row.st, reason: exclude, source: 'legacy', seen: LEGACY_DATE }); continue; }
    if (note) notes[note] = (notes[note] || 0) + 1;
    kept.push(r);
  }
  const deduped = R.assignIds(R.dedupe(kept));
  const out = { generated: LEGACY_DATE, listings: deduped };
  fs.mkdirSync(path.join(ROOT, '_store'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, '_store', 'listings.json'), JSON.stringify(out, null, 1) + '\n');
  excluded.sort((a, b) => a.reason.localeCompare(b.reason) || a.st.localeCompare(b.st) || a.name.localeCompare(b.name));
  fs.writeFileSync(path.join(ROOT, '_store', 'excluded.json'), JSON.stringify({ note: 'Rows taken off the map, with the reason. Kept so nothing is dropped silently.', rows: excluded }, null, 1) + '\n');
  const reasons = {};
  for (const e of excluded) reasons[e.reason] = (reasons[e.reason] || 0) + 1;
  console.log(JSON.stringify({ input: rows.length, kept: kept.length, merged_duplicates: kept.length - deduped.length, listings: deduped.length, excluded: excluded.length, reasons, location_fixes: notes, not_plotted: deduped.filter(r => r.loc === 'none').length, people: deduped.filter(r => r.kind === 'person').length }, null, 1));
}
if (require.main === module) main();
module.exports = { convert, splitMulti };
