'use strict';
// "Claim this listing": every listing type carries a claim link with its own id, and the claim page reuses the
// existing Verified offer (same Stripe link, same price) without publishing or counting anyone's details.
// The links themselves are checked in a real browser by tools/test-browser/claim.browser.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const R = require('../lib/records');
const ROOT = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const htmlFiles = dir => fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.html')).map(f => path.join(dir, f));
const store = JSON.parse(read('_store/listings.json'));
const live = store.listings.filter(r => !r.removed);
const ids = new Set(live.map(r => r.id));
const today = JSON.parse(read('data/meta.json')).updated || store.generated;
const isListPage = f => /<div class="listings">/.test(read(f));

test('the claim page reuses the Get Verified Stripe link and price', () => {
  const verify = read('verify.html'), claim = read('claim.html');
  const stripe = verify.match(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/)[0];
  assert.ok(claim.includes(`href="${stripe}"`), 'same payment link as verify.html');
  assert.ok(claim.includes(`'${stripe}?client_reference_id='+code`), 'only the random claim code rides on the payment link');
  assert.match(verify, /\$149<span>\/year<\/span>/);
  assert.match(claim, /\$149<span>\/year<\/span>/);
  assert.ok(!/buy\.stripe\.com\/(?!cNi28r8FVc616kb2WO1wY05)/.test(claim), 'no other payment link');
  assert.match(claim, /<meta name="robots" content="noindex, follow">/);
  assert.ok(!read('sitemap.xml').includes('claim.html'));
});

