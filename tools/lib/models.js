'use strict';
// One name per drone model. "T100", "AGRAS T100", "DJI T100" and "DJI AGRAS T-100" are all "DJI Agras T100".
// canonModel(raw, makers) -> { key, name, maker } or null. key is a URL-safe slug ("dji-agras-t100").
const { titleCase, slugify } = require('./norm');

function clean(raw) {
  return String(raw || '').toUpperCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Ordered rules: first match wins. Each returns [maker, display model].
const RULES = [
  // Talos before DJI: "T60X" is a Talos airframe, not an Agras.
  [/^(?:TALOS\s*)?T-?60\s*X\b/, () => ['Talos', 'T60X']],
  [/^(?:DJI\s*)?(?:AGRAS\s*)?MG-?1\s*(P|S)?(?:\s*RTK)?\b/, m => ['DJI', `Agras MG-1${m[1] || ''}`]],
  [/^(?:DJI\s*)?(?:AGRAS\s*)?T-?(\d{2,3})\s*(P)?(?:\s*V\d)?(?:\s|$)/, m => ['DJI', `Agras T${m[1]}${m[2] ? 'P' : ''}`]],
  [/^(?:DJI\s*)?FLY\s*CART\s*(\d+)/, m => ['DJI', `FlyCart ${m[1]}`]],
  [/^(?:EA\s*VISION\s*)?(?:EA\s*-?\s*)?J-?(\d{2,3})\b/, m => ['EAVision', `J${m[1]}`]],
  [/^(?:XAG\s*)?P\s*(\d{2,3})\s*(H)?\s*(PRO)?\b/, m => ['XAG', `P${m[1]}${m[3] ? ' Pro' : ''}`]],
  [/^(?:XAG\s*)?V\s*(\d{2})\b/, m => ['XAG', `V${m[1]}`]],
  [/^(?:HYLIO\s*)?(AG|HYL)\s*-?\s*(\d{2,3})\b/, m => ['Hylio', `${m[1] === 'HYL' ? 'HYL' : 'AG'}-${m[2]}`]],
  [/^(?:LEADING EDGE\s*)?(?:PV|PRECISION VISION)\s*-?\s*(\d{2,3})\s*X?(?:\s*V\d)?\b/, m => ['Leading Edge', `PV${m[1]}X`]],
  [/^(?:HUIDA\s*)?HD\s*-?(\d{3})\b/, m => ['Huida', `HD${m[1]}`]],
  [/^(?:JOYANCE\s*)?JT\s*-?(\d{2})\s*L?/, m => ['Joyance', `JT${m[1]}L`]],
  [/^(?:EFT\s*)?Z\s*-?(\d{2})\s*(P)?\b/, m => ['EFT', `Z${m[1]}${m[2] ? 'P' : ''}`]],
  // Camera and inspection drones that show up next to the spray fleet.
  [/^(?:DJI\s*)?((?:PHANTOM|MAVIC|MATRICE|INSPIRE|AVATA|MINI|AIR)\b.*|M\d{3}\b.*)$/, m => ['DJI', titleCase(m[1])]],
  [/^(?:PARROT\s*)?(ANAFI\b.*)$/, m => ['Parrot', titleCase(m[1])]],
  [/^(?:FREEFLY\s*(?:SYSTEMS\s*)?)?(ALTA\s*X)\b/, () => ['Freefly', 'Alta X']]
];

// hints: Map of cleaned raw model -> maker, learned from registrants with a single maker (see makerHints),
// so "3WWDZ-50AH" on a registrant with XAG and DJI aircraft still gets its maker.
function canonModel(raw, makers = [], hints) {
  const s = clean(raw);
  if (!s) return null;
  for (const [re, fn] of RULES) {
    const m = s.match(re);
    if (m) { const [maker, model] = fn(m); return make(maker, model); }
  }
  // Anything else: keep the registry's words, prefixed with the maker when the registrant has only one.
  const maker = makers.length === 1 ? makers[0] : (hints && hints.get(s)) || '';
  let model = titleCase(s.replace(new RegExp('^' + maker.toUpperCase().replace(/[^A-Z0-9 ]/g, '') + '\\s+'), ''));
  if (maker && model.toUpperCase().startsWith(maker.toUpperCase())) model = model.slice(maker.length).trim();
  return make(maker, model);
}
function make(maker, model) {
  const name = (maker ? maker + ' ' : '') + model;
  return { key: slugify(name), name, maker };
}

// Learn raw model -> maker from rows whose registrant has one maker. A model seen under two makers is left out.
function makerHints(rows) {
  const seen = new Map();
  for (const r of rows) {
    if ((r.makers || []).length !== 1) continue;
    for (const m of r.models || []) {
      const k = clean(m), cur = seen.get(k);
      seen.set(k, cur === undefined || cur === r.makers[0] ? r.makers[0] : null);
    }
  }
  return new Map([...seen].filter(([, v]) => v));
}

// Canonical models for one row, deduped, with aircraft counts where the registry gives them.
// r.modelCounts: { rawModel: n } from the FAA read. A row with one model and a fleet size counts the fleet.
// n is 0 when the count is not known (older rows with several models).
function rowModels(r, hints) {
  const out = new Map();
  for (const raw of r.models || []) {
    const c = canonModel(raw, r.makers || [], hints);
    if (!c || !c.key) continue;
    const cur = out.get(c.key) || { ...c, n: 0 };
    const n = r.modelCounts && r.modelCounts[raw];
    if (n) cur.n += n;
    out.set(c.key, cur);
  }
  const list = [...out.values()];
  if (list.length === 1 && !list[0].n && r.fleet) list[0].n = r.fleet;
  return list;
}

module.exports = { canonModel, makerHints, rowModels, clean };
