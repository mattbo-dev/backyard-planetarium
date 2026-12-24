// Data, places, time zones, positions and the sky-brightness model. No drawing in here.
const DEG = Math.PI / 180, A = window.Astronomy;
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, f) => a + (b - a) * f;
const log10 = Math.log10;
const MINOR = new Set('a an the and but or nor of in on to from by with at for as vs'.split(' '));
// Title Case For Labels, With Short Words Left Small. Sentences are not passed through this.
const tc = s => String(s).split(' ').map((w, i, a) => i && i < a.length - 1 && MINOR.has(w) && !/[:.]$/.test(a[i - 1]) ? w : w.replace(/\p{L}/u, c => c.toUpperCase())).join(' ');

const HOME = { name: 'Lebanon, KS', zip: '66952', lat: 39.808, lon: -98.556 };
const S = {
  place: HOME, live: true, anchor: Date.now(), off: 0, range: 60, speed: 8,
  az: 180, alt: 33, fov: 82, red: true, dim: 0, text: 1,
  lp: 'on', lpAdj: 0, split: .5,
  cloud: true, cloudClear: 35, manual: null,
  lines: true, cnames: true, snames: true, mw: true, planets: true, messier: true,
  grid: false, ecliptic: false, radiants: true, sats: true, trees: true, paths: true, moonlight: true, daystars: true,
  saved: []
};
const KEEP = ['place','range','speed','red','dim','text','lpAdj','cloud','cloudClear','manual','lines','cnames','snames','mw','planets','messier','grid','ecliptic','radiants','sats','trees','paths','moonlight','daystars','saved'];
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} } };
function save() { store.set('planetarium', Object.fromEntries(KEEP.map(k => [k, S[k]]))) }

// ---------- data files ----------
const FILES = { stars: 157, starnames: 19, cons: 10, messier: 3, mw: 47, lp_us: 668, lp_world: 828, zips: 641, zip_lp: 49, states: 22, world: 28, cities: 700 };
async function fetchData(name) {
  if (!window.PD?.[name]) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'data/' + name + '.js'; s.onload = ok; s.onerror = () => no(Error(name)); document.head.append(s) });
  const b = atob(PD[name]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  PD[name] = 1;
  return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const txt = u => new TextDecoder().decode(u);
const vec = (raDeg, decDeg) => { const r = raDeg * DEG, d = decDeg * DEG; return [Math.cos(d) * Math.cos(r), Math.cos(d) * Math.sin(r), Math.sin(d)] };

let STAR = null, CONS = [], MESS = [], MW = null, LPUS = null, LPW = null, ZIP = null, LINES = { states: [], world: [] };
const INDEX = [];   // everything that can be searched or selected
const CONNAME = {};

function readStars(u) {
  const n = u.length / 11, ra = new Int32Array(u.buffer.slice(0, n * 4)), de = new Int32Array(u.buffer.slice(n * 4, n * 8)), mg = new Int16Array(u.buffer.slice(n * 8, n * 10)), bv = new Int8Array(u.buffer.slice(n * 10));
  const v = new Float32Array(n * 3), m = new Float32Array(n), c = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const a = vec(ra[i] / 1e4, de[i] / 1e4); v.set(a, i * 3); m[i] = mg[i] / 100; const b = bv[i] / 50; c[i] = b < 0 ? 0 : b < .3 ? 1 : b < .6 ? 2 : b < 1 ? 3 : b < 1.4 ? 4 : 5 }
  STAR = { n, v, m, c, ra, de, names: {} };
}
const GREEK = { 'α': 'Alpha', 'β': 'Beta', 'γ': 'Gamma', 'δ': 'Delta', 'ε': 'Epsilon', 'ζ': 'Zeta', 'η': 'Eta', 'θ': 'Theta', 'ι': 'Iota', 'κ': 'Kappa', 'λ': 'Lambda', 'μ': 'Mu', 'ν': 'Nu', 'ξ': 'Xi', 'ο': 'Omicron', 'π': 'Pi', 'ρ': 'Rho', 'σ': 'Sigma', 'τ': 'Tau', 'υ': 'Upsilon', 'φ': 'Phi', 'χ': 'Chi', 'ψ': 'Psi', 'ω': 'Omega' };
const MTYPE = { s: 'Spiral galaxy', e: 'Elliptical galaxy', s0: 'Lenticular galaxy', sd: 'Dwarf galaxy', i: 'Irregular galaxy', gg: 'Galaxy', g: 'Galaxy', gc: 'Globular cluster', oc: 'Open cluster', en: 'Nebula', bn: 'Nebula', sfr: 'Star-forming nebula', rn: 'Reflection nebula', pn: 'Planetary nebula', snr: 'Supernova remnant', ds: 'Double star', star: 'Star pattern', '**': 'Double star' };

