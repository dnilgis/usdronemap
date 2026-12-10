#!/usr/bin/env node
'use strict';
// Build the state pages, the state service pages, redirect stubs for retired URLs, and sitemap.xml
// from _store/listings.json. Counts on every page are computed here, in the HTML, from the same data.
// A state service page is built only when the state has at least MIN_SERVICE listings for that service and the
// service is under 90% of the state's listings (otherwise it would repeat the state page).
const fs = require('fs');
const path = require('path');
const N = require('./lib/norm');
const R = require('./lib/records');
const M = require('./lib/models');
const { modelTable } = require('./build-data');

const ROOT = path.join(__dirname, '..');
const BASE = 'https://usdronemap.com';
const GA = 'G-WX7S46H7W1';
const MIN_SERVICE = 3;
const wantsPage = (n, total) => n >= MIN_SERVICE && n < total * 0.9;
// A drone model gets its own page at models/<key>.html once this many operators fly it (assets/udm.js MODEL_PAGE_MIN).
const MODEL_PAGE_MIN = 3;
// Model pages stay under the page budget: past this size the operator names are listed without profile links.
const MODEL_PAGE_LINK_LIMIT = 140000;
const STATIC_LASTMOD = '2026-12-10'; // last edit of the hand-written pages; bump when they change
// Service pages per state. Game recovery merged into deer recovery: one page, one set of pilots.
const PAGE_SERVICES = [
  { key: 'ag', slug: 'agriculture', title: 'Drone Crop Spraying', noun: 'drone spray operators', guide: '../ag-spraying.html', guideText: 'How to hire a drone sprayer' },
  { key: 'deer', slug: 'deer-recovery', title: 'Drone Deer Recovery', noun: 'thermal drone deer and game recovery pilots', guide: '../is-drone-deer-recovery-legal.html', guideText: 'Is drone deer recovery legal in your state?' },
  { key: 'pet', slug: 'pet-recovery', title: 'Lost Pet Drone Search', noun: 'thermal drone lost pet search pilots', guide: '../pet-recovery.html', guideText: 'How a drone pet search works' }
];
const ROOT_PAGES = ['', 'directory.html', 'models/', 'ag-spraying.html', 'deer-recovery.html', 'game-recovery.html', 'pet-recovery.html', 'drone-deer-recovery-cost.html', 'is-drone-deer-recovery-legal.html', 'verified-partners.html', 'verify.html', 'about.html', 'states/'];

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stateSlug = st => N.slugify(N.STATES[st]);
const niceDate = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const STATUS_LABEL = { verified: 'Verified partner', faa: 'FAA registered', listed: 'Listed', unverified: 'Unverified' };
const STATUS_CODE = { verified: 'v', faa: 'f', listed: 'l', unverified: 'u' };

