'use strict';
// Polite HTTP: one clear user agent, robots.txt honored per host, at least DELAY_MS between requests to a host.
const UA = 'USDroneMap/1.0 (+https://usdronemap.com/)';
const DELAY_MS = Number(process.env.USDM_DELAY_MS || 4000);
const lastHit = new Map();
const robotsCache = new Map();

// Parse robots.txt into groups. Returns rules for our agent: the USDroneMap group if present, else '*'.
function parseRobots(text) {
  const groups = [];
  let cur = null, lastWasAgent = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [], delay: 0 }; groups.push(cur); }
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (k === 'allow' || k === 'disallow') cur.rules.push({ allow: k === 'allow', path: v });
    if (k === 'crawl-delay') cur.delay = Number(v) || 0;
  }
  const mine = groups.find(g => g.agents.some(a => a !== '*' && 'usdronemap'.startsWith(a.replace(/\/.*/, ''))))
    || groups.find(g => g.agents.includes('*'));
  return mine || { agents: [], rules: [], delay: 0 };
}
function ruleMatches(rulePath, urlPath) {
  if (!rulePath) return false;
  const anchored = rulePath.endsWith('$');
  const body = rulePath.replace(/\$$/, '').split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp('^' + body + (anchored ? '$' : '')).test(urlPath);
}
// Longest matching rule wins; Allow wins a tie. An empty Disallow allows everything.
function allowed(group, urlPath) {
  let best = null;
  for (const r of group.rules) {
    if (!r.path && !r.allow) continue;
    if (ruleMatches(r.path, urlPath) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

async function rawFetch(url, { binary = false, timeoutMs = 30000 } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, signal: ctl.signal, redirect: 'follow' });
    const body = binary ? Buffer.from(await res.arrayBuffer()) : await res.text();
    return { ok: res.ok, status: res.status, body, url: res.url, type: res.headers.get('content-type') || '' };
  } finally { clearTimeout(t); }
}
async function robotsFor(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let group;
  try {
    const r = await rawFetch(origin + '/robots.txt');
    // 4xx means no rules; 5xx or a network error means stay out (RFC 9309).
    group = r.ok ? parseRobots(r.body) : r.status >= 500 ? { rules: [{ allow: false, path: '/' }], delay: 0 } : { rules: [], delay: 0 };
  } catch { group = { rules: [{ allow: false, path: '/' }], delay: 0 }; }
  robotsCache.set(origin, group);
  lastHit.set(origin, Date.now());
  return group;
}
async function politeFetch(url, opts = {}) {
  const u = new URL(url);
  const group = await robotsFor(u.origin);
  if (!allowed(group, u.pathname + u.search)) return { ok: false, status: 'robots', body: '', url };
  const wait = Math.max(DELAY_MS, (group.delay || 0) * 1000) - (Date.now() - (lastHit.get(u.origin) || 0));
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastHit.set(u.origin, Date.now());
  try { return await rawFetch(url, opts); } catch (e) { return { ok: false, status: String(e.name || e), body: '', url }; }
}
module.exports = { UA, parseRobots, allowed, politeFetch };
