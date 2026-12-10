'use strict';
// Guards for the map basemap: no tile or style URL may need an API key, and a live
// tile request must return real map data, not a provider's "API key required" image.
const fs = require('fs');
const path = require('path');

// Providers whose tiles need a key or token for our use. Carto basemaps started
// stamping "API KEY REQUIRED" over every tile in late 2026.
const KEYED_HOSTS = /(^|\.)(cartocdn\.com|carto\.com|mapbox\.com|maptiler\.com|thunderforest\.com|stadiamaps\.com|tomtom\.com|here\.com|jawg\.io|arcgis\.com|arcgisonline\.com)$/i;
const KEY_PARAM = /[?&](api[_-]?key|key|access[_-]?token|token)=/i;

// A URL that looks like a tile template or a map style.
const URL_RE = /https?:\/\/[^\s'"`<>)]+/g;
const looksLikeTiles = u => /\{z\}|\{x\}|\{y\}|\/styles?\/|tiles?[./]|basemap/i.test(u);

function tileUrls(text) {
  return (text.match(URL_RE) || []).filter(looksLikeTiles);
}

// Why this URL is not allowed as a basemap source, or '' when it is fine.
function badTileUrl(url) {
  let host;
  try { host = new URL(url.replace(/\{s\}/g, 'a').replace(/\{[^}]+\}/g, '0')).hostname; } catch { return 'not a URL'; }
  if (KEYED_HOSTS.test(host)) return 'provider needs an API key: ' + host;
  if (KEY_PARAM.test(url)) return 'URL carries a key or token';
  return '';
}

// Every page and script the site serves (skips vendored libraries, data and tools).
function siteFiles(root) {
  const out = [];
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name.startsWith('_') || ['node_modules', 'vendor', 'data', 'tools'].includes(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|js)$/.test(e.name)) out.push(p);
    }
  };
  walk(root);
  return out;
}

// A response that is a key-required notice rather than a tile.
function isKeyNotice(res, body) {
  if (/apikey|api[-_ ]key/i.test(res.url || '')) return true;
  if (res.status === 401 || res.status === 403) return true;
  return /apikey|api[-_ ]key/i.test(Buffer.from(body).toString('latin1'));
}

// Fill a tile template for one z/x/y.
function tileAt(tpl, z, x, y) {
  return tpl.replace('{s}', 'a').replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{r}', '');
}

module.exports = { KEYED_HOSTS, tileUrls, badTileUrl, siteFiles, isKeyNotice, tileAt };
