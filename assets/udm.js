/* US Drone Map shared client code: loads data/map.json once and gives pages one record shape. */
(function () {
  'use strict';
  var SVC = { a: 'Ag spraying', d: 'Deer and game recovery', p: 'Lost pet search', i: 'Inspection', s: 'Survey and mapping', v: 'Photo and video' };
  var SVC_KEYS = { a: 'ag', d: 'deer', p: 'pet', i: 'inspect', s: 'survey', v: 'photo' };
  var STATUS = {
    v: { label: 'Verified partner', note: 'The business confirmed its own details with us.' },
    f: { label: 'FAA registered', note: 'Owns a spray drone on the FAA aircraft registry.' },
    l: { label: 'Listed', note: 'Listed on a public drone directory in the last year.' },
    u: { label: 'Unverified', note: 'From an older list. Not yet confirmed by a current source.' }
  };
  var STATE_NAMES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', PR: 'Puerto Rico', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };

  // Must match tools/lib/norm.js slugify.
  function slugify(t) {
    return String(t || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  }
  function decode(json) {
    var f = json.fields, idx = {};
    f.forEach(function (k, i) { idx[k] = i; });
    var src = json.sources || [], ids = json.ids || {}, seen = {}, mtab = json.models || [];
    var rows = json.rows.map(function (r, n) {
      var base = slugify(r[idx.name] + ' ' + (r[idx.city] || '') + ' ' + r[idx.st]) || 'listing';
      seen[base] = (seen[base] || 0) + 1;
      var id = ids[n] || (seen[base] === 1 ? base : base + '-' + seen[base]);
      var svc = String(r[idx.svc] || '').split('');
      return {
        id: id, name: r[idx.name], city: r[idx.city] || '', st: r[idx.st], lat: r[idx.lat], lon: r[idx.lon],
        svc: svc, status: r[idx.status], person: r[idx.kind] === 'p', phone: r[idx.phone] || '', email: r[idx.email] || '', web: r[idx.web] || '',
        makers: r[idx.makers] ? String(r[idx.makers]).split('|') : [], models: decodeModels(r[idx.models], mtab),
        fleet: r[idx.fleet] || 0, sources: String(r[idx.src] === undefined ? '' : r[idx.src]).split('|').filter(function (x) { return x !== ''; }).map(function (i) { return src[+i] || i; }),
        seen: r[idx.seen] || '', search: (r[idx.name] + ' ' + (r[idx.city] || '') + ' ' + r[idx.st] + ' ' + (STATE_NAMES[r[idx.st]] || '') + ' ' + (r[idx.makers] || '')).toLowerCase()
      };
    });
    rows.forEach(function (p) { p.search += ' ' + p.models.map(function (m) { return m.name; }).join(' ').toLowerCase(); });
    return rows;
  }
  // "3:12|7" -> [{ key, name, maker, n: 12 }, { ..., n: 0 }]; n is aircraft on the FAA registry, 0 when not known.
  function decodeModels(v, mtab) {
    if (v === undefined || v === null || v === '') return [];
    return String(v).split('|').map(function (x) {
      var parts = x.split(':'), m = mtab[+parts[0]];
      return m ? { key: m[0], name: m[1], maker: m[2] || '', n: +(parts[1] || 0) } : null;
    }).filter(Boolean);
  }
  // Every model with how many operators fly it and how many aircraft are known. Sorted by operators.
  // A model with MODEL_PAGE_MIN or more operators has its own page (tools/build-pages.js uses the same number).
  var MODEL_PAGE_MIN = 3;
  function models(rows) {
    var c = {};
    rows.forEach(function (p) {
      p.models.forEach(function (m) {
        var e = c[m.key] || (c[m.key] = { key: m.key, name: m.name, maker: m.maker, ops: 0, aircraft: 0, unknown: 0 });
        e.ops++; if (m.n) e.aircraft += m.n; else e.unknown++;
      });
    });
    return Object.keys(c).map(function (k) { c[k].page = c[k].ops >= MODEL_PAGE_MIN; return c[k]; })
      .sort(function (a, b) { return b.ops - a.ops || a.name.localeCompare(b.name); });
  }
  // Link for a model: its own page when it has one, else the directory filtered to it.
  function modelUrl(m, base, hasPage) {
    return (base || '') + (hasPage ? 'models/' + m.key + '.html' : 'directory.html?model=' + encodeURIComponent(m.key));
  }
  var cache = null;
  function load(base) {
    if (!cache) {
      cache = fetch((base || '') + 'data/map.json', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('data ' + r.status);
        return r.json();
      }).then(function (j) { return { updated: j.updated, rows: decode(j) }; });
    }
    return cache;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function miles(a, b, c, d) {
    var R = 3958.8, r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
    var h = x * x + Math.cos(a * r) * Math.cos(c * r) * y * y;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function niceDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00Z');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }
  function webHref(w) { return /^https?:\/\//i.test(w) ? w : 'https://' + w; }
  function telHref(p) { return 'tel:' + String(p).replace(/[^0-9+]/g, ''); }
  // Letters before digits, case-insensitive, "The" ignored.
  function sortKey(n) { return String(n).toLowerCase().replace(/^the\s+/, ''); }
  function byName(a, b) {
    var x = sortKey(a.name), y = sortKey(b.name), dx = /^\d/.test(x), dy = /^\d/.test(y);
    if (dx !== dy) return dx ? 1 : -1;
    return x.localeCompare(y) || a.st.localeCompare(b.st) || a.city.localeCompare(b.city);
  }
  // Rows with no city go last.
  function byCity(a, b) {
    if (!a.city !== !b.city) return a.city ? -1 : 1;
    return a.city.localeCompare(b.city);
  }
  function filter(rows, q) {
    var words = (q.text || '').toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(function (p) {
      if (q.state && p.st !== q.state) return false;
      if (q.service && p.svc.indexOf(q.service) < 0) return false;
      if (q.maker && p.makers.indexOf(q.maker) < 0) return false;
      if (q.model && !p.models.some(function (m) { return m.key === q.model; })) return false;
      if (q.contact && !(p.phone || p.email || p.web)) return false;
      for (var i = 0; i < words.length; i++) if (p.search.indexOf(words[i]) < 0) return false;
      return true;
    });
  }
  // Verified partners first (when sorting by distance, only partners within PARTNER_MILES), then distance or name.
  var PARTNER_MILES = 150;
  function sort(rows, how, loc) {
    rows.forEach(function (p) { p.dist = loc && p.lat != null ? miles(loc.lat, loc.lng, p.lat, p.lon) : null; });
    var byDist = how === 'distance' && loc;
    var top = function (p) { return p.status === 'v' && (!byDist || (p.dist != null && p.dist <= PARTNER_MILES)); };
    return rows.sort(function (a, b) {
      if (top(a) !== top(b)) return top(a) ? -1 : 1;
      if (how === 'distance' && loc) {
        if (a.dist == null) return b.dist == null ? byName(a, b) : 1;
        if (b.dist == null) return -1;
        return a.dist - b.dist;
      }
      if (how === 'name-desc') return byName(b, a);
      if (how === 'state') return a.st.localeCompare(b.st) || byCity(a, b) || byName(a, b);
      if (how === 'city') return byCity(a, b) || a.st.localeCompare(b.st) || byName(a, b);
      return byName(a, b);
    });
  }
  function makers(rows) {
    var c = {};
    rows.forEach(function (p) { p.makers.forEach(function (m) { c[m] = (c[m] || 0) + 1; }); });
    return Object.keys(c).filter(function (m) { return c[m] >= 3; }).sort(function (a, b) { return c[b] - c[a]; });
  }
  // The browser's location stays in the browser: it is only used to sort and is never sent anywhere.
  function locate() {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) return reject(new Error('Location is not available in this browser.'));
      navigator.geolocation.getCurrentPosition(function (pos) { resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
        function () { reject(new Error('Location was blocked or timed out.')); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
    });
  }
  function profileUrl(p, base) { return (base || '') + 'pilot.html?id=' + encodeURIComponent(p.id); }
  window.UDM = { models: models, modelUrl: modelUrl, MODEL_PAGE_MIN: MODEL_PAGE_MIN, load: load, esc: esc, miles: miles, niceDate: niceDate, webHref: webHref, telHref: telHref, filter: filter, sort: sort, makers: makers, locate: locate, profileUrl: profileUrl, SVC: SVC, SVC_KEYS: SVC_KEYS, STATUS: STATUS, STATE_NAMES: STATE_NAMES };
})();