// claim: the page lists operators, so it loads assets/claim.js, which adds the "Claim it" link to each card or row.
// bare: the page address carries a listing id (pilot.html?id=), so analytics gets the address without the query and
// links out of the page send only the site as referrer. The id never reaches analytics.
function shell({ title, description, canonical, jsonld, body, depth = 1, head = '', claim = false, bare = false }) {
  const up = '../'.repeat(depth);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<script async src="https://www.googletagmanager.com/gtag/js?id=${GA}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{'analytics_storage':'denied'});gtag('js',new Date());gtag('config','${GA}'${bare ? ",{page_location:location.origin+location.pathname}" : ''});</script>${bare ? '\n<meta name="referrer" content="strict-origin">' : ''}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><circle cx='16' cy='16' r='14' fill='%23f97316'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${up}assets/state.css">
${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n')}
${head}</head>
<body>
<a href="#main" class="skip-link">Skip to main content</a>
<header><div class="header-inner"><a href="${up}index.html" class="logo">US<span>Drone</span>Map</a><nav><a href="${up}index.html">Map</a><a href="${up}directory.html">Directory</a><a href="${up}ag-spraying.html">Ag Spraying</a><a href="${up}deer-recovery.html">Deer Recovery</a><a href="${up}verify.html" class="nav-cta">Get Verified</a></nav><button class="nav-toggle" id="navToggle" aria-label="Menu" aria-expanded="false" aria-controls="navMobile"><svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/></svg></button></div></header>
<nav class="nav-mobile" id="navMobile" aria-label="Menu"><a href="${up}index.html">Map</a><a href="${up}directory.html">Directory</a><a href="${up}ag-spraying.html">Ag Spraying</a><a href="${up}deer-recovery.html">Deer Recovery</a><a href="${up}pet-recovery.html">Pet Recovery</a><a href="${up}models/">Drone models</a><a href="${up}about.html">About the data</a><a href="${up}verify.html" class="nav-cta">Get Verified</a></nav>
${body}
<div class="faa-disclaimer">Listings come from the FAA aircraft registry and public drone directories. Check Part 107 and Part 137 certificates before you hire. <a href="${up}about.html">About the data</a></div>
<footer><div class="footer-inner"><div>&copy; 2026 US Drone Map. Sister site of <a href="https://agsist.com">AGSIST</a>.</div><div class="footer-links"><a href="${up}models/">Drone models</a><a href="${up}privacy.html">Privacy</a><a href="${up}terms.html">Terms</a><a href="${up}cookie-policy.html">Cookies</a><a href="mailto:contact@usdronemap.com">Contact</a></div></div></footer>
<div class="cookie-consent" id="cookieConsent"><div class="cookie-consent-inner"><p>We use cookies to improve your experience. <a href="${up}cookie-policy.html">Learn more</a></p><div class="cookie-consent-buttons"><button class="ccbtn btn-decline" id="cookieDecline">Decline</button><button class="ccbtn btn-accept" id="cookieAccept">Accept</button></div></div></div>
<script>
(function(){var K='usdm_cookie_consent';function get(){try{var d=JSON.parse(localStorage.getItem(K));return d&&d.version==='1'?d.accepted:null}catch(e){return null}}
function set(a){try{localStorage.setItem(K,JSON.stringify({accepted:a,version:'1',timestamp:new Date().toISOString()}))}catch(e){}if(a&&window.gtag)gtag('consent','update',{analytics_storage:'granted'});document.getElementById('cookieConsent').classList.remove('show')}
var c=get();if(c===null)document.getElementById('cookieConsent').classList.add('show');else if(c&&window.gtag)gtag('consent','update',{analytics_storage:'granted'});
document.getElementById('cookieAccept').onclick=function(){set(true)};document.getElementById('cookieDecline').onclick=function(){set(false)};
var t=document.getElementById('navToggle'),m=document.getElementById('navMobile');t.onclick=function(){var o=m.classList.toggle('open');t.setAttribute('aria-expanded',o)};})();
</script>
${claim ? `<script src="${up}assets/claim.js" defer></script>\n` : ''}</body>
</html>
`;
}

// Model links for a card: the model page when there is one, else the directory filtered to the model.
function modelHref(m, up, pages) {
  return pages.has(m.key) ? `${up}models/${m.key}.html` : `${up}directory.html?model=${encodeURIComponent(m.key)}`;
}
function card(r, today, up, ctx) {
  const s = R.status(r, today);
  const contact = [
    r.phone ? `<a href="tel:${r.phone.replace(/[^0-9]/g, '')}">${esc(r.phone)}</a>` : '',
    r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : '',
    r.web ? `<a href="${esc(/^https?:/.test(r.web) ? r.web : 'https://' + r.web)}" rel="noopener nofollow">${esc(r.web.replace(/^www\./, ''))}</a>` : ''
  ].filter(Boolean).join('');
  return `<div class="lcard${s === 'verified' ? ' v' : ''}"><h3>${esc(r.name)}<span class="st s-${STATUS_CODE[s]}">${s === 'verified' ? '&#11088; ' : ''}${STATUS_LABEL[s]}</span></h3>`
    + `<div class="where">${esc(r.city || 'City not listed')}, ${r.st}</div>`
    + `<div class="tags">${r.svc.map(k => `<span>${esc(N.SERVICES[k])}</span>`).join('')}${drones(r, up, ctx)}</div>`
    + (contact ? `<div class="contact">${contact}</div>` : '')
    + `<a class="more" href="${up}pilot.html?id=${encodeURIComponent(r.id)}">Profile</a></div>`;
}
function drones(r, up, ctx) {
  const ms = ctx && ctx.models.get(r) || [];
  if (ms.length) return ms.map(m => `<a href="${modelHref(m, up, ctx.pages)}">${esc(m.name)}${m.n ? ` (${m.n})` : ''}</a>`).join('');
  return r.makers.length ? `<span>${esc(r.makers.join(', '))}${r.fleet ? ` (${r.fleet})` : ''}</span>` : '';
}
// LocalBusiness only for a business that listed itself with a public contact; never for a registry-only row or a person.
function localBusiness(r) {
  if (r.kind !== 'business' || !(r.phone || r.web || r.email)) return null;
  const o = { '@type': 'LocalBusiness', name: r.name, address: { '@type': 'PostalAddress', addressRegion: r.st, addressCountry: 'US' } };
  if (r.city) o.address.addressLocality = r.city;
  if (r.phone) o.telephone = r.phone;
  if (r.web) o.url = /^https?:/.test(r.web) ? r.web : 'https://' + r.web;
  return o;
}
function sortForPage(rows, today) {
  const rank = { verified: 0, listed: 1, faa: 2, unverified: 3 };
  return rows.slice().sort((a, b) => (rank[R.status(a, today)] - rank[R.status(b, today)]) || (!!(b.phone || b.web) - !!(a.phone || a.web)) || R.compareNames(a.name, b.name));
}

function statePage(st, rows, today, svcCounts, ctx) {
  const name = N.STATES[st], slug = stateSlug(st), url = `${BASE}/states/${slug}.html`;
  const withContact = rows.filter(r => r.phone || r.email || r.web).length;
  const sorted = sortForPage(rows, today);
  const svcLinks = PAGE_SERVICES.filter(s => wantsPage(svcCounts[s.key], rows.length)).map(s => `<a href="${slug}-${s.slug}.html">${s.title} (${svcCounts[s.key]})</a>`).join('');
  const lb = sorted.map(localBusiness).filter(Boolean).slice(0, 100);
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE}/` }, { '@type': 'ListItem', position: 2, name: 'States', item: `${BASE}/states/` }, { '@type': 'ListItem', position: 3, name, item: url }] }];
  if (lb.length) jsonld.push({ '@context': 'https://schema.org', '@type': 'ItemList', name: `Drone operators in ${name}`, itemListElement: lb.map((b, i) => ({ '@type': 'ListItem', position: i + 1, item: b })) });
  const body = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a><span>&rsaquo;</span><a href="index.html">States</a><span>&rsaquo;</span><strong>${name}</strong></nav>