test('the claim form asks only for name, email, phone and proof, and posts nowhere', () => {
  const claim = read('claim.html');
  const fields = [...claim.matchAll(/<input[^>]*\bname="([^"]+)"/g)].map(m => m[1]).sort();
  assert.deepStrictEqual(fields, ['email', 'listing', 'name', 'phone', 'proof', 'where']);
  assert.ok(!/<form[^>]*\baction=/.test(claim), 'no form action');
  assert.ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|localStorage\.setItem\('(?!usdm_cookie)/.test(claim.replace(/<script src[^>]*><\/script>/g, '')), 'no network call or storage of the claim');
  assert.match(claim, /never shown on the site/);
});

test('analytics events carry no id, name or contact', () => {
  for (const f of ['claim.html', 'assets/claim.js']) {
    const calls = [...read(f).matchAll(/(?:gtag\('event',\s*|count\()'(claim_[a-z_]+)'\s*,?\s*([^)]*)\)/g)];
    assert.ok(calls.length, f);
    for (const [, name, args] of calls) {
      assert.ok(/^claim_(click|form_submit|pay_click)$/.test(name), name);
      assert.ok(!/email|phone|proof|\.id\b|name\b|where/.test(args), `${f} ${name} sends ${args}`);
    }
  }
  assert.match(read('assets/claim.js'), /claim\.html#id=/, 'listing id rides in the fragment, which analytics does not record');
});

test('the claim page claims nothing the site does not do', () => {
  const claim = read('claim.html');
  assert.ok(!/limited time|only \d+ (spots|left)|act now|hurry|guarantee|today only|spots? left/i.test(claim));
  assert.match(read('assets/udm.js'), /var PARTNER_MILES = 150;/, 'the 150 miles on the claim page is the sort rule');
  assert.ok(claim.includes('within 150 miles'));
});

test('every state page card that is not a verified partner carries its listing id for the claim link', () => {
  const pages = htmlFiles('states').filter(isListPage);
  assert.ok(pages.length > 50);
  for (const f of pages) {
    const s = read(f);
    assert.ok(s.includes('<script src="../assets/claim.js" defer></script>'), f);
    const cards = s.split('<div class="lcard').slice(1);
    for (const c of cards) {
      const id = (c.match(/<a class="more" href="\.\.\/pilot\.html\?id=([^"]+)">/) || [])[1];
      assert.ok(id && ids.has(decodeURIComponent(id)), `${f}: card without a stored id`);
    }
  }
});

test('every model page operator row carries its id, or a name, city and state that find exactly the listing', () => {
  const pages = htmlFiles('models').filter(f => !f.endsWith('index.html'));
  assert.ok(pages.length > 30);
  const unescape = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  let unlinked = 0;
  for (const f of pages) {
    const s = read(f);
    assert.ok(s.includes('<table class="mtable ops" id="mtable">') && s.includes('<script src="../assets/claim.js" defer></script>'), f);
    for (const tr of s.split('<tbody>')[1].split('</tbody>')[0].trim().split('\n')) {
      const link = tr.match(/^<tr><td><a href="\.\.\/pilot\.html\?id=([^"]+)">/);
      if (link) { assert.ok(ids.has(decodeURIComponent(link[1])), `${f}: ${link[1]}`); continue; }
      const [, name, city, st] = tr.match(/^<tr><td>(.*?)<td>(.*?)<td>(.*?)<td>/);
      const hit = live.filter(r => r.name === unescape(name) && (r.city || '') === unescape(city) && r.st === st);
      assert.ok(hit.length >= 1, `${f}: ${name}, ${city}, ${st} finds no listing`);
      unlinked++;
    }
  }
  assert.ok(unlinked > 0, 'the big model pages list rows without links, and those rows are covered');
});

test('directory cards, map popups and the profile page build the claim link from the listing id', () => {
  const dir = read('directory.html'), map = read('index.html'), pilot = read('pilot.html');
  for (const [f, s] of [['directory.html', dir], ['index.html', map]]) {
    assert.ok(s.includes('<script src="assets/claim.js" defer></script>'), f);
    assert.ok(!/href="verify\.html"[^>]*>Add your contact details/.test(s), `${f}: the no-contact prompt goes to the claim page`);
  }
  assert.equal((dir.match(/UDMClaim\.link\(UDMClaim\.href\(p\.id, ''\), 'directory'/g) || []).length, 2);
  assert.equal((map.match(/UDMClaim\.link\(UDMClaim\.href\(p\.id,''\),'map'/g) || []).length, 2);
  assert.ok(pilot.includes('<script src="assets/claim.js"></script>') && pilot.includes("UDMClaim.line(UDMClaim.href(p.id,''),'profile')"));
});

test('claim.js builds fragment links and adds one to each non-verified card and each operator row', () => {
  // A small stand-in for the DOM, enough for claim.js.
  const el = (attrs = {}) => ({ attrs, html: [], getAttribute: k => attrs[k], insertAdjacentHTML(pos, h) { this.html.push(h); }, querySelector: () => null });
  const more = el({ href: '../pilot.html?id=sky-ag-ames-ia-2' });
  more.parentNode = { querySelector: () => null };
  const cell = t => Object.assign(el(), { textContent: t });
  const linkedCell = Object.assign(cell('Sky Ag'), { querySelector: s => s === 'a' ? el({ href: '../pilot.html?id=sky-ag-ames-ia' }) : null });
  const rowLinked = { cells: [linkedCell, cell('Ames'), cell('IA'), cell('2')] };
  const rowPlain = { cells: [cell('A & B Ag'), cell(''), cell('IA'), cell('')] };
  const doc = {
    currentScript: { src: 'https://usdronemap.com/assets/claim.js' }, readyState: 'complete', addEventListener() {},
    querySelectorAll: s => s === '.lcard:not(.v) > a.more' ? [more] : s === 'table.ops tbody tr' ? [rowLinked, rowPlain] : []
  };
  const win = {};
  vm.runInNewContext(read('assets/claim.js'), { document: doc, window: win });
  assert.deepStrictEqual(more.html, ['<span class="claim-line">Is this your business? <a class="claim-link" data-claim="state" href="https://usdronemap.com/claim.html#id=sky-ag-ames-ia-2">Claim it</a></span>']);
  assert.match(linkedCell.html[0], /href="https:\/\/usdronemap\.com\/claim\.html#id=sky-ag-ames-ia">Claim<\/a>$/);
  assert.match(rowPlain.cells[0].html[0], /href="https:\/\/usdronemap\.com\/claim\.html#n=A%20%26%20B%20Ag&amp;c=&amp;s=IA">Claim<\/a>$/);
  assert.equal(win.UDMClaim.href('x-y', ''), 'claim.html#id=x-y');
});

test('verified partners get no claim link on state pages', () => {
  const v = live.filter(r => R.status(r, today) === 'verified');
  assert.ok(v.length >= 1);
  const js = read('assets/claim.js');
  assert.ok(js.includes(".lcard:not(.v) > a.more"));
  for (const r of v) {
    const f = htmlFiles('states').find(x => read(x).includes(`pilot.html?id=${encodeURIComponent(r.id)}"`) && isListPage(x));
    if (!f) continue;
    const card = read(f).split('<div class="lcard').find(c => c.includes(`pilot.html?id=${encodeURIComponent(r.id)}"`));
    assert.ok(card.startsWith(' v"'), `${r.id} card is marked verified`);
  }
});

test('pages with claim links stay under 150 KB', () => {
  for (const f of [...htmlFiles('states'), ...htmlFiles('models'), 'claim.html', 'pilot.html', 'directory.html', 'index.html']) {
    assert.ok(fs.statSync(path.join(ROOT, f)).size < 150000, `${f} is ${fs.statSync(path.join(ROOT, f)).size} bytes`);
  }
});

test('verify.html: the FAQ markup for search engines says what the visible FAQ says', () => {
  const s = read('verify.html');
  const ld = JSON.parse(s.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@type":"FAQPage".*?)<\/script>/)[1]);
  const visible = {};
  for (const m of s.matchAll(/<button class="faq-question">([^<]+)<svg[\s\S]*?<div class="faq-answer">([^<]+)<\/div>/g)) visible[m[1].trim()] = m[2].trim();
  const appear = ld.mainEntity.find(q => q.name === 'When will my listing appear?');
  assert.ok(appear.acceptedAnswer.text.startsWith('Usually within a day'), appear.acceptedAnswer.text);
  assert.equal(appear.acceptedAnswer.text, visible['When will my listing appear?']);
  assert.ok(!/Immediately/.test(s));
});

test('verified-partners.html makes no claim the verification step cannot back', () => {
  const s = read('verified-partners.html');
  assert.ok(!/We confirm an active Part 107|reached every partner|independently (verified|confirmed)|friends and family|Part 107 confirmed|top of every directory search/i.test(s));
  assert.ok(s.includes('We check the FAA registration or Part 107 number you send'));
});

test('pages whose address carries a listing id keep it out of analytics', () => {
  for (const f of ['pilot.html', 'claim.html']) {
    const s = read(f);
    assert.ok(s.includes("gtag('config','G-WX7S46H7W1',{page_location:location.origin+location.pathname})"), `${f}: page_location without the query`);
    assert.ok(s.includes('<meta name="referrer" content="strict-origin">'), `${f}: links out send only the site`);
    assert.equal((s.match(/gtag\('config'/g) || []).length, 1, f);
  }
  // Old ?id= profile links keep working: the profile page still reads the id from the query.
  assert.ok(read('pilot.html').includes("new URLSearchParams(location.search).get('id')"));
});
