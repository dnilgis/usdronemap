'use strict';
// State outlines and Census place centroids (2023 cartographic boundary and gazetteer files, see tools/geo/README).
const path = require('path');
const { normCity } = require('./norm');
const STATES = require(path.join(__dirname, '..', 'geo', 'states.json'));
const PLACES = require(path.join(__dirname, '..', 'geo', 'places.json'));

function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
// Distance from a point to a state's outline is not needed; a small tolerance box handles coastlines.
function inState(st, lat, lon, tol = 0.05) {
  const s = STATES[st];
  if (!s || !Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  for (const [dx, dy] of [[0, 0], [tol, 0], [-tol, 0], [0, tol], [0, -tol]]) {
    if (s.rings.some(r => inRing(lon + dx, lat + dy, r))) return true;
  }
  return false;
}
function stateAt(lat, lon) {
  for (const st of Object.keys(STATES)) if (inState(st, lat, lon, 0)) return st;
  return '';
}
function place(city, st) {
  const p = PLACES[st];
  if (!p) return null;
  const k = normCity(city);
  if (p[k]) return p[k];
  // Common abbreviations in the FAA registry: "N", "S", "E", "W" prefixes, "HTS", "SPGS".
  const alt = k.replace(/^N /, 'NORTH ').replace(/^S /, 'SOUTH ').replace(/^E /, 'EAST ').replace(/^W /, 'WEST ').replace(/\bHTS\b/, 'HEIGHTS');
  return p[alt] || null;
}
function km(a, b, c, d) {
  const r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
module.exports = { inState, stateAt, place, km, STATES };