async function loadSky(step) {
  readStars(await fetchData('stars')); step('stars');
  const cons = JSON.parse(txt(await fetchData('cons')));
  for (const [id, la, en, rank, ra, de, lines] of cons) {
    CONNAME[id] = la;
    const o = { kind: 'con', id, name: la, en, rank, v: vec(ra, de), lines: lines.map(l => l.map(p => vec(p[0], p[1]))) };
    CONS.push(o); INDEX.push(o);
  }
  step('cons');
  const nm = JSON.parse(txt(await fetchData('starnames')));
  for (const k in nm) {
    const [name, by, con] = nm[k], i = +k, m = by.match(/^(\D)(\d|[¹²³])*$/), long = by && ((GREEK[by[0]] || by) + by.slice(GREEK[by[0]] ? 1 : by.length) + ' in ' + (CONNAME[con] || con));
    const o = { kind: 'star', i, name: name || long, alt: name ? long : '', con: CONNAME[con] || '', mag: STAR.m[i], v: Array.from(STAR.v.subarray(i * 3, i * 3 + 3)), proper: !!name };
    STAR.names[i] = o; INDEX.push(o);
  }
  step('starnames');
  for (const [id, alt, type, mag, dim, ngc, ra, de] of JSON.parse(txt(await fetchData('messier')))) {
    const o = { kind: 'dso', id, name: alt ? alt + (/(nebula|cluster|galaxy|pleiades|cloud)/i.test(alt) || alt === 'Pleiades' ? '' : '') : id, label: id, alt: alt ? id : ngc, type: MTYPE[type] || 'Deep-sky object', t: type, mag: +mag, dim, v: vec(ra, de) };
    MESS.push(o); INDEX.push(o);
  }
  step('messier');
  MW = await fetchData('mw'); step('mw');
}
function undelta(u, h, w) { for (let r = 0; r < h; r++) for (let c = 1, i = r * w + 1; c < w; c++, i++) u[i] = (u[i] + u[i - 1]) & 255; return u }
async function loadPlaces(step) {
  const [z, zl] = [txt(await fetchData('zips')).split('\n'), await fetchData('zip_lp')]; step('zips'); step('zip_lp');
  ZIP = z.map((l, i) => { const [zip, la, lo, city, st] = l.split('|'); return { zip, lat: la / 1000, lon: lo / 1000, name: city + ', ' + st, key: (city + ', ' + st).toLowerCase(), lp: q2r(zl[i]) } });
  LPUS = undelta(await fetchData('lp_us'), 780, 1800); step('lp_us');
  LPW = undelta(await fetchData('lp_world'), 1120, 2880); step('lp_world');
  for (const k of ['states', 'world']) { LINES[k] = JSON.parse(txt(await fetchData(k))).map(l => { const o = new Float32Array(l.length); let x = 0, y = 0; for (let i = 0; i < l.length; i += 2) { x += l[i]; y += l[i + 1]; o[i] = x / 100; o[i + 1] = y / 100 } return o }); step(k) }
}

