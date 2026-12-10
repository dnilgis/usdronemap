'use strict';
// Name, city, phone and service normalization shared by every data step.

const STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
  KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', PR: 'Puerto Rico', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming'
};
const NAME_TO_ABBR = Object.fromEntries(Object.entries(STATES).map(([a, n]) => [n.toUpperCase(), a]));

function stateAbbr(s) {
  if (!s) return '';
  const t = String(s).trim().toUpperCase().replace(/\./g, '');
  if (STATES[t]) return t;
  return NAME_TO_ABBR[t] || '';
}

// Service keys used across the site. Order is display order.
const SERVICES = {
  ag: 'Ag spraying',
  deer: 'Deer and game recovery',
  pet: 'Lost pet search',
  inspect: 'Inspection',
  survey: 'Survey and mapping',
  photo: 'Photo and video'
};
const SERVICE_SLUG = { ag: 'agriculture', deer: 'deer-recovery', pet: 'pet-recovery', inspect: 'inspection', survey: 'survey-mapping', photo: 'photo-video' };

function serviceKeys(text) {
  const out = new Set();
  const t = String(text || '').toLowerCase();
  if (/agri|spray|crop|seed|applicat/.test(t)) out.add('ag');
  if (/game|deer|hunt|big game|wildlife recovery|tracking/.test(t)) out.add('deer');
  if (/pet|dog|cat|animal search|lost pet|livestock search/.test(t)) out.add('pet');
  if (/inspect|roof|tower|solar|thermal inspection/.test(t)) out.add('inspect');
  if (/survey|mapping|engineer|photogramm|lidar/.test(t)) out.add('survey');
  if (/photo|video|film|real estate|aerial media/.test(t)) out.add('photo');
  return Object.keys(SERVICES).filter(k => out.has(k));
}

// Spray-capable UAS makers seen in the FAA registry. A registrant with one of these is an ag drone owner.
const AG_DRONE_MAKERS = [
  'DJI', 'XAG', 'EA VISION', 'EAVISION', 'HYLIO', 'TALOS DRONES', 'LEADING EDGE AERIAL', 'HUIDA',
  'JOYANCE', 'TTA', 'TT AVN', 'TT AVIATION', 'YAMAHA', 'GUARDIAN AGRICULTURE', 'RANTIZO', 'AGEAGLE',
  'AERGILITY', 'CERES AIR', 'EFT', 'SPEKTREWORKS', 'BROUAV', 'AGRIDRONE', 'PYKA', 'ACE AERONAUTICS', 'AGRAS'
];
// Manned aircraft makers that leaked into the old list. A row with only these is not a drone operator.
const MANNED_MAKERS = [
  'AIR TRACTOR', 'AIRBORNE', 'AEROMOT', 'LUSCOMBE', 'CURTISS WRIGHT', 'CONVAIR', 'TRAVEL AIR',
  'ULTRALIGHT FLIGHT', 'PHANTOM AIRCRAFT', 'PHANTOM AERONAUTICS', 'SCALED COMPOSITES', 'TEXTRON AVIATION',
  'BELL HELICOPTER', 'THRUSH', 'GRUMMAN', 'PIPER', 'CESSNA', 'WEATHERLY', 'ROBINSON', 'EMBRAER'
];
function makerClass(maker) {
  const m = String(maker || '').toUpperCase().trim();
  if (!m) return '';
  if (MANNED_MAKERS.some(x => m.startsWith(x) || m === x)) return 'manned';
  if (/^PHANTOM$/.test(m)) return 'manned';
  if (AG_DRONE_MAKERS.some(x => x === 'EFT' ? m === 'EFT' : x === 'TTA' ? /^TTA\b/.test(m) : m.includes(x))) return 'ag';
  return 'other';
}
function cleanMaker(m) {
  const u = String(m || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!u) return '';
  if (/^EA ?VISION/.test(u)) return 'EAVision';
  if (/HYLIO/.test(u)) return 'Hylio';
  if (/TALOS/.test(u)) return 'Talos';
  if (/LEADING EDGE AERIAL/.test(u)) return 'Leading Edge';
  if (/HUIDA/.test(u)) return 'Huida';
  if (/YAMAHA/.test(u)) return 'Yamaha';
  if (/^(TTA|TT AVN|TT AVIATION|BEIJING TT)/.test(u)) return 'TTA';
  if (/JOYANCE/.test(u)) return 'Joyance';
  if (u === 'DJI' || u === 'XAG') return u;
  return titleCase(u.replace(/\b(INC|LLC|CORP|CO|LTD)\.?$/,'').trim());
}

