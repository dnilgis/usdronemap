'use strict';
// One listing record, its cleanup, its location fix and the merge rules.
const N = require('./norm');
const G = require('./geo');

// Fix the location of a record against its state and city.
// Points are published at city level only: the city's Census centroid, or the point rounded to 0.01 degree
// (about 1 km) when the city is not in the gazetteer. A precise point could be a home address.
// Returns { lat, lon, st, loc, note } where loc is 'city' (plotted) or 'none' (not plotted).
function fixLocation(r) {
  const st = r.st, city = r.city;
  const lat = Number(r.lat), lon = Number(r.lon);
  const hasPt = r.lat !== null && r.lon !== null && Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0);
  const pl = city ? G.place(city, st) : null;
  if (pl) {
    const moved = hasPt && (!G.inState(st, lat, lon) || G.km(lat, lon, pl[0], pl[1]) > 60);
    return { lat: pl[0], lon: pl[1], st, loc: 'city', note: !hasPt ? 'geocoded' : moved ? 'moved to city' : '' };
  }
  if (!city) return { lat: null, lon: null, st, loc: 'none', note: 'no city' };
  if (hasPt && G.inState(st, lat, lon)) return { lat: round2(lat), lon: round2(lon), st, loc: 'city', note: 'rounded' };
  // The point is in another state where a town of that name exists: the state field is the error.
  if (hasPt) {
    const other = G.stateAt(lat, lon);
    const op = other ? G.place(city, other) : null;
    if (op && G.km(lat, lon, op[0], op[1]) < 40) return { lat: op[0], lon: op[1], st: other, loc: 'city', note: `state ${st} corrected to ${other}` };
  }
  return { lat: null, lon: null, st, loc: 'none', note: hasPt ? 'point outside state, city unknown' : 'no location' };
}
function round2(x) { return Math.round(x * 100) / 100; }
function round(x) { return Math.round(x * 1e4) / 1e4; }

// Placeholder cities left by a past geocoding run: every one of these sat in one blob in south Georgia.
function isPlaceholderPoint(lat, lon) {
  return Math.abs(lat - 31.213) < 0.02 && Math.abs(lon + 83.242) < 0.02;
}

function emptyRecord() {
  return { id: '', name: '', city: '', st: '', lat: null, lon: null, loc: 'none', kind: 'business', svc: [], phone: '', email: '', web: '', makers: [], models: [], fleet: null, verified: false, src: {} };
}

function dedupeKey(r) { return `${N.nameKey(r.name)}|${N.normCity(r.city)}|${r.st}`; }

// Merge b into a (same business). Keeps every source, the widest contact set and the newest dates.
function merge(a, b) {
  const out = { ...a };
  for (const k of ['city', 'phone', 'email', 'web']) if (!out[k] && b[k]) out[k] = b[k];
  if (out.loc !== 'city' && b.loc === 'city') { out.lat = b.lat; out.lon = b.lon; out.loc = 'city'; out.city = out.city || b.city; }
  // The stored name stays exactly as it is shown today (registry names in capitals included).
  out.svc = Object.keys(N.SERVICES).filter(k => a.svc.includes(k) || b.svc.includes(k));
  out.makers = [...new Set([...a.makers, ...b.makers])].sort();
  out.models = [...new Set([...a.models, ...b.models])].sort();
  out.fleet = Math.max(a.fleet || 0, b.fleet || 0) || null;
  // Aircraft per model: the newer registry read wins (it replaces the older count, it does not add to it).
  if (b.modelCounts && Object.keys(b.modelCounts).length) out.modelCounts = { ...b.modelCounts };
  out.verified = a.verified || b.verified;
  if (a.removed || b.removed) out.removed = true;
  out.kind = a.kind === 'business' || b.kind === 'business' ? 'business' : 'person';
  out.src = { ...a.src };
  for (const [s, v] of Object.entries(b.src || {})) {
    const cur = out.src[s];
    out.src[s] = cur ? { first: min(cur.first, v.first), last: max(cur.last, v.last) } : { ...v };
  }
  return out;
}
const min = (x, y) => (!x ? y : !y ? x : x < y ? x : y);
const max = (x, y) => (!x ? y : !y ? x : x > y ? x : y);

// Dedupe by name+city+state, then by phone within a state when the names also match (a shared phone alone is not
// enough: one Toledo number is listed for five different deer recovery businesses), then by name within a state
// when one side has no city. Names match when they are equal after dropping case, spacing, punctuation and
// legal suffixes (N.nameKey).
function dedupe(rows) {
  const byKey = new Map();
  for (const r of rows) {
    const k = dedupeKey(r);
    byKey.set(k, byKey.has(k) ? merge(byKey.get(k), r) : r);
  }
  let list = [...byKey.values()];
  const byPhone = new Map(), out = [];
  for (const r of list) {
    const p = N.phoneDigits(r.phone);
    const pk = p + r.st + '|' + N.nameKey(r.name);
    if (p && byPhone.has(pk)) { const i = byPhone.get(pk); out[i] = merge(out[i], r); continue; }
    if (p) byPhone.set(pk, out.length);
    out.push(r);
  }
  list = out;
  const byName = new Map(), out2 = [];
  for (const r of list) {
    const k = N.nameKey(r.name) + '|' + r.st;
    const i = byName.get(k);
    if (i !== undefined && (!r.city || !out2[i].city)) { out2[i] = merge(out2[i], r); continue; }
    if (i === undefined) byName.set(k, out2.length);
    out2.push(r);
  }
  return out2;
}

function assignIds(rows) {
  const seen = new Map();
  for (const r of rows.sort(compare)) {
    let base = N.slugify(`${r.name} ${r.city} ${r.st}`) || 'listing';
    let id = base, n = 2;
    while (seen.has(id)) id = `${base}-${n++}`;
    seen.set(id, 1);
    r.id = id;
  }
  return rows;
}

// Sort: state, then name (letters before digits, case-insensitive), then city.
function sortName(n) { return String(n).toLowerCase().replace(/^the\s+/, ''); }
function compareNames(a, b) {
  const x = sortName(a), y = sortName(b), dx = /^\d/.test(x), dy = /^\d/.test(y);
  if (dx !== dy) return dx ? 1 : -1;
  return x.localeCompare(y);
}
function compare(a, b) {
  return a.st.localeCompare(b.st) || compareNames(a.name, b.name) || a.city.localeCompare(b.city);
}

// How a record is confirmed today. Dates are YYYY-MM-DD; "today" is passed in so the build is repeatable.
function status(r, today) {
  const cutoff = shiftMonths(today, -13);
  const fresh = s => r.src[s] && r.src[s].last && r.src[s].last >= cutoff;
  if (r.verified) return 'verified';
  if (fresh('faa-registry')) return 'faa';
  if (Object.keys(r.src).some(s => s !== 'faa-registry' && s !== 'legacy' && fresh(s))) return 'listed';
  return 'unverified';
}
function shiftMonths(day, m) {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + m);
  return d.toISOString().slice(0, 10);
}

module.exports = { compareNames, fixLocation, isPlaceholderPoint, emptyRecord, dedupe, dedupeKey, merge, assignIds, compare, status, shiftMonths };