// ---------- cities outside the US (GeoNames, 15,000 people and up, biggest first) ----------
let CITY = null;
const fold = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ı/g, 'i').replace(/đ/g, 'd').replace(/-/g, ' ').replace(/[^a-z0-9 ]/g, '').trim();
async function loadCities() {
  const dn = new Intl.DisplayNames(['en'], { type: 'region' }), cn = {};
  CITY = txt(await fetchData('cities')).split('\n').map(l => { const [n, alt, cc, la, lo, pop] = l.split('|'), c = cn[cc] ||= dn.of(cc) || cc; return { name: n + ', ' + c, key: fold(n), alt: alt ? alt.split(',') : [], cc: cc.toLowerCase(), country: fold(c), lat: +la, lon: +lo, pop: +pop } });
}
function edits(a, b, max) {           // letters to change, add, drop or swap to turn a into b
  if (Math.abs(a.length - b.length) > max) return 9; let p2, p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; let lo = i; for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); if (p2 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c.push(v); if (v < lo) lo = v } if (lo > max) return 9; p2 = p; p = c }
  return p[b.length];
}
function findPlaces(text) {           // US and world matches together, exact big cities first
  const [a, ...rest] = text.split(','), q = fold(a), where = fold(rest.join(' ')); if (q.length < 3) return [];
  const world = [], us = [], seen = new Set(), okC = c => !where || c.country.startsWith(where) || c.cc === where;
  for (const c of CITY || []) { if (!okC(c)) continue; const s = c.key === q ? 0 : c.alt.includes(q) ? 1 : c.key.startsWith(q) ? 2 : c.alt.some(x => x.startsWith(q)) ? 3 : 9; if (s < 9) world.push([s, c]) }
  const uq = text.trim().toLowerCase().replace(/\s*,\s*/, ', '); for (const z of ZIP || []) if (z.key.startsWith(uq) && !seen.has(z.key)) { seen.add(z.key); us.push(z); if (us.length > 7) break }
  world.sort((x, y) => x[0] - y[0] || y[1].pop - x[1].pop); const top = world.filter(w => w[0] < 2 && w[1].pop >= 200 || w[0] === 2 && w[1].pop >= 1000).map(w => w[1]).slice(0, 4), more = world.map(w => w[1]).filter(c => !top.includes(c));
  const L = [...top, ...us.slice(0, more.length ? 5 : 8), ...more].slice(0, 9); if (L.length || q.length < 4) return L;
  const max = q.length < 7 ? 1 : 2, close = []; // nothing matched, so allow for a typo
  for (const c of CITY || []) { if (!okC(c)) continue; let d = 9; for (const k of [c.key, ...c.alt]) if (k[0] === q[0]) d = Math.min(d, edits(q, k, max)); if (d <= max) close.push([d - Math.log10(c.pop + 1) / 4, c]) }
  if (!where || where.length === 2) for (const z of ZIP || []) { const k = z.key.slice(0, -4); if (k[0] !== q[0] || seen.has(z.key) || where && !z.key.endsWith(where)) continue; seen.add(z.key); const d = edits(q, k, max); if (d <= max) close.push([d - 1, z]) }
  return close.sort((x, y) => x[0] - y[0]).slice(0, 6).map(x => x[1]);
}
function nearestCity(la, lo) { let best = null, bs = 1e9; for (const c of CITY || []) { if (Math.abs(c.lat - la) > .4) continue; const d = km(la, lo, c.lat, c.lon), s = d / (1 + log10(c.pop + 1)); if (d < 30 && s < bs) { bs = s; best = { ...c, km: d } } } return best }

