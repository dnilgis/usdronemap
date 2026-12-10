'use strict';
// Claim links in a real browser: directory cards, map popups, the profile page, state cards and model rows each carry
// a claim link with that listing's id, and the claim page renders at 390 and 1280 px with no script errors.
// Every outside host is blocked (fonts, analytics, tiles), and service workers are off.
// Run: node --test tools/test-browser/   (needs playwright and its chromium). UDM_SHOTS=<dir> also saves screenshots.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const SHOTS = process.env.UDM_SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

let server, base, browser;
test.before(async () => {
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || f.includes(`${path.sep}_store`) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function open(url, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('**/*', r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  // Cookie choice already made (declined), so the banner does not cover the page.
  await ctx.addInitScript(() => { try { localStorage.setItem('usdm_cookie_consent', JSON.stringify({ accepted: false, version: '1' })); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  // Blocked outside hosts are expected here: the failed loads and the basemap's failed style fetch are not page errors.
  const blocked = t => /Failed to load resource/.test(t) || (/Failed to fetch/.test(t) && /maplibre-gl\.js/.test(t));
  page.on('pageerror', e => { const t = String(e && e.stack || e); if (!blocked(t)) errors.push(t); });
  page.on('console', m => { if (m.type() === 'error' && !blocked(m.text())) errors.push(m.text()); });
  await page.goto(base + url, { waitUntil: 'load' });
  return { page, errors, close: () => ctx.close() };
}
const idOf = href => decodeURIComponent((/[?#&]id=([^&]+)/.exec(href) || [])[1] || '');
// Rows as the browser decodes them, for picking listings to test.
async function rows() {
  const { page, close } = await open('pilot.html', 1280);
  const r = await page.evaluate(() => UDM.load().then(d => d.rows.map(p => ({ id: p.id, name: p.name, city: p.city, st: p.st, status: p.status, contact: !!(p.phone || p.email || p.web), lat: p.lat }))));
  await close();
  return r;
}

test('claim page renders at 390 and 1280 with no script errors, and fills in the listing', async () => {
  const all = await rows();
  const p = all.find(r => r.status !== 'v' && r.st === 'IA' && r.contact) || all.find(r => r.status !== 'v');
  for (const w of [390, 1280]) {
    const { page, errors, close } = await open(`claim.html#id=${encodeURIComponent(p.id)}`, w);
    await page.waitForFunction(() => document.getElementById('cId').value !== '');
    assert.equal(await page.inputValue('#cId'), p.id);
    assert.equal(await page.inputValue('#cName'), p.name);
    assert.ok(await page.isVisible('#claimForm'));
    assert.ok(await page.isVisible('#cPay'));
    assert.match(await page.getAttribute('#cPay', 'href'), /^https:\/\/buy\.stripe\.com\/cNi28r8FVc616kb2WO1wY05\?client_reference_id=C[A-Z0-9]{7}$/);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 0, `${w}px: page scrolls sideways by ${over}px`);
    if (SHOTS && w === 390) await page.screenshot({ path: path.join(SHOTS, 'claim-page-390.png'), fullPage: true });
    // Send: the claim text is built, analytics gets the event with no contact or id.
    await page.fill('#cEmail', 'owner@example.com');
    await page.fill('#cProof', 'FA3XXXXXXX');
    await page.evaluate(() => { window.__nav = null; });
    await page.click('#claimForm button[type=submit]');
    await page.waitForSelector('#cSent:not([hidden])');
    const text = await page.inputValue('#cText');
    assert.ok(text.includes(`Listing: ${p.id}`) && text.includes('Contact email: owner@example.com') && /Claim code: C[A-Z0-9]{7}/.test(text));
    const dl = await page.evaluate(() => JSON.stringify(window.dataLayer.filter(x => x && x[0] === 'event')));
    assert.match(dl, /claim_form_submit/);
    assert.ok(!dl.includes('owner@example.com') && !dl.includes(p.id) && !dl.includes('FA3XXXXXXX'), dl);
    assert.deepStrictEqual(errors, [], `${w}px errors`);
    await close();
  }
});

test('claim page: an empty form shows what is missing; a verified listing is not offered again', async () => {
  const all = await rows();
  const v = all.find(r => r.status === 'v');
  const { page, errors, close } = await open(`claim.html#id=${encodeURIComponent(v.id)}`, 390);
  await page.waitForFunction(() => document.getElementById('cId').value !== '');
  assert.ok(await page.isHidden('.claim-grid'));
  assert.match(await page.textContent('#cListing'), /already a Verified partner/);
  assert.deepStrictEqual(errors, []);
  await close();
  const o = await open('claim.html', 390);
  await o.page.waitForSelector('#cWhereRow:not([hidden])');
  await o.page.fill('#cName', '');
  await o.page.click('#claimForm button[type=submit]');
  assert.match(await o.page.textContent('#cErr'), /business name.*contact email.*FAA registration.*city and state/);
  assert.deepStrictEqual(o.errors, []);
  await o.close();
});

test('state page: every card that is not a verified partner has a claim link with its id', async () => {
  const { page, errors, close } = await open('states/iowa.html', 390);
  const r = await page.evaluate(() => [...document.querySelectorAll('.lcard')].map(c => ({ v: c.classList.contains('v'), more: c.querySelector('a.more').getAttribute('href'), claim: (c.querySelector('a.claim-link') || {}).href || null, text: (c.querySelector('.claim-line') || {}).textContent || '' })));
  assert.ok(r.length > 300);
  for (const c of r) {
    if (c.v) { assert.equal(c.claim, null); continue; }
    assert.ok(c.claim && c.claim.includes('/claim.html#id='), c.more);
    assert.equal(idOf(c.claim), idOf(c.more));
    assert.equal(c.text, 'Is this your business? Claim it');
  }
  if (SHOTS) {
    const card = page.locator('.lcard:not(.v)').filter({ has: page.locator('.contact') }).first();
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: path.join(SHOTS, 'claim-listing-state-390.png') });
  }
  assert.deepStrictEqual(errors, []);
  await close();
});

test('model pages: rows with a profile link claim by id; rows without one claim by name and find that listing', async () => {
  const linked = await open('models/xag-p100-pro.html', 1280);
  const a = await linked.page.evaluate(() => [...document.querySelectorAll('table.ops tbody tr')].map(tr => ({ prof: tr.cells[0].querySelector('a:not(.claim-link)').getAttribute('href'), claim: tr.cells[0].querySelector('a.claim-link').href })));
  assert.ok(a.length > 10);
  for (const x of a) assert.equal(idOf(x.claim), idOf(x.prof));
  assert.deepStrictEqual(linked.errors, []);
  await linked.close();
  const plain = await open('models/dji-agras-t40.html', 1280);
  const b = await plain.page.evaluate(() => [...document.querySelectorAll('table.ops tbody tr')].map(tr => ({ name: tr.cells[0].firstChild.textContent, city: tr.cells[1].textContent, st: tr.cells[2].textContent, claim: tr.cells[0].querySelector('a.claim-link').href })));
  assert.ok(b.length > 100 && b.every(x => x.claim.includes('/claim.html#n=')));
  assert.deepStrictEqual(plain.errors, []);
  await plain.close();
  for (const x of [b[0], b[Math.floor(b.length / 2)], b[b.length - 1]]) {
    const c = await open(x.claim.replace(base, ''), 390);
    await c.page.waitForFunction(() => document.getElementById('cId').value !== '');
    assert.equal(await c.page.inputValue('#cName'), x.name);
    const id = await c.page.inputValue('#cId');
    const hit = await c.page.evaluate(i => UDM.load().then(d => d.rows.find(r => r.id === i)), id);
    assert.deepStrictEqual([hit.name, hit.city, hit.st], [x.name, x.city, x.st]);
    assert.deepStrictEqual(c.errors, []);
    await c.close();
  }
});

test('directory cards carry a claim link with their id; verified partners do not', async () => {
  const { page, errors, close } = await open('directory.html?state=IA', 390);
  await page.waitForSelector('.pilot-card');
  const r = await page.evaluate(() => [...document.querySelectorAll('.pilot-card')].map(c => ({ v: c.classList.contains('verified'), prof: c.querySelector('a.profile-link').getAttribute('href'), claim: [...c.querySelectorAll('a.claim-link')].map(a => a.getAttribute('href')) })));
  assert.ok(r.length > 10);
  for (const c of r) {
    if (c.v) { assert.equal(c.claim.length, 0); continue; }
    assert.equal(c.claim.length, 1, c.prof);
    assert.equal(c.claim[0], 'claim.html#id=' + encodeURIComponent(idOf(c.prof)));
  }
  if (SHOTS) {
    await page.locator('.pilot-card:not(.verified) .pilot-card-header').first().click();
    await page.locator('.pilot-card:not(.verified)').first().screenshot({ path: path.join(SHOTS, 'claim-listing-directory-390.png') });
  }
  assert.deepStrictEqual(errors, []);
  await close();
});

test('map popup carries a claim link with its id', async () => {
  const { page, errors, close } = await open('index.html?state=IA', 390);
  await page.waitForSelector('.result-item');
  const n = await page.locator('.result-item:not(.result-verified)').count();
  let seen = 0;
  for (let i = 0; i < Math.min(n, 4); i++) {
    await page.locator('.result-item:not(.result-verified)').nth(i).click();
    const pop = page.locator('.leaflet-popup-content');
    try { await pop.waitFor({ timeout: 5000 }); } catch (e) { continue; }
    const prof = await pop.locator('a.popup-btn-profile').getAttribute('href');
    const claim = await pop.locator('a.claim-link').getAttribute('href');
    assert.equal(claim, 'claim.html#id=' + encodeURIComponent(idOf(prof)));
    seen++;
    await page.keyboard.press('Escape');
  }
  assert.ok(seen >= 2, `popups checked: ${seen}`);
  assert.deepStrictEqual(errors, []);
  await close();
});

test('profile page carries a claim link with its id; a verified profile does not', async () => {
  const all = await rows();
  const p = all.find(r => r.status !== 'v'), v = all.find(r => r.status === 'v');
  const { page, errors, close } = await open(`pilot.html?id=${encodeURIComponent(p.id)}`, 390);
  await page.waitForSelector('#pCard table');
  assert.equal(await page.getAttribute('#pCard a.claim-link', 'href'), 'claim.html#id=' + encodeURIComponent(p.id));
  const cfg = await page.evaluate(() => JSON.stringify([...window.dataLayer].filter(x => x && x[0] === 'config')));
  assert.ok(cfg.includes('page_location') && !cfg.includes(p.id) && !cfg.includes('?'), cfg);
  assert.equal(await page.evaluate(() => document.querySelector('meta[name=referrer]').content), 'strict-origin');
  assert.deepStrictEqual(errors, []);
  await close();
  const o = await open(`pilot.html?id=${encodeURIComponent(v.id)}`, 390);
  await o.page.waitForSelector('#pCard table');
  assert.equal(await o.page.locator('#pCard a.claim-link').count(), 0);
  await o.close();
});
