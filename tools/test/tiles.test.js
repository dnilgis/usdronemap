'use strict';
// The basemap must load without an API key. Static checks always run; the live
// check (set USDM_LIVE_TILES=1, as CI does) fetches real tiles and fails if a tile
// is a key-required notice or every tile is the same stamped image.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { tileUrls, badTileUrl, siteFiles, isKeyNotice, tileAt } = require('../lib/tiles');
const ROOT = path.join(__dirname, '..', '..');
const UA = { 'User-Agent': 'USDroneMap/1.0 tile check (+https://usdronemap.com/)' };

test('badTileUrl flags keyed providers and key params', () => {
  assert.match(badTileUrl('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'), /API key/);
  assert.match(badTileUrl('https://api.mapbox.com/styles/v1/x/y/tiles/{z}/{x}/{y}?access_token=abc'), /key/);
  assert.match(badTileUrl('https://example.org/tiles/{z}/{x}/{y}.png?key=abc'), /key or token/);
  assert.match(badTileUrl('https://example.org/tiles/{z}/{x}/{y}.png?apikey=abc'), /key or token/);
  assert.equal(badTileUrl('https://tiles.openfreemap.org/styles/positron'), '');
  assert.equal(badTileUrl('https://tile.openstreetmap.org/{z}/{x}/{y}.png'), '');
});

test('isKeyNotice spots a key-required response', () => {
  const ok = { status: 200, url: 'https://t.example/1/2/3.png' };
  assert.ok(isKeyNotice({ status: 200, url: 'https://x.example/apikey.png' }, Buffer.alloc(4)));
  assert.ok(isKeyNotice({ status: 403, url: ok.url }, Buffer.alloc(4)));
  assert.ok(isKeyNotice(ok, Buffer.from('\x89PNG....tEXtComment API KEY REQUIRED carto.com/basemaps/apikey')));
  assert.ok(!isKeyNotice(ok, Buffer.from('\x89PNG....IDATxyz')));
});

test('no page uses a tile or style URL that needs a key', () => {
  const found = [];
  for (const f of siteFiles(ROOT)) {
    for (const u of tileUrls(fs.readFileSync(f, 'utf8'))) {
      found.push(u);
      const why = badTileUrl(u);
      assert.equal(why, '', path.relative(ROOT, f) + ': ' + u + ' (' + why + ')');
    }
  }
  assert.ok(found.some(u => u.includes('tiles.openfreemap.org')), 'the map should use the OpenFreeMap style');
});

test('the map shows the attribution the tile provider requires', () => {
  const s = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const word of ['OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap']) assert.ok(s.includes(word), word);
});

async function get(url) {
  const res = await fetch(url, { headers: UA, redirect: 'follow' });
  return { res, body: Buffer.from(await res.arrayBuffer()) };
}

// Two land tiles over the lower 48 at zoom 5. A stamped placeholder is the same
// image for every tile, so different tiles must have different bytes.
const SAMPLES = [[5, 7, 12], [5, 8, 11]];

async function checkTemplate(tpl) {
  const bodies = [];
  for (const [z, x, y] of SAMPLES) {
    const url = tileAt(tpl, z, x, y);
    const { res, body } = await get(url);
    assert.equal(res.status, 200, url);
    assert.ok(!/text\/html/.test(res.headers.get('content-type') || ''), url + ' answered with a web page');
    assert.ok(!isKeyNotice(res, body), url + ' answered with a key-required notice');
    assert.ok(body.length > 0, url + ' is empty');
    bodies.push(body);
  }
  assert.ok(!bodies[0].equals(bodies[1]), tpl + ' returns the same image for different tiles');
}

test('live: basemap tiles load without a key', { skip: process.env.USDM_LIVE_TILES !== '1' && 'set USDM_LIVE_TILES=1' }, async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const styleUrl = tileUrls(html).find(u => u.includes('/styles/'));
  assert.ok(styleUrl, 'style URL in index.html');
  const { res, body } = await get(styleUrl);
  assert.equal(res.status, 200, styleUrl);
  const style = JSON.parse(body.toString('utf8'));
  let checked = 0;
  for (const src of Object.values(style.sources || {})) {
    let tiles = src.tiles;
    if (!tiles && src.url) {
      assert.equal(badTileUrl(src.url), '', src.url);
      const tj = await get(src.url);
      assert.equal(tj.res.status, 200, src.url);
      tiles = JSON.parse(tj.body.toString('utf8')).tiles;
    }
    for (const tpl of tiles || []) {
      assert.equal(badTileUrl(tpl), '', tpl);
      if (src.type === 'vector' || (src.type === 'raster' && (src.maxzoom || 22) >= 5)) { await checkTemplate(tpl); checked++; }
    }
  }
  assert.ok(checked > 0, 'no tile source was checked');
});