// ---------- light pollution (artificial / natural zenith brightness) ----------
const q2r = q => (5 / 195) * (Math.exp(.039 * q) - 1);
const inUS = (la, lo) => la >= 24.05 && la < 49.95 && lo >= -125.95 && lo < -66.05;
function lpCell(la, lo) {           // nearest grid value, coded
  if (inUS(la, lo)) return LPUS[Math.floor((la - 24) * 30) * 1800 + Math.floor((lo + 126) * 30)];
  if (la < -65 || la >= 75) return 0;
  return LPW[Math.floor((la + 65) * 8) * 2880 + Math.floor((((lo + 180) % 360 + 360) % 360) * 8) % 2880];
}
function lpAt(la, lo) {
  if (!LPW) return null;
  const s = inUS(la, lo) ? 1 / 30 : 1 / 8, fy = la / s - .5, fx = lo / s - .5, y = Math.floor(fy), x = Math.floor(fx), a = fy - y, b = fx - x;
  const g = (j, i) => q2r(lpCell((j + .5) * s, (i + .5) * s));
  return lerp(lerp(g(y, x), g(y, x + 1), b), lerp(g(y + 1, x), g(y + 1, x + 1), b), a);
}
const placeLP = () => (S.place.lp ?? lpAt(S.place.lat, S.place.lon) ?? 0) * Math.pow(2, S.lpAdj);
// Which directions glow: nearby brightness, weighted by distance (Walker's law, d^-2.5)
let DOME = new Float32Array(72).fill(1);
function buildDomes() {
  if (!LPW) return;
  const { lat, lon } = S.place, us = inUS(lat, lon), st = us ? 1 / 30 : 1 / 8, R = 160, d = new Float64Array(72), cl = Math.cos(lat * DEG);
  const nY = Math.ceil(R / 111 / st), nX = Math.ceil(R / 111 / cl / st);
  for (let j = -nY; j <= nY; j++) for (let i = -nX; i <= nX; i++) {
    const y = j * st * 111, x = i * st * 111 * cl, r = Math.hypot(x, y); if (r > R || r < 4) continue;
    d[Math.floor(((Math.atan2(x, y) / DEG + 360) % 360) / 5) % 72] += q2r(lpCell(lat + j * st, lon + i * st)) * cl / Math.pow(r + 6, 2.5);
  }
  const o = new Float32Array(72); let sum = 0;
  for (let i = 0; i < 72; i++) { let s = 0, w = 0; for (let k = -6; k <= 6; k++) { const g = Math.exp(-(k * k) / 8); s += d[(i + k + 72) % 72] * g; w += g } o[i] = s / w; sum += o[i] }
  sum /= 72; DOME = o.map(x => sum > 0 ? clamp(x / sum, .15, 4) : 1);
}
const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], CSHORT = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const dirWord = az => COMPASS[Math.round(((az % 360 + 360) % 360) / 45) % 8], dirShort = az => CSHORT[Math.round(((az % 360 + 360) % 360) / 45) % 8];
function km(a, b, c, d) { const x = (d - b) * Math.cos((a + c) / 2 * DEG), y = c - a; return Math.hypot(x, y) * 111.2 }
function nearestZip(la, lo) { let best = null, bd = 1e9; if (ZIP) for (const z of ZIP) { if (Math.abs(z.lat - la) > .5) continue; const d = km(la, lo, z.lat, z.lon); if (d < bd) { bd = d; best = z } } return best && { ...best, km: bd } }
function darkerPlaces() {            // nearest cells that beat given brightness levels
  const { lat, lon } = S.place, here = S.place.lp ?? lpAt(lat, lon); if (here == null) return [];
  const us = inUS(lat, lon), st = us ? 1 / 30 : 1 / 8, out = [], cl = Math.cos(lat * DEG), n = Math.ceil(420 / 111 / st);
  const want = [here / 2, here / 5, .33, .1].filter((x, i, a) => x < here * .7 && x > .05), best = want.map(() => ({ d: 1e9 }));
  for (let j = -n; j <= n; j++) for (let i = -Math.ceil(n / cl); i <= n / cl; i++) {
    const la = lat + j * st, lo = lon + i * st, d = Math.hypot(j * st * 111.2, i * st * 111.2 * cl); if (d > 420) continue;
    if (us && !inUS(la, lo)) continue;
    let r = -1; for (let k = 0; k < want.length; k++) if (d < best[k].d) { if (r < 0) r = q2r(lpCell(la, lo)); if (r <= want[k]) best[k] = { d, la, lo, r } }
  }
  best.sort((a, b) => a.d - b.d);
  for (const b of best) { if (b.d > 1e8 || out.some(o => km(o.lat, o.lon, b.la, b.lo) < 12)) continue; const zz = nearestZip(b.la, b.lo), z = zz && zz.km < 20 ? zz : nearestCity(b.la, b.lo) || zz; if (us && (!z || z.km > 20)) continue; out.push({ lat: +b.la.toFixed(3), lon: +b.lo.toFixed(3), name: z && z.km < 30 ? 'Near ' + z.name : b.la.toFixed(2) + ', ' + b.lo.toFixed(2), km: b.d, r: b.r, dir: dirWord(Math.atan2((b.lo - lon) * cl, b.la - lat) / DEG) }) }
  return out;
}
const sqm = ratio => 22 - 2.5 * log10(ratio);
const nelm = ratio => 7.93 - 5 * log10(Math.pow(10, 4.316 - sqm(ratio) / 5) + 1);
const lpWords = r => r < .1 ? 'Pristine. The Milky Way shows structure right down to the horizon.' : r < .35 ? 'Very dark. The Milky Way is bright and detailed.' : r < 1 ? 'Dark country sky. The Milky Way is obvious.' : r < 3 ? 'Rural edge. The Milky Way shows overhead but fades low down.' : r < 9 ? 'Outer suburbs. The Milky Way is faint, and only overhead on the clearest nights.' : r < 27 ? 'Bright suburbs. No Milky Way, but the main constellations are easy.' : 'City sky. The Moon, planets and brightest stars only.';