<main id="main">
<section class="hero"><div class="hero-inner"><h1>Drone Operators in ${name}</h1><p>${rows.length.toLocaleString()} drone spray, deer recovery and pet search operators in ${name}. Data updated ${niceDate(today)}.</p><div class="hero-buttons"><a href="../directory.html?state=${st}" class="btn btn-primary">Search ${name}</a><a href="../index.html?state=${st}" class="btn btn-secondary">View on map</a></div></div></section>
<section class="stats-section"><div class="section-inner"><div class="stats-grid three"><div class="stat-item"><div class="stat-num">${rows.length.toLocaleString()}</div><div class="stat-label">Operators</div></div><div class="stat-item"><div class="stat-num">${(svcCounts.ag || 0).toLocaleString()}</div><div class="stat-label">Ag spraying</div></div><div class="stat-item"><div class="stat-num">${withContact.toLocaleString()}</div><div class="stat-label">With public contact</div></div></div></div></section>
<section><div class="section-inner"><h2>All operators in ${name}</h2>${svcLinks ? `<div class="svc-links">${svcLinks}</div>` : ''}<p class="note">Listed partners and businesses with a public contact come first. "FAA registered" means the name owns a spray drone on the FAA aircraft registry; it does not by itself mean they take outside work.</p><div class="listings">${sorted.map(r => card(r, today, '../', ctx)).join('')}</div></div></section>
<section><div class="section-inner"><div class="cta-section"><h2>Fly in ${name}?</h2><p>Add your phone, website and services to your listing.</p><a href="../verify.html" class="btn btn-primary">Update your listing</a></div></div></section>
</main>`;
  return shell({ title: `${name} Drone Operators: Spraying, Deer Recovery, Pet Search | US Drone Map`, description: `${rows.length} drone operators in ${name}: crop spraying, thermal deer recovery and lost pet search. From the FAA aircraft registry and public directories, updated ${niceDate(today)}.`, canonical: url, jsonld, body, claim: true });
}

function servicePage(st, svc, rows, today, ctx) {
  const name = N.STATES[st], slug = stateSlug(st), url = `${BASE}/states/${slug}-${svc.slug}.html`;
  const sorted = sortForPage(rows, today);
  const withContact = rows.filter(r => r.phone || r.email || r.web).length;
  const lb = sorted.map(localBusiness).filter(Boolean).slice(0, 100);
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE}/` }, { '@type': 'ListItem', position: 2, name, item: `${BASE}/states/${slug}.html` }, { '@type': 'ListItem', position: 3, name: svc.title, item: url }] }];
  if (lb.length) jsonld.push({ '@context': 'https://schema.org', '@type': 'ItemList', name: `${svc.title} in ${name}`, itemListElement: lb.map((b, i) => ({ '@type': 'ListItem', position: i + 1, item: b })) });
  const body = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a><span>&rsaquo;</span><a href="${slug}.html">${name}</a><span>&rsaquo;</span><strong>${svc.title}</strong></nav>
