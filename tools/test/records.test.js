'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../lib/records');

const rec = o => Object.assign(R.emptyRecord(), o);

test('point inside the state and near the city is kept', () => {
  const f = R.fixLocation(rec({ name: '1M LLC', city: 'Dow City', st: 'IA', lat: 41.94317, lon: -95.5106 }));
  assert.strictEqual(f.loc, 'city');
  assert.strictEqual(f.st, 'IA');
});

test('"Green Bay, KY" plotted in Wisconsin: the state is corrected', () => {
  const f = R.fixLocation(rec({ name: 'HeatSeeker', city: 'Green Bay', st: 'KY', lat: 44.5144, lon: -88.0183 }));
  assert.strictEqual(f.st, 'WI');
  assert.strictEqual(f.loc, 'city');
});

test('point outside the state with no matching town is not plotted', () => {
  const f = R.fixLocation(rec({ name: '828 Thermal Recovery', city: '', st: 'NC', lat: 32.2521, lon: -116.588 }));
  assert.strictEqual(f.loc, 'none');
  assert.strictEqual(f.lat, null);
});

test('point far from its city is moved to the city', () => {
  const f = R.fixLocation(rec({ name: 'X', city: 'Dubuque', st: 'IA', lat: 40.7, lon: -95.5 }));
  assert.strictEqual(f.note, 'moved to city');
  assert.ok(Math.abs(f.lat - 42.5) < 0.2);
});

test('south Georgia placeholder blob is recognized', () => {
  assert.ok(R.isPlaceholderPoint(31.2128, -83.2407));
  assert.ok(!R.isPlaceholderPoint(36.16, -86.78));
});

test('dedupe merges spelling variants and keeps every source and the widest contact', () => {
  const a = rec({ name: 'Elevated Drone Works LLC', city: '', st: 'MO', svc: ['deer'], src: { legacy: { first: '2026-05-01', last: '2026-05-01' } } });
  const b = rec({ name: 'Elevated drone works', city: 'Joplin', st: 'MO', svc: ['deer', 'pet'], phone: '417-555-0100', src: { mddrnetwork: { first: '2026-12-10', last: '2026-12-10' } } });
  const out = R.dedupe([a, b]);
  assert.strictEqual(out.length, 1);
  assert.deepStrictEqual(Object.keys(out[0].src).sort(), ['legacy', 'mddrnetwork']);
  assert.strictEqual(out[0].phone, '417-555-0100');
  assert.deepStrictEqual(out[0].svc, ['deer', 'pet']);
});

test('same phone merges only when the names match after suffix, spacing and case', () => {
  const out = R.dedupe([rec({ name: 'Sky Eye LLC', city: 'Ames', st: 'IA', phone: '515-555-0101' }), rec({ name: 'SKY EYE', city: 'Nevada', st: 'IA', phone: '(515) 555-0101' })]);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].name, 'Sky Eye LLC', 'the first stored name is kept as is');
  const two = R.dedupe([rec({ name: 'Sky Eye', city: 'Ames', st: 'IA', phone: '515-555-0101' }), rec({ name: 'SkyEye Drone Recovery', city: 'Nevada', st: 'IA', phone: '(515) 555-0101' })]);
  assert.strictEqual(two.length, 2, 'a shared phone alone is not a match');
});

// Real case from the May 2026 list: five Toledo deer recovery businesses list one phone (number replaced here).
test("regression: Dolce's Deer Drone Service does not absorb the other Toledo businesses on its phone", () => {
  const ph = '419-555-0102';
  const names = ["Dolce's Deer Drone Service's", 'Drone Deer Recovery', 'Drone Deer Recovery', 'Game Track Drone Services LLC', 'NextGen Deer Recovery', 'The Local Deer recovery'];
  const out = R.dedupe(names.map(name => rec({ name, city: 'Toledo', st: 'OH', svc: ['deer'], phone: ph })));
  assert.deepStrictEqual(out.map(r => r.name).sort(), ["Dolce's Deer Drone Service's", 'Drone Deer Recovery', 'Game Track Drone Services LLC', 'NextGen Deer Recovery', 'The Local Deer recovery']);
});

test('regression: the live data keeps distinct businesses that share a phone', () => {
  const L = require('../../_store/listings.json').listings;
  for (const n of ["Dolce's Deer Drone Service's", 'Game Track Drone Services LLC', 'NextGen Deer Recovery', 'The Local Deer recovery', 'Stoneridge Deer Recovery', 'Wise Deer Recovery', 'Clark Deer Recovery', 'Mountain State Drones', 'Advanced Ag Solutions LLC']) {
    assert.ok(L.some(r => r.name === n), n);
  }
});

test('regression: registry owner names are stored as the registry gives them', () => {
  const L = require('../../_store/listings.json').listings;
  assert.ok(L.some(r => r.name === 'ADKINS DANIEL A' && r.st === 'OH'));
  assert.ok(!L.some(r => r.name === 'Daniel A Adkins'));
});

test('status: FAA registry read within 13 months, else unverified', () => {
  const r = rec({ src: { 'faa-registry': { first: '2026-01-01', last: '2026-12-01' } } });
  assert.strictEqual(R.status(r, '2026-12-10'), 'faa');
  assert.strictEqual(R.status(r, '2028-02-01'), 'unverified');
  assert.strictEqual(R.status(rec({ src: { legacy: { last: '2026-05-01' } } }), '2026-12-10'), 'unverified');
  assert.strictEqual(R.status(rec({ verified: true }), '2026-12-10'), 'verified');
});

test('sort puts letters before digits (old site led with "1820 AG")', () => {
  const rows = [rec({ name: '1820 Ag Services LLC', st: 'IN' }), rec({ name: 'Acre Air', st: 'IN' })];
  rows.sort(R.compare);
  assert.strictEqual(rows[0].name, 'Acre Air');
});

test('published points are city level, never the precise input point', () => {
  const f = R.fixLocation(rec({ name: 'Craig D Gillis', city: 'Ames', st: 'IA', lat: 42.03456, lon: -93.61987 }));
  assert.notStrictEqual(f.lat, 42.03456);
  const g = R.fixLocation(rec({ name: 'X', city: 'Nowhere Crossing', st: 'IA', lat: 42.03456, lon: -93.61987 }));
  assert.strictEqual(g.lat, 42.03);
  assert.strictEqual(g.lon, -93.62);
});