// ---------- time zones ----------
const fcache = {};
const tzOf = p => { try { return tzlookup(p.lat, p.lon) } catch { return 'UTC' } };
let TZ = tzOf(HOME);
function F(ms, opt, tz = TZ) { const k = tz + JSON.stringify(opt); return (fcache[k] ||= new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opt })).format(ms) }
const fT = (ms, tz) => ms == null ? '—' : F(+ms, { hour: 'numeric', minute: '2-digit' }, tz);
const fD = (ms, tz) => F(+ms, { weekday: 'short', month: 'short', day: 'numeric' }, tz);
const fDY = (ms, tz) => F(+ms, { month: 'short', day: 'numeric', year: 'numeric' }, tz);
const fZ = ms => F(+ms, { timeZoneName: 'short' }).split(', ').pop();
function wall(ms, tz = TZ) { const p = {}; for (const x of (fcache['w' + tz] ||= new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })).formatToParts(ms)) p[x.type] = +x.value; return p }
function unwall(y, mo, d, h = 0, mi = 0, tz = TZ) { const want = Date.UTC(y, mo - 1, d, h, mi); let t = want; for (let k = 0; k < 3; k++) { const w = wall(t, tz); t += want - Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute) } return t }

// ---------- positions ----------
const obsOf = p => new A.Observer(clamp(p.lat, -89.9, 89.9), p.lon, 100);
let OBS = obsOf(HOME);
const now = () => S.anchor + S.off * 6e4;
const BODIES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const BODY = {}; for (const b of BODIES) INDEX.push(BODY[b] = { kind: 'body', name: b, mag: 0 });
const rot = (R, v) => [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]];
const altaz = h => ({ alt: Math.asin(clamp(h[2], -1, 1)) / DEG, az: (Math.atan2(-h[1], h[0]) / DEG + 360) % 360 });
const hv = (az, alt) => { const a = az * DEG, l = alt * DEG; return [Math.cos(l) * Math.cos(a), -Math.cos(l) * Math.sin(a), Math.sin(l)] };
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l] };
const xyz = v => [v.x, v.y, v.z], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sep = (a, b) => Math.acos(clamp(dot(a, b), -1, 1)) / DEG;
const matAt = (ms, obs = OBS) => A.Rotation_EQJ_HOR(A.MakeTime(new Date(ms)), obs).rot;
function bodyVec(b, ms, obs = OBS) { return unit(xyz(A.Equator(b, new Date(ms), obs, false, true).vec)) }
function bodyAA(b, ms, obs = OBS) { const x = altaz(rot(matAt(ms, obs), bodyVec(b, ms, obs))); x.alt += x.alt > -1.5 ? A.Refraction('normal', x.alt) : 0; return x }

const NOW = { ms: 0, R: null, b: {}, obsc: 0 };
let magAt = 0;
function compute(ms) {
  NOW.ms = ms; NOW.R = matAt(ms);
  const T = A.MakeTime(new Date(ms)), fresh = Math.abs(ms - magAt) > 18e5; if (fresh) magAt = ms;
  for (const b of BODIES) {
    const eq = A.Equator(b, T, OBS, false, true), o = BODY[b];
    o.v = unit(xyz(eq.vec)); o.dist = eq.dist; let aa = altaz(rot(NOW.R, o.v)); if (aa.alt > -1.5) aa.alt += A.Refraction('normal', aa.alt);
    o.aa = aa; o.h = hv(aa.az, aa.alt);
    if (fresh || o.ill == null) { const i = A.Illumination(b, T); o.mag = i.mag; o.ill = i.phase_fraction; o.phase = i.phase_angle }
  }
  o_eclipse(T); buildLight(); if (typeof satNow === 'function') satNow(ms);
}
const radius = o => ({ Sun: 695700, Moon: 1737.4, Mercury: 2440, Venus: 6052, Mars: 3390, Jupiter: 69911, Saturn: 58232, Uranus: 25362, Neptune: 24622 })[o.name] / (o.dist * 149597870.7) / DEG;
function o_eclipse() {               // fraction of the Sun's disc the Moon hides right now
  const s = BODY.Sun, m = BODY.Moon, d = sep(s.v, m.v), r = radius(s), R = radius(m); NOW.sunMoon = d;
  if (d >= r + R) return NOW.obsc = 0; if (d <= Math.abs(R - r)) return NOW.obsc = R >= r ? 1 : (R / r) ** 2;
  const a = Math.acos((d * d + r * r - R * R) / (2 * d * r)), b = Math.acos((d * d + R * R - r * r) / (2 * d * R));
  NOW.obsc = (r * r * (a - Math.sin(2 * a) / 2) + R * R * (b - Math.sin(2 * b) / 2)) / (Math.PI * r * r);
}