<main id="main">
<section class="hero"><div class="hero-inner"><h1>${svc.title} in ${name}</h1><p>${rows.length.toLocaleString()} ${svc.noun} in ${name}, ${withContact.toLocaleString()} with a public phone, email or website. Data updated ${niceDate(today)}.</p><div class="hero-buttons"><a href="../directory.html?state=${st}&amp;service=${svc.key === 'ag' ? 'a' : svc.key === 'deer' ? 'd' : 'p'}" class="btn btn-primary">Search and sort by distance</a><a href="${svc.guide}" class="btn btn-secondary">${svc.guideText}</a></div></div></section>
<section><div class="section-inner"><div class="listings">${sorted.map(r => card(r, today, '../', ctx)).join('')}</div><p class="note"><a href="${slug}.html">All ${name} operators</a></p></div></section>
</main>`;
  return shell({ title: `${svc.title} in ${name}: ${rows.length} Operators | US Drone Map`, description: `${rows.length} ${svc.noun} in ${name}, with contact details where the business lists them. Updated ${niceDate(today)}.`, canonical: url, jsonld, body, claim: true });
}

function aircraftText(m) {
  if (!m.aircraft) return 'The FAA registry count for this model is not on file';
  return `${m.unknown ? 'At least ' : ''}${m.aircraft.toLocaleString()} aircraft on the FAA registry`;
}
const SORT_JS = `<script>
(function(){var t=document.getElementById('mtable');if(!t)return;var b=t.tBodies[0],dir={};
function key(r,c){var v=r.cells[c].textContent.trim();return c===3?(+v||0):v.toLowerCase()}
t.tHead.addEventListener('click',function(e){var h=e.target.closest('button');if(!h)return;var c=+h.dataset.c,d=dir[c]=-(dir[c]||(c===3?1:-1));
var rows=[].slice.call(b.rows);rows.sort(function(x,y){var a=key(x,c),z=key(y,c);if(a===z){a=key(x,2)+key(x,1)+key(x,0);z=key(y,2)+key(y,1)+key(y,0)}if(a==='')return 1;if(z==='')return -1;return a<z?-d:a>z?d:0});
rows.forEach(function(r){b.appendChild(r)});[].forEach.call(t.tHead.querySelectorAll('th'),function(th,i){th.setAttribute('aria-sort',i===c?(d>0?'ascending':'descending'):'none')})});})();
</script>`;

function modelPage(m, rows, today) {
  const url = `${BASE}/models/${m.key}.html`;
  rows = rows.slice().sort((a, b) => a.r.st.localeCompare(b.r.st) || (!a.r.city - !b.r.city) || a.r.city.localeCompare(b.r.city) || R.compareNames(a.r.name, b.r.name));
  const byState = {};
  for (const x of rows) byState[x.r.st] = (byState[x.r.st] || 0) + 1;
  const states = Object.keys(byState).sort((a, b) => byState[b] - byState[a] || a.localeCompare(b));
  const withContact = rows.filter(x => x.r.phone || x.r.email || x.r.web).length;
  const table = links => rows.map(x => `<tr><td>${links ? `<a href="../pilot.html?id=${encodeURIComponent(x.r.id)}">${esc(x.r.name)}</a>` : esc(x.r.name)}<td>${esc(x.r.city)}<td>${x.r.st}<td>${x.n || ''}`).join('\n');
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE}/` }, { '@type': 'ListItem', position: 2, name: 'Drone models', item: `${BASE}/models/` }, { '@type': 'ListItem', position: 3, name: m.name, item: url }] }];
  const build = links => {
    const body = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a><span>&rsaquo;</span><a href="index.html">Drone models</a><span>&rsaquo;</span><strong>${esc(m.name)}</strong></nav>
<main id="main">
<section class="hero"><div class="hero-inner"><h1>${esc(m.name)} Operators</h1><p>${m.ops.toLocaleString()} operators in ${states.length} state${states.length === 1 ? '' : 's'} fly the ${esc(m.name)}. ${aircraftText(m)}. Data updated ${niceDate(today)}.</p><div class="hero-buttons"><a href="../directory.html?model=${encodeURIComponent(m.key)}" class="btn btn-primary">Search and sort by distance</a><a href="index.html" class="btn btn-secondary">All drone models</a></div></div></section>
<section class="stats-section"><div class="section-inner"><div class="stats-grid three"><div class="stat-item"><div class="stat-num">${m.ops.toLocaleString()}</div><div class="stat-label">Operators</div></div><div class="stat-item"><div class="stat-num">${m.aircraft ? m.aircraft.toLocaleString() + (m.unknown ? '+' : '') : 'n/a'}</div><div class="stat-label">Aircraft on the FAA registry</div></div><div class="stat-item"><div class="stat-num">${withContact.toLocaleString()}</div><div class="stat-label">With public contact</div></div></div></div></section>
<section><div class="section-inner"><h2>By state</h2><div class="chips">${states.map(st => `<a href="../directory.html?model=${encodeURIComponent(m.key)}&amp;state=${st}">${N.STATES[st] || st} <span>${byState[st]}</span></a>`).join('')}</div>
<h2 style="margin-top:32px">Every ${esc(m.name)} operator</h2><p class="note">Sorted by state, then city. Tap a column to sort. Aircraft is the number of this model the operator has on the FAA registry; blank means the count is not on file. Registry owners are listed by the name on the registration, which shows equipment, not that they take outside work.</p>
<div class="mtable-wrap"><table class="mtable ops" id="mtable"><thead><tr><th aria-sort="none"><button type="button" data-c="0">Operator</button></th><th aria-sort="none"><button type="button" data-c="1">City</button></th><th aria-sort="ascending"><button type="button" data-c="2">State</button></th><th aria-sort="none"><button type="button" data-c="3">Aircraft</button></th></tr></thead><tbody>
${table(links)}
</tbody></table></div></div></section>
</main>
${SORT_JS}`;
    return shell({ title: `${m.name} Operators: ${m.ops} in ${states.length} States | US Drone Map`, description: `${m.ops} drone operators fly the ${m.name}, listed by state and city. ${aircraftText(m)}. Updated ${niceDate(today)}.`, canonical: url, jsonld, body, claim: true });
  };
  const withLinks = build(true);
  return Buffer.byteLength(withLinks) <= MODEL_PAGE_LINK_LIMIT ? withLinks : build(false);
}

function modelsIndex(all, today) {
  const total = all.reduce((n, m) => n + m.ops, 0);
  const row = m => `<tr><td><a href="${m.page ? `${m.key}.html` : `../directory.html?model=${encodeURIComponent(m.key)}`}">${esc(m.name)}</a><td>${m.ops}<td>${m.aircraft ? m.aircraft.toLocaleString() + (m.unknown ? '+' : '') : ''}`;
  const body = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a><span>&rsaquo;</span><strong>Drone models</strong></nav>
<main id="main"><section class="hero"><div class="hero-inner"><h1>Spray Drone Models</h1><p>${all.length} drone models flown by US operators, from the FAA aircraft registry and public directories. Pick a model to see every operator who flies it, by state and city. Data updated ${niceDate(today)}.</p></div></section>
<section><div class="section-inner"><p class="note">Operators counts each business or registrant once per model. Aircraft is the total on the FAA registry; a + means some operators' counts are not on file. One name per model: T100, Agras T100 and DJI T100 are all DJI Agras T100.</p>
<div class="mtable-wrap"><table class="mtable" id="mtable"><thead><tr><th aria-sort="none"><button type="button" data-c="0">Model</button></th><th aria-sort="descending"><button type="button" data-c="1">Operators</button></th><th aria-sort="none"><button type="button" data-c="2">Aircraft</button></th></tr></thead><tbody>
${all.map(row).join('\n')}
</tbody></table></div></div></section></main>
<script>
(function(){var t=document.getElementById('mtable'),b=t.tBodies[0],dir={};
function key(r,c){var v=r.cells[c].textContent.trim();return c>0?(parseInt(v.replace(/,/g,''),10)||0):v.toLowerCase()}
t.tHead.addEventListener('click',function(e){var h=e.target.closest('button');if(!h)return;var c=+h.dataset.c,d=dir[c]=-(dir[c]||(c>0?1:-1));
var rows=[].slice.call(b.rows);rows.sort(function(x,y){var a=key(x,c),z=key(y,c);return a<z?-d:a>z?d:0});rows.forEach(function(r){b.appendChild(r)});
[].forEach.call(t.tHead.querySelectorAll('th'),function(th,i){th.setAttribute('aria-sort',i===c?(d>0?'ascending':'descending'):'none')})});})();
</script>`;
  return shell({ title: 'Spray Drone Models: Who Flies Each One | US Drone Map', description: `${all.length} drone models flown by ${total.toLocaleString()} US operator listings. See every DJI Agras, XAG, Hylio, EAVision and Talos operator by state and city.`, canonical: `${BASE}/models/`, jsonld: [], body });
}

// Every model with operator and aircraft counts, the same numbers as UDM.models in the browser.
function modelStats(listings) {
  const t = modelTable(listings), stats = new Map(), byRow = new Map(), members = new Map();
  listings.forEach((r, i) => {
    byRow.set(r, t.perRow[i]);
    for (const m of t.perRow[i]) {
      const e = stats.get(m.key) || { key: m.key, name: m.name, maker: m.maker, ops: 0, aircraft: 0, unknown: 0 };
      e.ops++; if (m.n) e.aircraft += m.n; else e.unknown++;
      stats.set(m.key, e);
      (members.get(m.key) || members.set(m.key, []).get(m.key)).push({ r, n: m.n });
    }
  });
  const all = [...stats.values()].sort((a, b) => b.ops - a.ops || a.name.localeCompare(b.name));
  all.forEach(m => { m.page = m.ops >= MODEL_PAGE_MIN; });
  return { all, byRow, members, pages: new Set(all.filter(m => m.page).map(m => m.key)) };
}

