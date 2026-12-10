'use strict';
// Checks on the built site itself: run after build-data and build-pages.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const htmlFiles = dir => fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.html')).map(f => path.join(dir, f));

test('no em dashes in page copy', () => {
  for (const f of [...htmlFiles('.'), ...htmlFiles('states'), ...htmlFiles('models')]) assert.ok(!/—|&mdash;|\\u2014/.test(read(f)), f);
});

test('no claims the data cannot back', () => {
  for (const f of htmlFiles('.')) {
    const s = read(f);
    assert.ok(!/largest (drone|directory)|4,500\+ verified|hundreds of verified|Part 107 licensed and insured|100% Part 107|user-scalable=no/i.test(s), f);
  }
});

test('every internal link and asset resolves to a file', () => {
  const missing = [];
  for (const f of [...htmlFiles('.'), ...htmlFiles('states'), ...htmlFiles('models')]) {
    const s = read(f).replace(/<script(?![^>]*src)[\s\S]*?<\/script>/gi, '');
    for (const m of s.matchAll(/(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g)) {
      const u = m[1];
      if (/^(https?:|mailto:|tel:|data:|javascript:)/.test(u) || u === '') continue;
      const target = path.normalize(path.join(path.dirname(path.join(ROOT, f)), u.startsWith('/') ? path.join(path.relative(path.dirname(path.join(ROOT, f)), ROOT), u) : u));
      const t = fs.existsSync(target) && fs.statSync(target).isDirectory() ? path.join(target, 'index.html') : target;
      if (!fs.existsSync(t)) missing.push(`${f} -> ${u}`);
    }
  }
  assert.deepStrictEqual(missing, []);
});

test('sitemap lists only pages that exist, none of them redirects', () => {
  const xml = read('sitemap.xml');
  for (const m of xml.matchAll(/<loc>https:\/\/usdronemap\.com\/([^<]*)<\/loc>/g)) {
    const f = m[1] === '' ? 'index.html' : m[1].endsWith('/') ? m[1] + 'index.html' : m[1];
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
    assert.ok(!/http-equiv="refresh"/.test(read(f)), `${f} is a redirect`);
  }
});

test('map data: every row has a name and a state, and a point only inside the US', () => {
  const d = JSON.parse(read('data/map.json'));
  const i = Object.fromEntries(d.fields.map((k, n) => [k, n]));
  assert.ok(d.rows.length > 1000);
  for (const r of d.rows) {
    assert.ok(r[i.name] && r[i.st], JSON.stringify(r));
    if (r[i.lat] !== null) assert.ok(r[i.lat] > 17 && r[i.lat] < 72 && r[i.lon] < -64 && r[i.lon] > -180, r[i.id]);
  }
});

test('state pages state their counts in the HTML', () => {
  const s = read('states/iowa.html');
  assert.match(s, /<div class="stat-num">\d[\d,]*<\/div><div class="stat-label">Operators<\/div>/);
  assert.ok(s.length < 150 * 1024, 'state page under 150 KB');
});

test('every generated page is under 150 KB', () => {
  for (const f of [...htmlFiles('states'), ...htmlFiles('models')]) assert.ok(fs.statSync(path.join(ROOT, f)).size < 150 * 1024, f);
});