// ---------- sky brightness by direction, in units of the natural night sky ----------
const NAZ = 72, NAL = 25, L_LP = new Float32Array(73 * NAL), L_MO = new Float32Array(73 * NAL), L_TW = new Float32Array(73 * NAL);
const TWI = [[-90, -4], [-18, -1.6], [-15, 0], [-12, .95], [-9, 2.2], [-6, 3.6], [-3, 5], [0, 6], [5, 6.6], [20, 7], [90, 7.2]];
const table = (t, x) => { let i = 1; while (i < t.length - 1 && x > t[i][0]) i++; const [a, b] = [t[i - 1], t[i]]; return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]), 0, 1)) };
const airmass = alt => { const s = Math.sin(Math.max(alt, 0) * DEG); return 1 / (s + .025 * Math.exp(-11 * s)) };
function buildLight() {
  const sun = BODY.Sun.aa, mo = BODY.Moon, P = placeLP(), tw = Math.pow(10, table(TWI, sun.alt)) * Math.max(1 - NOW.obsc, 1e-4), low = clamp((sun.alt + 20) / 14, 0, 1) * clamp((14 - sun.alt) / 12, 0, 1);
  const pa = Math.abs(mo.phase), up = clamp((mo.aa.alt + .8) / 3, 0, 1), full = S.moonlight ? 28 * Math.pow(10, -.4 * (.026 * pa + 4e-9 * pa ** 4)) * Math.pow(10, -.0688 * (airmass(mo.aa.alt) - 1)) * up : 0;
  for (let j = 0; j < NAL; j++) {
    const alt = j * 90 / (NAL - 1), sa = Math.sin(alt * DEG), X = Math.min(airmass(alt), 12), x = (1 - sa) ** 2, path = 1 - Math.pow(10, -.0688 * X);
    for (let i = 0; i <= NAZ; i++) {
      const k = j * 73 + i, az = i * 5, h = hv(az, alt);
      L_LP[k] = P * (1 + 3.2 * x * DOME[i % 72]);
      const r = sep(h, mo.h); L_MO[k] = full ? full * (229087 * (1.06 + Math.cos(r * DEG) ** 2) + Math.pow(10, 6.15 - r / 40)) / 250800 * path / .1465 : 0;
      L_TW[k] = tw * Math.pow(10, low * 1.1 * (1 - sa) * Math.cos((az - sun.az) * DEG));
    }
  }
}
const lit = { lp: 0, mo: 0, tw: 0 };
function light(az, alt) {            // bilinear lookup into `lit`
  const y = clamp(alt, 0, 89.99) / 90 * (NAL - 1), x = ((az % 360 + 360) % 360) / 5, j = y | 0, i = Math.min(x | 0, 71), b = x - i, a = y - j, k = j * 73 + i;
  const w0 = (1 - a) * (1 - b), w1 = (1 - a) * b, w2 = a * (1 - b), w3 = a * b;
  lit.lp = L_LP[k] * w0 + L_LP[k + 1] * w1 + L_LP[k + 73] * w2 + L_LP[k + 74] * w3;
  lit.mo = L_MO[k] * w0 + L_MO[k + 1] * w1 + L_MO[k + 73] * w2 + L_MO[k + 74] * w3;
  lit.tw = L_TW[k] * w0 + L_TW[k + 1] * w1 + L_TW[k + 73] * w2 + L_TW[k + 74] * w3; return lit;
}
// faintest star visible in a direction, after haze near the horizon
function limitAt(az, alt, lp) { const l = light(az, alt); return nelm(1 + l.mo + l.tw + (lp ? l.lp : 0)) - .22 * (airmass(alt) - 1) }
function countStars(lp) {
  if (!STAR) return 0; const lim = new Float32Array(72 * 18); for (let j = 0; j < 18; j++) for (let i = 0; i < 72; i++) lim[j * 72 + i] = limitAt(i * 5 + 2.5, j * 5 + 2.5, lp);
  let n = 0; const R = NOW.R, v = STAR.v;
  for (let i = 0; i < STAR.n; i++) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2], u = R[0][2] * x + R[1][2] * y + R[2][2] * z; if (u <= .02) continue; const a = altaz([R[0][0] * x + R[1][0] * y + R[2][0] * z, R[0][1] * x + R[1][1] * y + R[2][1] * z, u]); if (STAR.m[i] < lim[Math.min(a.alt / 5 | 0, 17) * 72 + Math.min(a.az / 5 | 0, 71)]) n++ }
  return n;
}

