'use strict';
// Pull business facts out of a directory page: name, city, state, services, public phone, site and email.
// Nothing else is kept: no descriptions, reviews, photos or logos.
const N = require('./norm');

const NAME_KEYS = ['name', 'business_name', 'businessname', 'company', 'company_name', 'title', 'store_name', 'storename', 'pilot_name', 'label'];
const CITY_KEYS = ['city', 'town', 'locality', 'addresslocality', 'address_city'];
const STATE_KEYS = ['state', 'region', 'addressregion', 'province', 'state_code', 'address_state'];
const PHONE_KEYS = ['phone', 'telephone', 'tel', 'phone_number', 'phonenumber', 'mobile'];
const EMAIL_KEYS = ['email', 'e_mail', 'mail'];
const WEB_KEYS = ['website', 'web', 'site', 'url', 'link', 'homepage'];
const ADDR_KEYS = ['address', 'full_address', 'formatted_address', 'location', 'addr', 'address1', 'streetaddress'];
const SVC_KEYS = ['category', 'categories', 'services', 'service', 'tags', 'type', 'specialty'];

function decodeEntities(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}
function stripTags(s) { return decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }
function pick(o, keys) {
  const lower = {};
  for (const k of Object.keys(o)) lower[k.toLowerCase().replace(/[\s-]/g, '_')] = o[k];
  for (const k of keys) { const v = lower[k]; if (v !== undefined && v !== null && typeof v !== 'object' && String(v).trim()) return stripTags(String(v)); }
  return '';
}
// "Springfield, IL 62701" or "123 Main St, Springfield, Illinois" -> { city, st }
function cityStateFrom(text) {
  const t = stripTags(text);
  const m = t.match(/([A-Za-z][A-Za-z .'-]{1,40}),\s*([A-Za-z .]{2,20}?)(?:\s+\d{5}(?:-\d{4})?)?(?:,\s*(?:USA|United States|US))?\s*$/);
  if (!m) return null;
  const st = N.stateAbbr(m[2]);
  if (!st) return null;
  const city = m[1].split(',').pop().replace(/^\d+\s+.*\s(St|Street|Rd|Road|Ave|Hwy|Dr|Ln|Blvd)\.?\s*/i, '').trim();
  return { city, st };
}

function fromObject(o, ctx) {
  const name = pick(o, NAME_KEYS);
  if (!name || name.length > 90 || /^(home|map|menu|search|contact|about)$/i.test(name)) return null;
  let city = pick(o, CITY_KEYS), st = N.stateAbbr(pick(o, STATE_KEYS));
  const addrObj = o.address && typeof o.address === 'object' ? o.address : null;
  if (addrObj) { city = city || pick(addrObj, CITY_KEYS); st = st || N.stateAbbr(pick(addrObj, STATE_KEYS)); }
  if (!st) { const cs = cityStateFrom(pick(o, ADDR_KEYS)); if (cs) { city = city || cs.city; st = cs.st; } }
  if (!st && ctx.defaultState) st = ctx.defaultState;
  if (!st) return null;
  const webRaw = pick(o, WEB_KEYS);
  const web = webRaw && !webRaw.includes(ctx.host) ? N.cleanWebsite(webRaw) : '';
  const svcText = [pick(o, SVC_KEYS), Array.isArray(o.categories) ? o.categories.join(' ') : '', Array.isArray(o.tags) ? o.tags.join(' ') : ''].join(' ');
  const svc = [...new Set([...ctx.services, ...N.serviceKeys(svcText)])];
  const rec = { name: N.displayName(name), city: N.displayCity(city), st, svc, phone: N.formatPhone(pick(o, PHONE_KEYS)), email: N.cleanEmail(pick(o, EMAIL_KEYS).replace(/^mailto:/i, '')), web, lat: num(o.lat ?? o.latitude ?? (o.geo && o.geo.latitude)), lon: num(o.lng ?? o.lon ?? o.long ?? o.longitude ?? (o.geo && o.geo.longitude)) };
  // A business identity needs more than a title: a city, a contact or a map point.
  if (!rec.city && !rec.phone && !rec.email && !rec.web && rec.lat === null) return null;
  return rec;
}
function num(x) { const n = Number(x); return Number.isFinite(n) && n !== 0 ? n : null; }

// Walk any JSON value and collect objects that look like one business.
function walk(v, ctx, out, depth = 0) {
  if (depth > 12 || v === null || typeof v !== 'object') return;
  if (Array.isArray(v)) { for (const x of v) walk(x, ctx, out, depth + 1); return; }
  const rec = fromObject(v, ctx);
  if (rec) out.push(rec);
  for (const k of Object.keys(v)) if (typeof v[k] === 'object') walk(v[k], ctx, out, depth + 1);
}

function jsonBlobs(html) {
  const blobs = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) blobs.push(m[1]);
  for (const m of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = m[1];
    if (body.length < 40) continue;
    // JSON assigned to a variable or passed to a map widget: grab each top-level [...] or {...} literal that parses.
    for (const start of findStarts(body)) { const s = balanced(body, start); if (s && s.length > 40) blobs.push(s); }
  }
  return blobs;
}
function findStarts(s) { const out = []; const re = /[=(:,]\s*([[{])/g; let m; while ((m = re.exec(s)) && out.length < 200) out.push(m.index + m[0].length - 1); return out; }
function balanced(s, i) {
  const open = s[i], close = open === '[' ? ']' : '}';
  let depth = 0, q = null;
  for (let j = i; j < s.length && j - i < 5e6; j++) {
    const c = s[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return s.slice(i, j + 1);
  }
  return null;
}

// Plain HTML tables with a header row naming the columns.
function tables(html, ctx, out) {
  for (const t of html.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const rows = [...t[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map(r => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c => ({ text: stripTags(c[1]), html: c[1] })));
    if (rows.length < 2) continue;
    const head = rows[0].map(c => c.text.toLowerCase());
    for (const r of rows.slice(1)) {
      const o = {};
      head.forEach((h, i) => { if (r[i]) o[h.replace(/[^a-z_ ]/g, '').trim().replace(/\s+/g, '_')] = r[i].text; });
      const tel = r.map(c => (c.html.match(/href=["']tel:([^"']+)/i) || [])[1]).find(Boolean);
      if (tel && !/\d{3}/.test(o.phone || '')) o.phone = tel;
      const rec = fromObject(o, ctx);
      if (rec) out.push(rec);
    }
  }
}

function extract(html, ctx) {
  const out = [];
  for (const b of jsonBlobs(html)) {
    let v;
    try { v = JSON.parse(b); } catch { continue; }
    walk(v, ctx, out);
  }
  tables(html, ctx, out);
  // Keep one record per name+state; a business must have a name and a state to count.
  const seen = new Map();
  for (const r of out) {
    const k = N.nameKey(r.name) + '|' + r.st;
    if (!N.nameKey(r.name)) continue;
    const prev = seen.get(k);
    seen.set(k, prev ? { ...prev, city: prev.city || r.city, phone: prev.phone || r.phone, email: prev.email || r.email, web: prev.web || r.web, lat: prev.lat ?? r.lat, lon: prev.lon ?? r.lon, svc: [...new Set([...prev.svc, ...r.svc])] } : r);
  }
  return [...seen.values()];
}

function links(html, base, pattern) {
  const re = new RegExp(pattern);
  const out = new Set();
  for (const m of html.matchAll(/<(?:a|iframe)\b[^>]*(?:href|src)=["']([^"'#]+)["']/gi)) {
    try { const u = new URL(decodeEntities(m[1]), base).toString(); if (re.test(u)) out.add(u); } catch { /* bad url */ }
  }
  return [...out];
}

module.exports = { extract, links, cityStateFrom, stripTags, fromObject };
