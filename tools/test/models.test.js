'use strict';
// Drone model names: one name per model, counts, the map data model table, the model pages and the browser filter.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { canonModel, makerHints, rowModels } = require('../lib/models');
const { compact } = require('../build-data');
const { modelStats, modelPage, MODEL_PAGE_MIN } = require('../build-pages');
const R = require('../lib/records');
const ROOT = path.join(__dirname, '..', '..');

// The browser library, loaded the way a page loads it.
function udm() {
  const win = {};
  new Function('window', fs.readFileSync(path.join(ROOT, 'assets', 'udm.js'), 'utf8'))(win);
  return win.UDM;
}

test('T100, AGRAS T100 and DJI T100 are one model', () => {
  const keys = ['T100', 'AGRAS T100', 'DJI T100', 'DJI AGRAS T-100', 'Agras T100', 't100', 'DJI Agras T100'].map(m => canonModel(m, ['DJI']).key);
  assert.deepStrictEqual([...new Set(keys)], ['dji-agras-t100']);
  assert.equal(canonModel('AGRAS T100', []).name, 'DJI Agras T100');
});

test('other common spellings fold together', () => {
  const same = (list, name) => list.forEach(m => assert.equal(canonModel(m, []).name, name, m));
  same(['T40', 'Agras T40', 'DJI AGRAS T40'], 'DJI Agras T40');
  same(['T20p', 'Agras T20P', 'T20P'], 'DJI Agras T20P');
  same(['T-30', 'Agras T30'], 'DJI Agras T30');
  same(['Ea J100', 'J100', 'EAVISION J100'], 'EAVision J100');
  same(['Ea-J150', 'J-150'], 'EAVision J150');
  same(['P100 Pro', 'P100h Pro', 'XAG P100 PRO', 'P100 Pro 2023'], 'XAG P100 Pro');
  same(['P100', 'P100 2022'], 'XAG P100');
  same(['T60x', 'Talos T60x', 'TALOS T60X'], 'Talos T60X');
  same(['Ag 230', 'AG-230', 'Hylio AG-230'], 'Hylio AG-230');
  same(['Hyl-150', 'HYL 150'], 'Hylio HYL-150');
  same(['Pv40x', 'PV40X', 'Precision Vision 40'], 'Leading Edge PV40X');
  same(['Pv35xv2', 'Precision Vision 35X'], 'Leading Edge PV35X');
  same(['Flycart 30', 'DJI FlyCart 30'], 'DJI FlyCart 30');
  same(['Hd580', 'HD 580'], 'Huida HD580');
  same(['Phantom 4 RTK', 'DJI PHANTOM 4 RTK'], 'DJI Phantom 4 RTK');
});

test('a T60X is a Talos, not a DJI Agras', () => {
  assert.equal(canonModel('T60X', ['DJI', 'Talos']).maker, 'Talos');
});

test('an unknown model keeps its words and takes the maker when the registrant has one', () => {
  assert.equal(canonModel('Moe', ['Guardian Agriculture']).name, 'Guardian Agriculture Moe');
  assert.equal(canonModel('Moe', ['Guardian Agriculture', 'DJI']).name, 'Moe');
  assert.equal(canonModel('', ['DJI']), null);
});

test('makerHints names the maker of a model seen on single-maker registrants', () => {
  const h = makerHints([{ makers: ['XAG'], models: ['3WWDZ-50AH'] }, { makers: ['XAG', 'DJI'], models: ['3WWDZ-50AH'] }]);
  assert.equal(canonModel('3WWDZ-50AH', ['XAG', 'DJI'], h).name, 'XAG 3WWDZ-50AH');
  const clash = makerHints([{ makers: ['XAG'], models: ['Z9'] }, { makers: ['DJI'], models: ['Z9'] }]);
  assert.equal(clash.size, 0);
});

test('rowModels folds duplicates and counts aircraft', () => {
  const fromFaa = rowModels({ makers: ['DJI'], models: ['Agras T40', 'T40', 'Agras T50'], modelCounts: { 'Agras T40': 3, 'Agras T50': 1 }, fleet: 4 });
  assert.deepStrictEqual(fromFaa.map(m => [m.key, m.n]), [['dji-agras-t40', 3], ['dji-agras-t50', 1]]);
  assert.deepStrictEqual(rowModels({ makers: ['DJI'], models: ['T100'], fleet: 2 }).map(m => m.n), [2], 'one model: the fleet is its count');
  assert.deepStrictEqual(rowModels({ makers: ['DJI', 'XAG'], models: ['T40', 'P100 Pro'], fleet: 5 }).map(m => m.n), [0, 0], 'several models, no split: unknown');
});

test('a newer registry read replaces the model counts on merge', () => {
  const a = { ...R.emptyRecord(), name: 'A', st: 'IA', models: ['Agras T40'], modelCounts: { 'Agras T40': 1 } };
  const b = { ...R.emptyRecord(), name: 'A', st: 'IA', models: ['Agras T40'], modelCounts: { 'Agras T40': 3 } };
  assert.deepStrictEqual(R.merge(a, b).modelCounts, { 'Agras T40': 3 });
  assert.deepStrictEqual(R.merge(a, { ...b, modelCounts: undefined }).modelCounts, { 'Agras T40': 1 });
});