// Business words. A registry name without any of these, two to four words long, is most likely a person.
const BIZ_WORDS = /\b(LLC|L\s?L\s?C|LC|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LLP|LP|PLLC|PC|PARTNERSHIP|ENTERPRISES?|FARMS?|RANCH(ES)?|AG|AGRI|AGRO|AGRONOMY|AERIAL|AERO|AVIATION|AIR|SERVICES?|SOLUTIONS|DRONES?|UAS|UAV|SPRAY(ING)?|APPLICATORS?|APPLICATIONS?|GROUP|HOLDINGS|TECH|TECHNOLOGIES|SYSTEMS|COOP|COOPERATIVE|CROP|GRAIN|SEED|LAND|CATTLE|DAIRY|ORCHARDS?|VINEYARDS?|PRECISION|CUSTOM|SKY|FLIGHT|INDUSTRIES|PARTNERS|BROS|BROTHERS|SONS|TRUST|ASSOCIATES|CONSULTING|MANAGEMENT|LOGISTICS|EQUIPMENT|SUPPLY|FERTILIZER|CHEMICAL|ROBOTICS|INNOVATIONS|DBA|ENGINEERING|BIOSYSTEMS|SURVEY(ING)?|FORESTRY|NURSERY|GREENHOUSES?|TURF|LAWN|PEST|CONTROL|WILDLIFE|OUTDOORS?|MEDIA|PHOTO(GRAPHY)?|VIDEO|IMAGING|RECOVERY|THERMAL|SEARCH|RESCUE|UNIV|UNIVERSITY|COLLEGE|DEPARTMENT|DEPT|CITY|COUNTY|STATE|NASA|OF|THE|AND|&)\b/;
function looksLikePerson(name) {
  const u = String(name || '').toUpperCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!u || /\d/.test(u) || BIZ_WORDS.test(u)) return false;
  const w = u.split(' ');
  return w.length >= 2 && w.length <= 4;
}
// Registry names of people are "LAST FIRST M"; show them as "First M Last".
function personDisplay(name) {
  const w = String(name).replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim().split(' ');
  const suffix = /^(JR|SR|II|III|IV)$/i.test(w[w.length - 1]) ? w.pop() : '';
  const last = w.shift();
  return titleCase([...w, last, suffix].filter(Boolean).join(' '));
}

// Not a for-hire service: schools, government, manufacturers and aircraft trusts.
const NOT_FOR_HIRE = /\b(UNIVERSITY|UNIVERISTY|UNIV|COLLEGE|BOARD OF REGENTS|NASA|RESEARCH CENTER|DEPARTMENT OF|DEPT OF|HOMELAND SECURITY|CITY OF|COUNTY OF|STATE OF|US ARMY|U S ARMY|NAVY|AIR FORCE|NATIONAL GUARD|POLICE|SHERIFF|FIRE DEPT|TRUSTEE|BUSINESS TRUST|OWNER TRUST|YAMAHA MOTOR|BELL TEXTRON|TEXTRON|AAI CORP|GENERAL ATOMICS|AMAZON|WISK|SHIELD AI|NAVMAR|AURORA FLIGHT|DJI TECHNOLOGY|XAG AMERICA|XAG CO|HYLIO INC|TALOS DRONES|LEADING EDGE AERIAL TECH|EAVISION (CORP|INC|AMERICA|USA)|EA VISION (CORP|INC|AMERICA|USA)|BANK OF UTAH|WELLS FARGO TRUST|WILMINGTON TRUST|ALAKAI|PTERODYNAMICS|SCALED COMPOSITES)\b/;
function notForHireReason(name) {
  const u = String(name || '').toUpperCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ');
  const m = u.match(NOT_FOR_HIRE);
  if (!m) return '';
  if (/UNIV|COLLEGE|REGENTS|RESEARCH/.test(m[0])) return 'school or research program, not for hire';
  if (/NASA|DEPARTMENT|DEPT|HOMELAND|CITY OF|COUNTY OF|STATE OF|ARMY|NAVY|AIR FORCE|GUARD|POLICE|SHERIFF|FIRE/.test(m[0])) return 'government agency, not for hire';
  if (/TRUST/.test(m[0])) return 'aircraft ownership trust, not an operator';
  return 'manufacturer or dealer, not a service provider';
}

