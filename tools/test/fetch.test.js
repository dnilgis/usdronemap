'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseRobots, allowed, UA } = require('../lib/fetch');

test('user agent names the site', () => { assert.match(UA, /^USDroneMap\/1\.0/); });

test('robots: star group, longest match wins, allow wins ties', () => {
  const g = parseRobots('User-agent: *\nDisallow: /admin\nAllow: /admin/public\nDisallow: /*.pdf$\nCrawl-delay: 10');
  assert.ok(!allowed(g, '/admin/x'));
  assert.ok(allowed(g, '/admin/public/page'));
  assert.ok(!allowed(g, '/files/list.pdf'));
  assert.ok(allowed(g, '/files/list.pdf?x=1'));
  assert.strictEqual(g.delay, 10);
});

test('robots: our own group overrides star', () => {
  const g = parseRobots('User-agent: *\nAllow: /\n\nUser-agent: USDroneMap\nDisallow: /');
  assert.ok(!allowed(g, '/pages/pilot-map'));
});

test('robots: empty disallow allows all', () => {
  assert.ok(allowed(parseRobots('User-agent: *\nDisallow:'), '/anything'));
});
