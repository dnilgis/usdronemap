'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { extract, cityStateFrom } = require('../lib/extract');
const ctx = { host: 'example-directory.com', services: ['deer'], defaultState: '' };

test('JSON-LD LocalBusiness: facts only', () => {
  const html = `<script type="application/ld+json">{"@type":"LocalBusiness","name":"Drop Tine Deer Recovery","description":"Best in the state, 5 stars","telephone":"(651) 564-2060","url":"https://droptine.example","address":{"@type":"PostalAddress","addressLocality":"Ames","addressRegion":"IA"},"aggregateRating":{"ratingValue":"5"}}</script>`;
  const rows = extract(html, ctx);
  assert.strictEqual(rows.length, 1);
  assert.deepStrictEqual(Object.keys(rows[0]).sort(), ['city', 'email', 'lat', 'lon', 'name', 'phone', 'st', 'svc', 'web']);
  assert.strictEqual(rows[0].phone, '651-564-2060');
  assert.strictEqual(rows[0].st, 'IA');
});

test('map widget markers embedded in a script', () => {
  const html = `<script>var markers = [{"title":"North Woods Thermal","lat":45.1,"lng":-91.2,"address":"123 Main St, Chetek, WI 54728","phone":"715-555-0142"},{"title":"Prairie Drone Search","lat":41.6,"lng":-93.6,"address":"Des Moines, Iowa"}];</script>`;
  const rows = extract(html, ctx);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows.find(r => r.name === 'North Woods Thermal').city, 'Chetek');
});

test('table with a header row', () => {
  const html = '<table><tr><th>Name</th><th>City</th><th>State</th><th>Phone</th></tr><tr><td>Hoosier Thermal</td><td>Lafayette</td><td>IN</td><td><a href="tel:7655550199">Call</a></td></tr></table>';
  const rows = extract(html, ctx);
  assert.strictEqual(rows[0].phone, '765-555-0199');
});

test('a title with no city, contact or point is not a business', () => {
  const html = `<script>var cfg = {"title":"Pilot Map","state":"IA","theme":"dark","zoom":5};</script>`;
  assert.strictEqual(extract(html, ctx).length, 0);
});

test('city and state from an address line', () => {
  assert.deepStrictEqual(cityStateFrom('PO Box 12, Lodge Grass, MT 59050'), { city: 'Lodge Grass', st: 'MT' });
  assert.strictEqual(cityStateFrom('Somewhere'), null);
});
