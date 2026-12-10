#!/usr/bin/env node
'use strict';
// Collect drone business listings from public directories named in tools/sources.json.
// Facts only (name, city, state, services, the public business phone, site and email the listing shows).
// robots.txt is honored, one request per host every few seconds, user agent "USDroneMap/1.0".
// A source that comes back short (under 90% of its last good count) keeps its last good rows.
// Output: _store/sources/directories.json (_store is kept out of the published site)
const fs = require('fs');
const path = require('path');
const { politeFetch } = require('./lib/fetch');
const { extract, links } = require('./lib/extract');
const N = require('./lib/norm');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '_store', 'sources', 'directories.json');
const SOURCES = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8')).sources;

async function collectSource(src) {
  const host = new URL(src.start[0]).host;
  const ctx = { host, services: src.services || [], defaultState: src.state || '' };
  const queue = [...src.start], seen = new Set(), rows = [], log = [];
  const maxPages = src.maxPages || 1;
  while (queue.length && seen.size < maxPages) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const res = await politeFetch(url);
    log.push(`${res.status} ${url}`);
    if (!res.ok) continue;
    rows.push(...extract(res.body, ctx));
    if (src.follow) for (const u of links(res.body, res.url || url, src.follow)) if (!seen.has(u)) queue.push(u);
  }
  // One row per business within a source.
  const byKey = new Map();
  for (const r of rows) { const k = `${N.nameKey(r.name)}|${r.st}`; if (!byKey.has(k)) byKey.set(k, r); }
  return { rows: [...byKey.values()], log, pages: seen.size };
}

async function main() {
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { sources: {}, rows: [] };
  const today = new Date().toISOString().slice(0, 10);
  const only = process.argv[2];
  const out = { fetched: today, sources: {}, rows: [] };
  for (const src of SOURCES) {
    if (only && src.id !== only) { carry(prev, src.id, out, 'skipped'); continue; }
    if (src.enabled === false) { carry(prev, src.id, out, 'disabled'); continue; }
    let got;
    try { got = await collectSource(src); } catch (e) { got = { rows: [], log: [String(e)], pages: 0 }; }
    const lastGood = (prev.sources[src.id] && prev.sources[src.id].count) || 0;
    if (got.rows.length < Math.floor(lastGood * 0.9)) {
      carry(prev, src.id, out, `short read (${got.rows.length} vs ${lastGood}), kept last good`);
    } else {
      out.sources[src.id] = { site: src.site, status: 'ok', count: got.rows.length, pages: got.pages, seen: today };
      for (const r of got.rows) out.rows.push({ ...r, source: src.id, seen: today });
    }
    console.log(`${src.id}: ${out.sources[src.id].status}, ${out.sources[src.id].count} listings (${got.log.slice(0, 3).join('; ')})`);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
}
function carry(prev, id, out, status) {
  const p = prev.sources[id];
  out.sources[id] = { ...(p || { count: 0 }), status };
  for (const r of prev.rows) if (r.source === id) out.rows.push(r);
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { collectSource };