const KEEP_UPPER = new Set(['LLC', 'LC', 'LLP', 'LP', 'PLLC', 'PC', 'INC', 'USA', 'US', 'UAS', 'UAV', 'DJI', 'XAG', 'TTA', 'GPS', 'FAA', 'II', 'III', 'IV', 'NW', 'NE', 'SW', 'SE', 'RTK', 'ATV', 'DBA', 'AG']);
const SMALL = new Set(['of', 'and', 'the', 'for', 'in', 'on', 'at', 'by']);
function titleCase(s) {
  const str = String(s || '').replace(/\s+/g, ' ').trim();
  if (!str) return '';
  return str.split(' ').map((w, i) => {
    const bare = w.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (KEEP_UPPER.has(bare) && bare !== 'AG') return w.toUpperCase().replace(/^INC$/, 'Inc').replace(/^INC\.$/, 'Inc.');
    if (bare === 'AG') return w.replace(/ag/i, 'Ag');
    if (/^\d/.test(w)) return w.toUpperCase().replace(/(\d)(ST|ND|RD|TH)\b/, (_, d, s2) => d + s2.toLowerCase());
    if (/^[A-Z]{1,3}$/.test(bare) && !/[AEIOUY]/.test(bare)) return w.toUpperCase();
    const lw = w.toLowerCase();
    if (i > 0 && SMALL.has(lw)) return lw;
    return lw.replace(/(^|[-/(&])([a-z])/g, (_, p, c) => p + c.toUpperCase())
      .replace(/^Mc([a-z])/, (_, c) => 'Mc' + c.toUpperCase());
  }).join(' ').replace(/\bInc\b/g, 'Inc');
}
// Keep a mixed-case name as the business wrote it; title-case ALL CAPS names.
function displayName(name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (!n) return '';
  return n === n.toUpperCase() ? titleCase(n) : n;
}

function normCity(c) {
  let s = String(c || '').toUpperCase().trim();
  s = s.replace(/\bST\.?\s/g, 'SAINT ').replace(/\bFT\.?\s/g, 'FORT ').replace(/\bMT\.?\s/g, 'MOUNT ');
  s = s.replace(/\bCH$/, 'COURT HOUSE').replace(/\bSPGS\b/, 'SPRINGS').replace(/\bJCT\b/, 'JUNCTION');
  return s.replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trim();
}
function displayCity(c) {
  const s = String(c || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const fixed = s.toUpperCase().replace(/\bCH$/, 'Court House');
  return titleCase(fixed);
}

// Key used for dedupe: name with legal suffixes, punctuation and spacing removed.
function nameKey(n) {
  return String(n || '').toUpperCase()
    .replace(/&/g, ' AND ').replace(/\bU\s?S\s?A\b/g, 'USA')
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\b(L\s?L\s?C|LC|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LLP|LP|PLLC|THE|DBA)\b/g, ' ')
    .replace(/\s+/g, '');
}
function phoneDigits(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  // NANP: area code and exchange start 2-9, area code is not an N11 service code.
  return d.length === 10 && /^[2-9]\d\d[2-9]/.test(d) && !/^[2-9]11/.test(d) ? d : '';
}
function formatPhone(p) {
  const d = phoneDigits(p);
  return d ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : '';
}
function cleanWebsite(w) {
  let s = String(w || '').trim();
  if (!s) return '';
  s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, 'www.').replace(/\/+$/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(s)) return '';
  if (/facebook\.com|instagram\.com|tiktok\.com|youtube\.com|x\.com|twitter\.com/i.test(s)) return s; // social pages are a business's public page too
  return s.toLowerCase();
}
function cleanEmail(e) {
  const s = String(e || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(s) ? s : '';
}
function slugify(t) {
  return String(t || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

module.exports = {
  STATES, stateAbbr, SERVICES, SERVICE_SLUG, serviceKeys, makerClass, cleanMaker, looksLikePerson, personDisplay,
  notForHireReason, titleCase, displayName, normCity, displayCity, nameKey, phoneDigits, formatPhone,
  cleanWebsite, cleanEmail, slugify, AG_DRONE_MAKERS, MANNED_MAKERS
};
