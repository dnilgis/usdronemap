'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { mergeSource, compact } = require('../build-data');
const { localBusiness, wantsPage } = require('../build-pages');
const R = require('../lib/records');

const rec = o => Object.assign(R.emptyRecord(), o);

test('a source row matching an existing listing merges into it; a new one is added', () => {
  const list = [rec({ id: 'loke-drone-lc-chetek-wi', name: 'Loke Drone LC', city: 'Chetek', st: 'WI', svc: ['ag'], src: { legacy: { first: '2026-05-01', last: '2026-05-01' } } })];
  const got = mergeSource(list, [
    { name: 'LOKE DRONE LC', city: 'CHETEK', st: 'WI', makers: ['DJI'], fleet: 3 },
    { name: 'New Spray Co LLC', city: 'Ames', st: 'IA', makers: ['XAG'], fleet: 1 },
    { name: '', city: 'Ames', st: 'IA' },
    { name: 'No State Drone', city: 'Ames', st: '' }
  ], 'faa-registry', () => '2026-12-01');
  assert.deepStrictEqual(got, { matched: 1, added: 1 });
  assert.strictEqual(list[0].src['faa-registry'].last, '2026-12-01');
  assert.strictEqual(list[0].fleet, 3);
  assert.strictEqual(R.status(list[0], '2026-12-10'), 'faa');
});

test('a source row with the same phone but another name is a new listing, and stored names are kept', () => {
  const list = [rec({ id: 'd', name: "Dolce's Deer Drone Service's", city: 'Toledo', st: 'OH', svc: ['deer'], phone: '419-555-0102', src: { legacy: { first: '2026-05-01', last: '2026-05-01' } } })];
  const got = mergeSource(list, [
    { name: 'Game Track Drone Services LLC', city: 'Toledo', st: 'OH', svc: ['deer'], phone: '(419) 555-0102' },
    { name: "DOLCE'S DEER DRONE SERVICE'S", city: 'Maumee', st: 'OH', svc: ['deer'], phone: '419-555-0102' }
  ], 'mddrnetwork', () => '2026-12-01');
  assert.deepStrictEqual(got, { matched: 1, added: 1 });
  assert.strictEqual(list[0].name, "Dolce's Deer Drone Service's");
  assert.strictEqual(list[1].name, 'Game Track Drone Services LLC');
});

test('compact rows carry status and source codes, no street fields', () => {
  const c = compact([rec({ id: 'x', name: 'X', city: 'Ames', st: 'IA', svc: ['ag', 'deer'], src: { legacy: { last: '2026-05-01' } } })], '2026-12-10');
  const row = c.rows[0];
  assert.strictEqual(row[c.fields.indexOf('svc')], 'ad');
  assert.strictEqual(row[c.fields.indexOf('status')], 'u');
  assert.ok(!c.fields.includes('street'));
});

test('LocalBusiness markup only for a business with a public contact', () => {
  assert.strictEqual(localBusiness(rec({ name: 'Registry Only LLC', st: 'IA', kind: 'business' })), null);
  assert.strictEqual(localBusiness(rec({ name: 'Craig D Gillis', st: 'IA', kind: 'person', phone: '515-555-0100' })), null);
  const lb = localBusiness(rec({ name: 'Drop Tine', city: 'Ames', st: 'IA', kind: 'business', phone: '515-555-0100' }));
  assert.strictEqual(lb['@type'], 'LocalBusiness');
  assert.strictEqual(lb.address.addressLocality, 'Ames');
});

test('no thin or duplicate state service pages', () => {
  assert.ok(!wantsPage(2, 100), 'under 3 listings is thin');
  assert.ok(!wantsPage(404, 409), 'almost the whole state repeats the state page');
  assert.ok(wantsPage(5, 409));
});

test('profile ids rebuilt in the browser match the stored ids, repeats get -2', () => {
  const { clientIds } = require('../build-data');
  const rows = R.assignIds([rec({ name: 'Sky Ag', city: 'Ames', st: 'IA' }), rec({ name: 'Sky Ag', city: 'Ames', st: 'IA', phone: '515-555-0100' }), rec({ name: 'Acre Air', city: 'Ames', st: 'IA' })]);
  assert.deepStrictEqual(clientIds(rows), rows.map(r => r.id));
  assert.ok(rows.some(r => r.id === 'sky-ag-ames-ia-2'));
});