function redirectStub(target) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Moved</title><meta name="robots" content="noindex, follow"><link rel="canonical" href="${BASE}/states/${target}"><meta http-equiv="refresh" content="0; url=${target}"></head><body><p>This page moved to <a href="${target}">${target}</a>.</p></body></html>\n`;
}

function indexPage(byState, today) {
  const list = Object.keys(byState).sort((a, b) => N.STATES[a].localeCompare(N.STATES[b]));
  const total = list.reduce((n, st) => n + byState[st].length, 0);
  const body = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Home</a><span>&rsaquo;</span><strong>States</strong></nav>
<main id="main"><section class="hero"><div class="hero-inner"><h1>Drone Operators by State</h1><p>${total.toLocaleString()} operators in ${list.length} states and territories. Data updated ${niceDate(today)}.</p></div></section>
<section><div class="section-inner"><div class="state-index">${list.map(st => `<a href="${stateSlug(st)}.html">${N.STATES[st]} <span>${byState[st].length}</span></a>`).join('')}</div></div></section></main>`;
  return shell({ title: 'Drone Operators by State | US Drone Map', description: `Find drone spray, deer recovery and pet search operators in every state. ${total} listings, updated ${niceDate(today)}.`, canonical: `${BASE}/states/`, jsonld: [], body });
}