// ---------- night timing ----------
const NCACHE = {};
function night(ms, p = S.place) {    // the night that contains, or next follows, this moment
  const tz = tzOf(p), o = obsOf(p), w = wall(ms, tz), sunUp = bodyAA('Sun', ms, o).alt > -.8;
  let noon = unwall(w.year, w.month, w.day, 12, 0, tz); if (w.hour < 12 && !sunUp) noon -= 864e5;
  const key = noon + '|' + p.lat + '|' + p.lon; if (NCACHE[key]) return NCACHE[key];
  const T = new Date(noon), ms_ = x => x ? +x.date : null;
  const set = ms_(A.SearchRiseSet('Sun', o, -1, T, 1)), rise = set && ms_(A.SearchRiseSet('Sun', o, 1, new Date(set), 1));
  const a = d => ms_(A.SearchAltitude('Sun', o, -1, T, 1, d)), b = d => ms_(A.SearchAltitude('Sun', o, 1, new Date((a(d) ?? noon)), 1, d));
  const n = { noon, set, rise, civil: a(-6), naut: a(-12), dusk: a(-18), dawn: a(-18) ? b(-18) : null, naut2: a(-12) ? b(-12) : null, civil2: a(-6) ? b(-6) : null };
  n.from = n.set ?? noon + 6 * 36e5; n.to = n.rise ?? noon + 18 * 36e5; n.dark = n.dusk ?? n.naut ?? n.civil ?? noon + 12 * 36e5; n.light = n.dawn ?? n.naut2 ?? n.civil2 ?? noon + 12.5 * 36e5;
  return NCACHE[key] = n;
}
function riseSet(o, ms = now()) {
  const T = new Date(ms); let b = o.name;
  if (o.kind !== 'body') { const e = eqOf(o); A.DefineStar('Star1', e.ra / 15, e.dec, 1000); b = 'Star1' }
  const g = d => { try { const x = A.SearchRiseSet(b, OBS, d, T, 1); return x ? +x.date : null } catch { return null } };
  let top = null; try { const h = A.SearchHourAngle(b, OBS, 0, T); top = { t: +h.time.date, alt: h.hor.altitude } } catch {}
  return { rise: g(1), set: g(-1), top };
}
const eqOf = o => ({ ra: (Math.atan2(o.v[1], o.v[0]) / DEG + 360) % 360, dec: Math.asin(o.v[2]) / DEG });
const where = o => o.kind === 'body' && o.aa ? o.aa : o.kind === 'sat' ? o.aa : altaz(rot(NOW.R, o.v));

