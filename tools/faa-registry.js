#!/usr/bin/env node
'use strict';
// Read the FAA releasable aircraft registry and list every registrant of a spray-capable drone.
// Spray drones over 55 lb are N-registered, so the registry is the public, official list of who owns one.
// Output: _store/sources/faa-registry.json  { fetched, count, rows: [{ name, city, st, kind, makers, models, modelCounts, fleet }] }
// Only the registrant's name, city and state are kept. Street addresses are never read into the output.
//
// Usage: node tools/faa-registry.js            (downloads ReleasableAircraft.zip, about 60 MB)
//        node tools/faa-registry.js <dir>      (reads MASTER.txt and ACFTREF.txt from a folder, for tests)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const N = require('./lib/norm');
const { politeFetch } = require('./lib/fetch');

const URL = 'https://registry.faa.gov/database/ReleasableAircraft.zip';
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '_store', 'sources', 'faa-registry.json');

function parseCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
function readTable(file) {
  const text = fs.readFileSync(file, 'latin1').replace(/^﻿|^ï»¿/, '');
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const head = parseCsvLine(lines[0]).map(h => h.replace(/[^A-Z0-9()]/gi, ' ').replace(/\s+/g, ' ').trim().toUpperCase());
  return lines.slice(1).map(l => { const v = parseCsvLine(l); const o = {}; head.forEach((h, i) => { o[h] = v[i] || ''; }); return o; });
}

// Registrant types in MASTER: 1 individual, 2 partnership, 3 corporation, 4 co-owned, 5 government, 7 LLC, 8 non-citizen corp, 9 non-citizen co-owned.
function registrantKind(type, name) {
  if (type === '1') return 'person';
  if (type === '4' || type === '9') return N.looksLikePerson(name) ? 'person' : 'business';
  return 'business';
}

function build(dir) {
  const ref = new Map();
  for (const a of readTable(path.join(dir, 'ACFTREF.txt'))) ref.set(a['CODE'], { mfr: a['MFR'], model: a['MODEL'] });
  const groups = new Map();
  let scanned = 0, agAircraft = 0;
  for (const m of readTable(path.join(dir, 'MASTER.txt'))) {
    scanned++;
    const status = m['STATUS CODE'];
    if (status && status !== 'V') continue; // valid registrations only
    const r = ref.get(m['MFR MDL CODE']);
    const mfr = (r && r.mfr) || m['KIT MFR'] || '';
    if (N.makerClass(mfr) !== 'ag') continue;
    const st = N.stateAbbr(m['STATE']);
    if (!st || (m['COUNTRY'] && m['COUNTRY'] !== 'US')) continue;
    const name = m['NAME'];
    if (!name) continue;
    if (m['TYPE REGISTRANT'] === '5' || N.notForHireReason(name)) continue; // government, schools, makers, trusts
    agAircraft++;
    const key = `${N.nameKey(name)}|${N.normCity(m['CITY'])}|${st}`;
    const g = groups.get(key) || { name, city: m['CITY'], st, kind: registrantKind(m['TYPE REGISTRANT'], name), makers: new Set(), models: new Set(), counts: {}, fleet: 0 };
    g.makers.add(N.cleanMaker(mfr));
    if (r && r.model) { const mdl = N.titleCase(r.model); g.models.add(mdl); g.counts[mdl] = (g.counts[mdl] || 0) + 1; }
    g.fleet++;
    groups.set(key, g);
  }
  const rows = [...groups.values()].map(g => ({
    name: N.displayName(g.name), // as the registry gives it, never reordered or re-cased
    city: N.displayCity(g.city), st: g.st, kind: g.kind,
    makers: [...g.makers].sort(), models: [...g.models].sort(), modelCounts: g.counts, fleet: g.fleet
  })).sort((a, b) => a.st.localeCompare(b.st) || a.name.localeCompare(b.name));
  return { scanned, agAircraft, rows };
}

async function download() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'faa-'));
  const zip = path.join(tmp, 'r.zip');
  const res = await politeFetch(URL, { binary: true, timeoutMs: 600000 });
  if (!res.ok) throw new Error(`registry download failed: ${res.status}`);
  fs.writeFileSync(zip, res.body);
  execFileSync('unzip', ['-o', '-q', zip, 'MASTER.txt', 'ACFTREF.txt', '-d', tmp]);
  fs.unlinkSync(zip);
  return tmp;
}

async function main() {
  const dir = process.argv[2] || await download();
  const { scanned, agAircraft, rows } = build(dir);
  const today = new Date().toISOString().slice(0, 10);
  if (scanned < 100000 && !process.argv[2]) throw new Error(`registry looks short: ${scanned} aircraft`);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ source: URL, fetched: today, scanned, agAircraft, count: rows.length, rows }, null, 1) + '\n');
  console.log(`faa-registry: ${scanned} aircraft scanned, ${agAircraft} spray drones, ${rows.length} registrants`);
  if (!process.argv[2]) fs.rmSync(dir, { recursive: true, force: true });
}
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { build, parseCsvLine, registrantKind };