function aboutPage(listings, meta, today) {
  const c = meta.counts || { byStatus: {}, byService: {} };
  const ex = fs.existsSync(path.join(ROOT, '_store', 'excluded.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, '_store', 'excluded.json'), 'utf8')).rows : [];
  const reasons = {};
  for (const e of ex) reasons[e.reason] = (reasons[e.reason] || 0) + 1;
  const dirs = Object.entries(meta.directories || {}).filter(([, v]) => v && v.count);
  const n = x => (x || 0).toLocaleString();
  const body = `<main id="main"><section class="hero"><div class="hero-inner"><h1>About the data</h1><p>Where every listing comes from, how it is checked, and how to fix yours. Data updated ${niceDate(today)}.</p></div></section>
<section><div class="section-inner" style="max-width:820px">
<h2 style="text-align:left">What is on the map</h2>
<p>${n(listings.length)} drone operators: ${n(c.byService.ag)} offer or are equipped for crop spraying, ${n(c.byService.deer)} do thermal deer and game recovery and ${n(c.byService.pet)} search for lost pets. ${n(c.plotted)} have a known city and are on the map. The rest appear in the directory and state pages without a pin.</p>
<h2 style="text-align:left;margin-top:32px">Sources</h2>
<ul style="margin:12px 0 0 20px;line-height:1.9">
<li><strong>FAA aircraft registry.</strong> Spray drones over 55 pounds must be N-registered. We read the FAA's public releasable aircraft file each month and list every registrant of a spray drone (DJI Agras, XAG, Hylio, EAVision, Talos and others) by name, city and state. We never publish a registrant's street address.${meta.faaFetched ? ` Last read ${niceDate(meta.faaFetched)}.` : ' The first monthly read has not run yet.'}</li>
<li><strong>Public drone directories.</strong> Deer recovery, pet search and spray applicator directories where pilots list themselves. We keep only facts: business name, city, state, services and the phone, website and email the listing shows.${dirs.length ? ' ' + dirs.map(([id, v]) => `${esc(v.site || id)}: ${n(v.count)}`).join(', ') + '.' : ''}</li>
<li><strong>Verified partners.</strong> Businesses that confirmed their own details with us.</li>
</ul>
<h2 style="text-align:left;margin-top:32px">What each label means</h2>
<ul style="margin:12px 0 0 20px;line-height:1.9">
<li><strong>Verified partner</strong> (${n(c.byStatus.verified)}): the business confirmed its details.</li>
<li><strong>FAA registered</strong> (${n(c.byStatus.faa)}): found on the FAA registry in the last 13 months as the owner of a spray drone. This shows equipment, not that they take outside work.</li>
<li><strong>Listed</strong> (${n(c.byStatus.listed)}): seen on a public drone directory in the last 13 months.</li>
<li><strong>Unverified</strong> (${n(c.byStatus.unverified)}): carried over from the May 2026 list and not yet confirmed by a current source. Unverified rows stay listed until a source confirms or a business asks to be removed.</li>
</ul>
<p style="margin-top:16px">Part 137: any drone operator who sprays for hire needs an FAA Part 137 agricultural aircraft operator certificate. The FAA does not publish a downloadable list of certificate holders, so we cannot mark anyone as Part 137 confirmed. Ask the operator for the certificate before you hire.</p>
<h2 style="text-align:left;margin-top:32px">What we took off</h2>
<p>${n(ex.length)} rows from the old list are not shown, each with its reason, kept in the site's source repository: ${Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([r, k]) => `${esc(r)} (${n(k)})`).join('; ')}.</p>
<h2 style="text-align:left;margin-top:32px">Fix or remove your listing</h2>
<p>Email <a href="mailto:contact@usdronemap.com">contact@usdronemap.com</a> with your business name, city and state. We correct or remove a listing on request, usually within a few days.</p>
</div></section></main>`;
  return shell({ title: 'About the Data | US Drone Map', description: 'Where US Drone Map listings come from: the FAA aircraft registry and public drone directories, refreshed monthly. What each label means and how to fix your listing.', canonical: `${BASE}/about.html`, jsonld: [], body, depth: 0 });
}

function pilotPage() {
  const body = `<main id="main"><section class="hero"><div class="hero-inner"><h1 id="pName">Drone operator</h1><p id="pWhere"></p></div></section>
<section><div class="section-inner" style="max-width:760px"><div class="lcard" id="pCard"><p>Loading...</p></div><p class="note"><a href="directory.html">Back to the directory</a></p></div></section></main>
<script src="assets/udm.js"></script>
<script src="assets/claim.js"></script>
<script>
(function(){var id=new URLSearchParams(location.search).get('id'),E=UDM.esc;
UDM.load().then(function(d){var p=d.rows.find(function(r){return r.id===id});var card=document.getElementById('pCard');
if(!p){card.innerHTML='<p>This listing was not found. It may have been merged or renamed.</p>';document.getElementById('pName').textContent='Listing not found';return}
var st=UDM.STATUS[p.status]||UDM.STATUS.u,fix='mailto:contact@usdronemap.com?subject='+encodeURIComponent('Listing: '+p.name);document.title=p.name+' | US Drone Map';
document.getElementById('pName').textContent=p.name;document.getElementById('pWhere').textContent=(p.city?p.city+', ':'')+(UDM.STATE_NAMES[p.st]||p.st);
var rows=[['Status',E(st.label)+'. '+E(st.note)],['Services',E(p.svc.map(function(s){return UDM.SVC[s]}).join(', '))]];
var pages={};UDM.models(d.rows).forEach(function(m){pages[m.key]=m.page});
if(p.makers.length)rows.push(['Drones',E(p.makers.join(', '))+(p.fleet?', '+p.fleet+' registered':'')]);
if(p.models.length)rows.push(['Models',p.models.map(function(m){return '<a href="'+E(UDM.modelUrl(m,'',pages[m.key]))+'">'+E(m.name)+'</a>'+(m.n?' ('+m.n+')':'')}).join(', ')]);
if(p.phone)rows.push(['Phone','<a href="'+UDM.telHref(p.phone)+'">'+E(p.phone)+'</a>']);
if(p.email)rows.push(['Email','<a href="mailto:'+E(p.email)+'">'+E(p.email)+'</a>']);
if(p.web)rows.push(['Website','<a href="'+E(UDM.webHref(p.web))+'" rel="noopener nofollow">'+E(p.web)+'</a>']);
rows.push(['Source',E(p.sources.join(', '))+(p.seen?', seen '+E(UDM.niceDate(p.seen)):'')]);
card.innerHTML='<table style="width:100%;border-collapse:collapse">'+rows.map(function(r){return '<tr><th style="text-align:left;padding:8px 12px 8px 0;vertical-align:top;color:#666;font-weight:600;white-space:nowrap">'+r[0]+'</th><td style="padding:8px 0">'+r[1]+'</td></tr>'}).join('')+'</table>'
+(p.lat!=null?'<p style="margin-top:12px"><a href="index.html?state='+p.st+'">See '+E(UDM.STATE_NAMES[p.st]||p.st)+' on the map</a></p>':'')
+'<p style="margin-top:12px;font-size:.85rem;color:#666">'+(p.status==='v'?'Is this your business? <a href="'+fix+'">Ask us to update or remove it</a>.':UDMClaim.line(UDMClaim.href(p.id,''),'profile')+' or <a href="'+fix+'">ask us to fix or remove it</a>.')+'</p>';
}).catch(function(){document.getElementById('pCard').innerHTML='<p>Could not load listings. Please refresh.</p>'});})();
</script>`;
  return shell({ title: 'Drone Operator Profile | US Drone Map', description: 'Drone operator profile on US Drone Map.', canonical: `${BASE}/directory.html`, jsonld: [], body, depth: 0, head: '<meta name="robots" content="noindex, follow">\n', bare: true });
}

// The Verified upgrade is the existing Stripe payment link on verify.html; claim.html reuses it and its price.
const VERIFY_STRIPE = 'https://buy.stripe.com/cNi28r8FVc616kb2WO1wY05';
const VERIFY_PRICE = '$149';
// claim.html: a business claims its listing. Self-serve: nothing is sent until the claimant sends the email from their
// own mail app, nothing is stored by the site, and analytics gets only that a claim was sent (no id, name or contact).
// The payment link carries a random claim code (client_reference_id), never the listing id or the claimant's email.
function claimPage() {
  const body = `<main id="main"><section class="hero"><div class="hero-inner"><div class="hero-badge">&#10003; Claim your listing</div><h1>Is this your business?</h1><p>Claim your US Drone Map listing to show your own phone, website and services, with the Verified partner badge.</p></div></section>
<section><div class="section-inner claim-wrap">
<div class="lcard" id="cListing"><p>Loading the listing...</p></div>
<div class="claim-grid">
<div class="lcard claim-what"><h2>What Verified gets you</h2>
<ul class="claim-list">
<li><strong>The Verified partner badge</strong> on your listing in the directory, on the map, on your state page and on your profile.</li>
<li><strong>Listed first.</strong> Verified partners sort to the top of your state page and the directory. When someone sorts by distance, partners within 150 miles come first.</li>
<li><strong>A gold pin</strong> on the map instead of a grey one.</li>
<li><strong>Your own details:</strong> the phone, website and services you give us, shown as you want them. Email us any change and we update it.</li>
</ul>
<p class="claim-price">${VERIFY_PRICE}<span>/year</span></p>
<p class="note">The same Verified plan as <a href="verify.html">Get Verified</a>. No commissions or booking fees. Cancel anytime. Verified does not promise calls or a place in Google results.</p>
</div>
<div class="lcard claim-form-card">
<h2><span class="claim-step">1</span> Tell us it is yours</h2>
<form id="claimForm" novalidate>
<input type="hidden" id="cId" name="listing">
<label for="cName">Business name</label><input id="cName" name="name" autocomplete="organization" required maxlength="120">
<div id="cWhereRow" hidden><label for="cWhere">City and state of your listing</label><input id="cWhere" name="where" maxlength="80"></div>
<label for="cEmail">Contact email</label><input id="cEmail" name="email" type="email" autocomplete="email" required maxlength="160">
<p class="hint">Only for us to reach you about this claim. It is never shown on the site unless you ask us to show it.</p>
<label for="cPhone">Phone to show on your listing <span class="opt">(optional)</span></label><input id="cPhone" name="phone" type="tel" autocomplete="tel" maxlength="40">
<label for="cProof">Proof: FAA registration (N-number) or Part 107 certificate number</label><input id="cProof" name="proof" required maxlength="80">
<p class="hint">We check it before we turn on Verified.</p>
<p class="claim-err" id="cErr" role="alert" hidden></p>
<button type="submit" class="btn btn-primary claim-btn">Send my claim</button>
<p class="hint">This opens your email app with the claim written out, addressed to contact@usdronemap.com. Nothing is sent until you press send there, and this site keeps no copy.</p>
</form>
<div id="cSent" hidden><p><strong>Your email app should be open with your claim.</strong> If it did not open, send this text to <a href="mailto:contact@usdronemap.com">contact@usdronemap.com</a>:</p><textarea id="cText" readonly rows="8"></textarea><button type="button" class="btn btn-secondary" id="cCopy">Copy the text</button></div>
<h2 class="claim-h2b"><span class="claim-step">2</span> Pay for Verified</h2>
<p>${VERIFY_PRICE} a year through Stripe, the same checkout as Get Verified. Use the same email at checkout so we can match your payment to your claim. Your claim code is <strong id="cCode">...</strong>.</p>
<a class="btn btn-primary claim-btn" id="cPay" href="${VERIFY_STRIPE}" rel="noopener">Pay ${VERIFY_PRICE}/year</a>
<p class="hint">We turn on Verified once your proof checks out and the payment has gone through.</p>
</div>
</div>
</div></section></main>
<style>
[hidden]{display:none!important}.claim-wrap{max-width:980px}.claim-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:20px}
.claim-wrap h2{font-size:1.15rem;font-weight:800;margin-bottom:12px;text-align:left}
.claim-list{list-style:none;padding:0}.claim-list li{padding:8px 0 8px 28px;position:relative;font-size:.93rem;color:#374151}
.claim-list li::before{content:'\\2713';position:absolute;left:0;top:9px;width:20px;height:20px;background:#dcfce7;color:#16a34a;border-radius:50%;font-size:.72rem;font-weight:800;display:flex;align-items:center;justify-content:center}
.claim-price{font-size:2.6rem;font-weight:800;margin:12px 0 4px;line-height:1}.claim-price span{font-size:1rem;color:#666;font-weight:500}
.claim-form-card label{display:block;font-size:.85rem;font-weight:600;margin:12px 0 4px}.claim-form-card .opt{font-weight:400;color:#888}
.claim-form-card input,.claim-form-card textarea{width:100%;padding:10px 12px;border:1px solid #d1d5db;border-radius:8px;font:inherit;font-size:16px;background:#fff}
.claim-form-card input:focus,.claim-form-card textarea:focus{outline:2px solid #f97316;border-color:#f97316}
.claim-form-card .hint{font-size:.78rem;color:#777;margin-top:6px}.claim-err{color:#b91c1c;font-size:.85rem;margin-top:10px}
.claim-btn{width:100%;margin-top:14px;justify-content:center;border:0;font:inherit;font-weight:700;cursor:pointer}
.claim-wrap .note{text-align:left;margin:12px 0 0}.claim-wrap .note a,.claim-form-card p a{color:#c2410c}
#cCopy{background:#f3f4f6;color:#1a1a1a;border:1px solid #e5e5e5;margin-top:10px;font:inherit;font-weight:600;cursor:pointer}.claim-h2b{margin-top:28px;padding-top:20px;border-top:1px solid #f0f0f0}
.claim-step{display:inline-flex;width:26px;height:26px;border-radius:50%;background:#f97316;color:#fff;font-size:.85rem;align-items:center;justify-content:center;margin-right:6px;vertical-align:2px}
#cSent{margin-top:12px;font-size:.9rem}#cSent textarea{margin:10px 0 0;font-size:.8rem}
@media(max-width:760px){.claim-grid{grid-template-columns:1fr}}
</style>
<script src="assets/udm.js"></script>
<script>
(function(){
var E=UDM.esc,$=function(i){return document.getElementById(i)},P=new URLSearchParams(location.hash.replace(/^#/,'')),row=null;
function count(n,o){if(typeof window.gtag==='function')window.gtag('event',n,o||{})}
// A random code joins the claim email to the Stripe payment. It is not tied to the listing in analytics.
var A='ABCDEFGHJKMNPQRSTVWXYZ23456789',code='C';try{var b=new Uint8Array(7);crypto.getRandomValues(b);for(var i=0;i<7;i++)code+=A[b[i]%A.length]}catch(e){code+=Date.now().toString(36).toUpperCase().slice(-7)}
$('cCode').textContent=code;$('cPay').href='${VERIFY_STRIPE}?client_reference_id='+code;
$('cPay').addEventListener('click',function(){count('claim_pay_click')});
function show(p){var box=$('cListing');row=p;
if(!p){$('cWhereRow').hidden=false;$('cWhere').required=true;box.innerHTML='<p><strong>Which listing?</strong> Find your business in the <a href="directory.html">directory</a> and tap "Claim it", or fill in the form with the city and state your listing shows.</p>';return}
var st=UDM.STATUS[p.status]||UDM.STATUS.u;$('cId').value=p.id;$('cName').value=p.name;
box.innerHTML='<p class="note" style="margin:0 0 4px">You are claiming</p><h3>'+E(p.name)+'<span class="st s-'+E(p.status)+'">'+E(st.label)+'</span></h3><div class="where">'+E((p.city?p.city+', ':'')+(UDM.STATE_NAMES[p.st]||p.st))+'</div><a class="more" href="'+E(UDM.profileUrl(p))+'">See the listing</a>';
if(p.status==='v'){box.innerHTML+='<p style="margin-top:10px">This listing is already a Verified partner. If it is your business and you did not set that up, email <a href="mailto:contact@usdronemap.com">contact@usdronemap.com</a>.</p>';document.querySelector('.claim-grid').hidden=true}}
UDM.load().then(function(d){var p=null,id=P.get('id');
if(id)p=d.rows.find(function(r){return r.id===id})||null;
else if(P.get('n')){var n=P.get('n'),c=P.get('c')||'',s=P.get('s');p=d.rows.find(function(r){return r.name===n&&r.city===c&&r.st===s})||null}
show(p)}).catch(function(){show(null)});
$('claimForm').addEventListener('submit',function(e){e.preventDefault();
var f={name:$('cName').value.trim(),email:$('cEmail').value.trim(),phone:$('cPhone').value.trim(),proof:$('cProof').value.trim(),where:$('cWhere').value.trim()},err=[];
if(!f.name)err.push('your business name');if(!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(f.email))err.push('a contact email');if(!f.proof)err.push('an FAA registration or Part 107 number');if(!row&&!f.where)err.push('the city and state');
if(err.length){$('cErr').textContent='Please add '+err.join(', ')+'.';$('cErr').hidden=false;return}$('cErr').hidden=true;
var lines=['Listing: '+(row?row.id+' (https://usdronemap.com/pilot.html?id='+encodeURIComponent(row.id)+')':'not picked; city and state: '+f.where),'Business name: '+f.name,'Contact email: '+f.email,'Phone to show: '+(f.phone||'(none)'),'Proof (FAA registration or Part 107 number): '+f.proof,'Claim code: '+code];
var text=lines.join('\\n');$('cText').value=text;$('cSent').hidden=false;
count('claim_form_submit',{has_listing:row?'yes':'no'});
location.href='mailto:contact@usdronemap.com?subject='+encodeURIComponent('Claim listing '+code+': '+f.name)+'&body='+encodeURIComponent(text);});
$('cCopy').addEventListener('click',function(){var t=$('cText');t.select();try{navigator.clipboard.writeText(t.value)}catch(e){try{document.execCommand('copy')}catch(x){}}this.textContent='Copied'});
})();
</script>`;
  return shell({ title: 'Claim Your Listing | US Drone Map', description: 'Claim your drone business listing on US Drone Map: show your own phone, website and services with the Verified partner badge.', canonical: `${BASE}/claim.html`, jsonld: [], body, depth: 0, head: '<meta name="robots" content="noindex, follow">\n', bare: true });
}

function main() {
  const store = JSON.parse(fs.readFileSync(path.join(ROOT, '_store', 'listings.json'), 'utf8'));
  const generated = store.generated, listings = store.listings.filter(r => !r.removed);
  const meta = fs.existsSync(path.join(ROOT, 'data', 'meta.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'meta.json'), 'utf8')) : {};
  const today = meta.updated || generated;
  const dir = path.join(ROOT, 'states');
  fs.mkdirSync(dir, { recursive: true });
  const byState = {};
  for (const r of listings) if (N.STATES[r.st]) (byState[r.st] = byState[r.st] || []).push(r);
  const built = new Set(), urls = [];
  const ms = modelStats(listings);
  const ctx = { models: ms.byRow, pages: ms.pages };
  const write = (f, html) => { fs.writeFileSync(path.join(dir, f), html); built.add(f); };
  for (const st of Object.keys(byState)) {
    const rows = byState[st], slug = stateSlug(st);
    const svcCounts = {};
    for (const s of PAGE_SERVICES) svcCounts[s.key] = rows.filter(r => r.svc.includes(s.key)).length;
    write(`${slug}.html`, statePage(st, rows, today, svcCounts, ctx));
    urls.push({ loc: `${BASE}/states/${slug}.html`, lastmod: today });
    for (const s of PAGE_SERVICES) {
      if (wantsPage(svcCounts[s.key], rows.length)) {
        write(`${slug}-${s.slug}.html`, servicePage(st, s, rows.filter(r => r.svc.includes(s.key)), today, ctx));
        urls.push({ loc: `${BASE}/states/${slug}-${s.slug}.html`, lastmod: today });
      }
    }
  }
  write('index.html', indexPage(byState, today));
  // Model pages: one per model with MODEL_PAGE_MIN or more operators; anything else in models/ is removed.
  const mdir = path.join(ROOT, 'models');
  fs.mkdirSync(mdir, { recursive: true });
  const mbuilt = new Set(['index.html']);
  fs.writeFileSync(path.join(mdir, 'index.html'), modelsIndex(ms.all, today));
  for (const m of ms.all.filter(x => x.page)) {
    fs.writeFileSync(path.join(mdir, `${m.key}.html`), modelPage(m, ms.members.get(m.key), today));
    mbuilt.add(`${m.key}.html`);
    urls.push({ loc: `${BASE}/models/${m.key}.html`, lastmod: today });
  }
  for (const f of fs.readdirSync(mdir)) if (!mbuilt.has(f)) fs.unlinkSync(path.join(mdir, f));
  fs.writeFileSync(path.join(ROOT, 'about.html'), aboutPage(listings, meta, today));
  fs.writeFileSync(path.join(ROOT, 'pilot.html'), pilotPage());
  fs.writeFileSync(path.join(ROOT, 'claim.html'), claimPage());
  // Every other .html in states/ is a retired URL: point it at its state page (or the index) and keep it out of the index.
  let stubs = 0;
  const pages = Object.keys(byState).map(st => stateSlug(st)).sort((x, y) => y.length - x.length);
  for (const f of fs.readdirSync(dir)) {
    if (built.has(f)) continue;
    const full = path.join(dir, f);
    if (fs.statSync(full).size === 0 || !f.endsWith('.html')) { fs.unlinkSync(full); continue; } // empty leftovers
    const owner = pages.find(sl => f.startsWith(sl + '-') || f === sl + '.html');
    fs.writeFileSync(full, redirectStub(owner ? `${owner}.html` : 'index.html'));
    stubs++;
  }
  const rootUrls = ROOT_PAGES.map(p => ({ loc: `${BASE}/${p}`, lastmod: p === '' || p === 'directory.html' || p === 'states/' || p === 'models/' ? today : STATIC_LASTMOD }));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...rootUrls, ...urls].map(u => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), xml);
  const biggest = [...built].map(f => [f, fs.statSync(path.join(dir, f)).size]).sort((a, b) => b[1] - a[1])[0];
  const mbig = [...mbuilt].map(f => [f, fs.statSync(path.join(mdir, f)).size]).sort((a, b) => b[1] - a[1])[0];
  console.log(JSON.stringify({ modelPages: mbuilt.size - 1, biggestModelPage: mbig, statePages: Object.keys(byState).length, servicePages: urls.length - Object.keys(byState).length - (mbuilt.size - 1), stubs, sitemapUrls: rootUrls.length + urls.length, biggest }));
}
if (require.main === module) main();
module.exports = { localBusiness, statePage, servicePage, redirectStub, wantsPage, MIN_SERVICE, MODEL_PAGE_MIN, modelStats, modelPage, modelsIndex, claimPage, pilotPage, VERIFY_STRIPE };