// ---------- weather ----------
const WX = { state: 'idle', hours: null, src: '', at: 0, key: '' };
async function loadWeather(force) {
  const { lat, lon } = S.place, key = lat.toFixed(2) + ',' + lon.toFixed(2);
  if (!force && WX.key === key && Date.now() - WX.at < 18e5) return;
  WX.key = key; WX.state = 'loading'; WX.hours = null; onWeather();
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high&past_days=1&forecast_days=16&timeformat=unixtime&timezone=GMT`);
    if (!r.ok) throw Error('HTTP ' + r.status); const h = (await r.json()).hourly; if (WX.key !== key) return;
    WX.hours = h.time.map((t, i) => ({ t: t * 1000, c: h.cloud_cover[i], l: h.cloud_cover_low[i], m: h.cloud_cover_mid[i], h: h.cloud_cover_high[i] })).filter(x => x.c != null);
    WX.state = 'live'; WX.src = 'Open-Meteo'; WX.at = Date.now();
  } catch (e) { if (WX.key !== key) return; WX.state = 'none'; WX.at = 0 }
  onWeather();
}
function cloudsAt(ms) {              // {c,l,m,h} in percent, or null when nothing is known
  if (S.manual != null) return { c: S.manual, l: S.manual, m: 0, h: 0, src: 'manual' };
  const H = WX.hours; if (!H?.length) return null; if (ms < H[0].t - 36e5 || ms > H[H.length - 1].t + 36e5) return null;
  let i = H.findIndex(x => x.t > ms); if (i < 0) i = H.length - 1; if (i === 0) i = Math.min(1, H.length - 1); const a = H[Math.max(0, i - 1)], b = H[i], f = b.t === a.t ? 0 : clamp((ms - a.t) / (b.t - a.t), 0, 1);
  return { c: lerp(a.c, b.c, f), l: lerp(a.l, b.l, f), m: lerp(a.m, b.m, f), h: lerp(a.h, b.h, f), src: WX.src };
}

// ---------- space stations ----------
const SATS = [{ kind: 'sat', id: 25544, name: 'Space Station', mag: -3 }, { kind: 'sat', id: 48274, name: 'Tiangong', mag: -1 }];
async function loadSats() {
  if (!window.satellite) return;
  const c = store.get('planetarium-sats') || {};
  for (const s of SATS) {
    let l = c[s.id]; if (!l || Date.now() - l.at > 432e5) try { const r = await fetch(`https://celestrak.org/NORAD/elements/gp.php?CATNR=${s.id}&FORMAT=TLE`); if (r.ok) { const t = (await r.text()).trim().split(/\r?\n/).slice(-2); if (/^1 /.test(t[0]) && /^2 /.test(t[1])) l = c[s.id] = { t, at: Date.now() } } } catch {}
    if (l) { s.rec = satellite.twoline2satrec(l.t[0], l.t[1]); s.epoch = (s.rec.jdsatepoch - 2440587.5) * 864e5 }
  }
  store.set('planetarium-sats', c); if (SATS.some(s => s.rec)) onSats();
}
function satPos(s, ms) {
  if (!s.rec || Math.abs(ms - s.epoch) > 8 * 864e5) return null;
  const d = new Date(ms), p = satellite.propagate(s.rec, d)?.position; if (!p) return null;
  const g = satellite.gstime(d), l = satellite.ecfToLookAngles({ latitude: S.place.lat * DEG, longitude: S.place.lon * DEG, height: .1 }, satellite.eciToEcf(p, g));
  const sv = unit(xyz(A.GeoVector('Sun', d, true))), al = p.x * sv[0] + p.y * sv[1] + p.z * sv[2], perp = Math.sqrt(Math.max(0, p.x ** 2 + p.y ** 2 + p.z ** 2 - al * al));
  return { az: l.azimuth / DEG, alt: l.elevation / DEG, lit: al > 0 || perp > 6378, km: l.rangeSat };
}
function satNow(ms) { for (const s of SATS) { const p = satPos(s, ms); s.aa = p; s.h = p && hv(p.az, p.alt); s.lit = p?.lit } }
function satPasses(from, to) {
  const out = []; for (const s of SATS) { let cur = null; if (!s.rec) continue;
    for (let t = from; t < to; t += 3e4) { const p = satPos(s, t), ok = p && p.alt > 10 && p.lit; if (ok && !cur && A.Horizon(new Date(t), OBS, ...(q => [q.ra, q.dec])(A.Equator('Sun', new Date(t), OBS, true, true))).altitude > -5) continue;
      if (ok) { cur ||= { s, a: t, max: 0, az: p.az }; if (p.alt > cur.max) { cur.max = p.alt; cur.top = t; cur.taz = p.az } cur.b = t; cur.baz = p.az } else if (cur) { if (cur.max > 20) out.push(cur); cur = null } } }
  return out.sort((x, y) => x.a - y.a);
}

// ---------- meteor showers (IMO values) ----------
const SHOWERS = [
  ['Quadrantids', 283.15, 230, 49, 80, 2.1, 1228, 112], ['Lyrids', 32.32, 271, 34, 18, 2.1, 414, 430], ['Eta Aquariids', 45.5, 338, -1, 50, 2.4, 419, 528],
  ['Southern Delta Aquariids', 127.6, 340, -16, 25, 2.5, 712, 823], ['Perseids', 140, 48, 58, 100, 2.2, 717, 824], ['Orionids', 208, 95, 16, 20, 2.5, 1002, 1107],
  ['Leonids', 235.27, 152, 22, 10, 2.5, 1106, 1130], ['Geminids', 262.2, 112, 33, 150, 2.6, 1204, 1220], ['Ursids', 270.7, 217, 76, 10, 3, 1217, 1226]
].map(([name, lam, ra, de, zhr, r, a, b]) => { const o = { kind: 'radiant', name, lam, v: vec(ra, de), zhr, r, on: k => a < b ? k >= a && k <= b : k >= a || k <= b }; INDEX.push(o); return o });
const activeShowers = ms => { const w = wall(ms), k = w.month * 100 + w.day; return SHOWERS.filter(s => s.on(k)) };