function sample() {
  const row = (name, city, st, models, extra = {}) => ({ ...R.emptyRecord(), id: `${name}-${city}-${st}`.toLowerCase().replace(/\W+/g, '-'), name, city, st, makers: ['DJI'], models, svc: ['ag'], src: { legacy: { first: '2026-05-01', last: '2026-05-01' } }, ...extra });
  return [
    row('Alpha Ag', 'Ames', 'IA', ['T100'], { fleet: 2 }),
    row('Bravo Air', 'Zearing', 'IA', ['AGRAS T100', 'Agras T40'], { modelCounts: { 'AGRAS T100': 1, 'Agras T40': 2 }, fleet: 3 }),
    row('Charlie Drones', '', 'MN', ['DJI T100']),
    row('Delta Spray', 'Albert Lea', 'MN', ['Agras T40'], { fleet: 1 })
  ];
}

test('map data ships one model table and the browser reads it back', () => {
  const list = sample();
  const json = compact(list, '2026-12-10');
  assert.deepStrictEqual(json.models.map(m => m[1]), ['DJI Agras T100', 'DJI Agras T40']);
  const U = udm();
  // decode is internal; run it through load() with a stub fetch.
  return new Promise((resolve, reject) => {
    global.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(json) });
    U.load().then(d => {
      const t100 = U.filter(d.rows, { model: 'dji-agras-t100' });
      assert.deepStrictEqual(t100.map(p => p.name), ['Alpha Ag', 'Bravo Air', 'Charlie Drones']);
      const stats = U.models(d.rows);
      assert.deepStrictEqual(stats.map(m => [m.key, m.ops, m.aircraft, m.unknown, m.page]), [['dji-agras-t100', 3, 3, 1, true], ['dji-agras-t40', 2, 3, 0, false]]);
      assert.equal(U.modelUrl(stats[0], '', true), 'models/dji-agras-t100.html');
      assert.equal(U.modelUrl(stats[1], '', false), 'directory.html?model=dji-agras-t40');
      assert.deepStrictEqual(U.sort(t100.slice(), 'state').map(p => p.st + ' ' + p.city), ['IA Ames', 'IA Zearing', 'MN '], 'state, then city');
      assert.deepStrictEqual(U.sort(t100.slice(), 'city').map(p => p.city), ['Ames', 'Zearing', ''], 'city, no city last');
      assert.ok(d.rows[0].search.includes('dji agras t100'), 'search finds the model name');
      resolve();
    }).catch(reject).finally(() => { delete global.fetch; });
  });
});

test('the browser and the page builder agree on when a model gets a page', () => {
  assert.equal(udm().MODEL_PAGE_MIN, MODEL_PAGE_MIN);
});

test('model page: every operator, sorted by state then city, with counts', () => {
  const ms = modelStats(sample());
  const m = ms.all.find(x => x.key === 'dji-agras-t100');
  assert.deepStrictEqual([m.ops, m.aircraft, m.unknown, m.page], [3, 3, 1, true]);
  const html = modelPage(m, ms.members.get(m.key), '2026-12-10');
  const names = [...html.matchAll(/<tr><td>(?:<a [^>]+>)?([^<]+)/g)].map(x => x[1]);
  assert.deepStrictEqual(names, ['Alpha Ag', 'Bravo Air', 'Charlie Drones']);
  assert.match(html, /3 operators in 2 states fly the DJI Agras T100\. At least 3 aircraft on the FAA registry\./);
  assert.match(html, /<link rel="canonical" href="https:\/\/usdronemap\.com\/models\/dji-agras-t100\.html">/);
  assert.ok(!/—/.test(html));
});

test('built site: model pages exist for every model with enough operators, and are in the sitemap', () => {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'map.json'), 'utf8'));
  const U = udm();
  global.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(d) });
  return U.load('').then(x => {
    const stats = U.models(x.rows), sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const pages = fs.readdirSync(path.join(ROOT, 'models')).filter(f => f !== 'index.html').sort();
    assert.deepStrictEqual(pages, stats.filter(m => m.page).map(m => m.key + '.html').sort());
    for (const f of pages) assert.ok(sitemap.includes(`https://usdronemap.com/models/${f}`), f);
    const t100 = stats.find(m => m.key === 'dji-agras-t100');
    assert.ok(t100 && t100.page, 'DJI Agras T100 has a page');
    const html = fs.readFileSync(path.join(ROOT, 'models', 'dji-agras-t100.html'), 'utf8');
    assert.equal((html.match(/<tr><td>/g) || []).length, t100.ops, 'one row per operator');
    assert.ok(html.includes(`>${t100.ops.toLocaleString()} operators in `), 'page states the operator count');
  }).finally(() => { delete global.fetch; });
});

test('model names link wherever they appear', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  assert.match(read('states/iowa.html'), /<a href="\.\.\/models\/dji-agras-t40\.html">DJI Agras T40/);
  assert.match(read('pilot.html'), /UDM\.modelUrl\(/);
  assert.match(read('index.html'), /UDM\.modelUrl\(/);
  assert.match(read('directory.html'), /class="model-link"/);
  assert.match(read('directory.html'), /u\.get\('model'\)/);
});
