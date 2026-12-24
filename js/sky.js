// Draws the sky on one canvas: stereographic projection, light, clouds, stars, labels.
const cv = $('sky'), cx = cv.getContext('2d', { alpha: false });
let W = 0, H = 0, DPR = 1, K = 1, F0 = [], R0 = [], U0 = [], VM = null, dirty = true, moving = 0, hits = [], sel = null;
const buf = document.createElement('canvas'), bx = buf.getContext('2d'), cbuf = document.createElement('canvas'), cbx = cbuf.getContext('2d');

const PAL = {
  red: { ink: '#e0634a', soft: '#a8402c', line: 'rgba(170,48,30,.42)', grid: 'rgba(140,40,26,.3)', ground: '#050100', tree: '#070101', mark: '#ff8c70', past: 'rgba(200,70,48,.75)', next: 'rgba(200,70,48,.45)', halo: '#0a0201',
    star: Array(6).fill('224,92,68'), body: { Sun: '#d8573c', Moon: '#d0654e', Mercury: '#c8553d', Venus: '#ec7c62', Mars: '#d4482e', Jupiter: '#e47258', Saturn: '#cf6249', Uranus: '#a94a36', Neptune: '#a94a36' }, dark: '#240a06' },
  color: { ink: '#cfc8ba', soft: '#8f8b84', line: 'rgba(120,142,168,.38)', grid: 'rgba(120,130,150,.2)', ground: '#07080a', tree: '#090a0b', mark: '#e6dcc6', past: 'rgba(198,190,170,.7)', next: 'rgba(150,176,196,.55)', halo: '#0a0c10',
    star: ['178,198,235', '196,210,235', '222,224,226', '232,222,196', '232,202,160', '230,176,132'], body: { Sun: '#e6cf92', Moon: '#cbc7bc', Mercury: '#b5aca0', Venus: '#e4decb', Mars: '#d98d64', Jupiter: '#dccaa8', Saturn: '#d3bf8d', Uranus: '#9fc0c2', Neptune: '#8fa6cc' }, dark: '#1b1c20' }
};
const pal = () => PAL[S.red ? 'red' : 'color'];

function setView() {
  const a = S.az * DEG, l = S.alt * DEG, ca = Math.cos(a), sa = Math.sin(a), cl = Math.cos(l), sl = Math.sin(l);
  F0 = [cl * ca, -cl * sa, sl]; R0 = [-sa, -ca, 0]; U0 = [-sl * ca, sl * sa, cl];
  K = Math.min(W, H) / 2 / (2 * Math.tan(clamp(S.fov, .3, 230) * DEG / 4));
  const R = NOW.R; VM = [R0, U0, F0].map(b => [0, 1, 2].map(i => R[i][0] * b[0] + R[i][1] * b[1] + R[i][2] * b[2]));
}
function proj(h) { const f = dot(h, F0); if (f < -.985) return null; const k = 2 * K / (1 + f); return [W / 2 + dot(h, R0) * k, H / 2 - dot(h, U0) * k, f] }
const projE = v => proj(rot(NOW.R, v));
function unproj(px, py) { const X = (px - W / 2) / K, Y = (H / 2 - py) / K, q = X * X + Y * Y, f = (4 - q) / (4 + q), k = 4 / (4 + q), r = X * k, u = Y * k; return [0, 1, 2].map(i => F0[i] * f + R0[i] * r + U0[i] * u) }
const lpSide = px => S.lp === 'on' || S.lp === 'split' && px < S.split * W;
const zoomGain = () => Math.max(0, 1.5 * Math.log2(60 / S.fov));

const TONE_R = [[0, .022], [1.5, .05], [3, .1], [5, .17], [10, .27], [19, .4]], TONE_C = [[0, .036], [1.5, .07], [3, .13], [5, .2], [10, .33], [19, .5]];
const TONE = t => { const o = new Float32Array(400); for (let i = 0; i < 400; i++) o[i] = table(t, i / 20); return o };
const TR = TONE(TONE_R), TC = TONE(TONE_C);
const NOISE = new Float32Array(4096); { let s = 7; for (let i = 0; i < 4096; i++) { s = (s * 16807) % 2147483647; NOISE[i] = s / 2147483647 - .5 } }

function mwAt(h) {                    // Milky Way brightness for a horizontal direction
  const R = NOW.R, x = R[0][0] * h[0] + R[0][1] * h[1] + R[0][2] * h[2], y = R[1][0] * h[0] + R[1][1] * h[1] + R[1][2] * h[2], z = R[2][0] * h[0] + R[2][1] * h[1] + R[2][2] * h[2];
  const fx = ((Math.atan2(y, x) / DEG + 360) % 360) * 2 - .5, fy = (90 - Math.asin(clamp(z, -1, 1)) / DEG) * 2 - .5, i = Math.floor(fx), j = clamp(Math.floor(fy), 0, 358), a = fx - i, b = clamp(fy - j, 0, 1), i0 = (i + 720) % 720, i1 = (i + 1) % 720;
  return ((MW[j * 720 + i0] * (1 - a) + MW[j * 720 + i1] * a) * (1 - b) + (MW[j * 720 + 720 + i0] * (1 - a) + MW[j * 720 + 720 + i1] * a) * b) / 255;
}
function drawLight() {
  const st = moving ? 9 : 5, w = Math.ceil(W / st) + 1, h = Math.ceil(H / st) + 1; if (buf.width !== w || buf.height !== h) { buf.width = w; buf.height = h }
  const im = bx.createImageData(w, h), d = im.data, red = S.red, tone = red ? TR : TC, sun = BODY.Sun, warm = clamp((sun.aa.alt + 12) / 9, 0, 1) * clamp((7 - sun.aa.alt) / 7, 0, 1), showMW = S.mw && MW && sun.aa.alt < -8;
  let p = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++, p += 4) {
    const px = i * st, v = unproj(px, j * st), alt = Math.asin(clamp(v[2], -1, 1)) / DEG; d[p + 3] = 255; if (alt < -4) continue;
    const l = light(Math.atan2(-v[1], v[0]) / DEG, alt), lp = lpSide(px) ? l.lp : 0, sky = 1 + lp + l.mo + l.tw, m = showMW ? mwAt(v) * 4.5 * Math.pow(10, -.09 * (airmass(alt) - 1)) : 0;
    const L = (tone[Math.min(399, 2.5 * log10(sky + m) * 20 | 0)] + .1 * (m / (sky + m)) ** 1.4) * 255, nz = NOISE[(i * 131 + j * 717) & 4095];
    if (red) { d[p] = L + nz; d[p + 1] = L * .13 + nz * .4; d[p + 2] = L * .07; continue }
    const t = sky + m, a = (1 + m) / t, b = lp / t, c = l.tw / t, e = l.mo / t, o = warm ? warm * c * Math.max(0, dot(v, sun.h)) ** 3 * clamp(1 - alt / 28, 0, 1) : 0;
    d[p] = L * (a * .78 + b * 1.06 + c * (.52 + o * .75) + e * .74) + nz; d[p + 1] = L * (a * .84 + b * .92 + c * (.68 + o * .1) + e * .84) + nz; d[p + 2] = L * (a * 1.12 + b * .74 + c * (1.02 - o * .5) + e * 1.04) + nz;
  }
  bx.putImageData(im, 0, 0); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(buf, 0, 0, w * st, h * st);
}

// Clouds: real percentages, invented shapes. One tileable noise field cut at the right quantile.
const CN = 256, CF = new Float32Array(CN * CN), CQ = new Float32Array(101);
{
  const g = new Float32Array(CN * CN); let s = 91; for (let i = 0; i < g.length; i++) { s = (s * 48271) % 2147483647; g[i] = s / 2147483647 }
  const sm = t => t * t * (3 - 2 * t);
  for (let y = 0; y < CN; y++) for (let x = 0; x < CN; x++) { let v = 0, a = .5; for (let f = 8; f <= 128; f *= 2) { const X = x * f / CN, Y = y * f / CN, i = X | 0, j = Y | 0, u = sm(X - i), w = sm(Y - j), q = (m, n) => g[((n % f) * 251 + (m % f) * 7 + f * 31) % g.length]; v += a * lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), w); a *= .52 } CF[y * CN + x] = v }
  const o = Float32Array.from(CF).sort(); for (let i = 0; i <= 100; i++) CQ[i] = o[Math.min(o.length - 1, Math.floor(i / 100 * o.length))];
}
function cf(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, x0 = i & 255, x1 = (i + 1) & 255, y0 = (j & 255) * CN, y1 = ((j + 1) & 255) * CN; return lerp(lerp(CF[y0 + x0], CF[y0 + x1], a), lerp(CF[y1 + x0], CF[y1 + x1], a), b) }
function drawClouds() {
  const c = cloudsAt(NOW.ms); if (!S.cloud || !c || c.c < 1) return;
  const op = 1 - S.cloudClear / 100; if (op <= 0) return;
  const st = moving ? 9 : 5, w = Math.ceil(W / st) + 1, h = Math.ceil(H / st) + 1; if (cbuf.width !== w || cbuf.height !== h) { cbuf.width = w; cbuf.height = h }
  let ly = [[c.l, 34, .95, 0], [c.m, 20, .75, 71], [c.h, 11, .5, 143]]; if (c.c > Math.max(c.l, c.m, c.h) + 25) ly[0][0] = c.c; ly = ly.filter(l => l[0] >= 2).map(([p, sc, a, o]) => [CQ[Math.round(100 - clamp(p, 0, 100))], sc, a, o, p >= 99]);
  const im = cbx.createImageData(w, h), d = im.data, red = S.red, tone = red ? TR : TC, dr = (NOW.ms / 6e4) % 1e5 * .05; let p = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++, p += 4) {
    const px = i * st, v = unproj(px, j * st); if (v[2] < -.03) continue; const z = 1 / (Math.max(v[2], 0) + .09), E = -v[1] * z, N = v[0] * z; let clear = 1;
    for (const [q, sc, a, o, all] of ly) { const n = cf(E * sc + o - dr * sc / 20, N * sc + o), k = all ? 1 : clamp((n - q) / .07 + .5, 0, 1); clear *= 1 - a * k * k * (3 - 2 * k) * (all ? .8 + n * .3 : 1) }
    const A_ = (1 - clear) * op; if (A_ < .004) continue;
    const l = light(Math.atan2(-v[1], v[0]) / DEG, Math.asin(clamp(v[2], -1, 1)) / DEG), lp = lpSide(px) ? l.lp * 2.6 : 0, t = .35 + lp + l.mo * 1.1 + l.tw * .75, L = tone[Math.min(399, Math.max(0, 2.5 * log10(t + .65)) * 20 | 0)] * 255 * (l.tw > 1e4 ? 1.25 : 1.05);
    if (red) { d[p] = L; d[p + 1] = L * .13; d[p + 2] = L * .07 } else { const b = lp / t; d[p] = L * (.9 + b * .16); d[p + 1] = L * (.92 - b * .02); d[p + 2] = L * (.98 - b * .26) }
    d[p + 3] = A_ * 255;
  }
  cbx.putImageData(im, 0, 0); cx.drawImage(cbuf, 0, 0, w * st, h * st);
}

const tree = az => { const a = az * DEG; return .9 + .55 * Math.sin(a * 7 + 1) + .4 * Math.sin(a * 17 + 2) + .3 * Math.sin(a * 41) + .28 * Math.abs(Math.sin(a * 96 + Math.sin(a * 13) * 3)) + .2 * Math.abs(Math.sin(a * 171)) };
function drawGround(P) {
  const g = new Path2D(); g.rect(-9, -9, W + 18, H + 18); const st = S.fov < 25 ? .5 : 1; let first = 1;
  for (let i = 0; i <= 360; i += st) { const p = proj(hv(S.az + 180 + i, S.trees ? Math.max(.1, tree((S.az + 180 + i) % 360)) : 0)); if (!p) continue; const x = clamp(p[0], -4e5, 4e5), y = clamp(p[1], -4e5, 4e5); first ? g.moveTo(x, y) : g.lineTo(x, y); first = 0 }
  g.closePath(); cx.fillStyle = P.tree; cx.fill(g, 'evenodd');
}
const font = (px, w = 400) => `${w} ${Math.round(px * S.text)}px "Atkinson Hyperlegible Next","Atkinson Hyperlegible",system-ui,sans-serif`;
let boxes = [];
function label(t, x, y, col, px, o = {}) {
  cx.font = font(px, o.w || 400); const w = cx.measureText(t).width, h = px * S.text; let X = o.c ? x - w / 2 : x, Y = y;
  if (X < 4 || X + w > W - 4) { if (o.c) return; X = x - w - 16 } if (Y < h || Y > H - 4) return;
  const b = [X - 3, Y - h, X + w + 3, Y + 4]; if (!o.force && boxes.some(q => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1])) return; boxes.push(b);
  cx.lineWidth = 3; cx.strokeStyle = pal().halo; cx.globalAlpha = .7; cx.strokeText(t, X, Y); cx.globalAlpha = 1; cx.fillStyle = col; cx.fillText(t, X, Y); return true;
}
function polyline(pts, col, w, dash) { cx.beginPath(); let on = 0; for (const p of pts) { if (!p || p[2] < -.6) { on = 0; continue } on ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]); on = 1 } cx.strokeStyle = col; cx.lineWidth = w; cx.setLineDash(dash || []); cx.stroke(); cx.setLineDash([]) }

// 0..1: how strongly to hint at stars that daylight is hiding. Tours stay realistic.
const ghost = () => S.daystars && !tour ? clamp((BODY.Sun.aa.alt + 12) / 11, 0, 1) : 0;
function drawGrid(P) {
  const L = (f, a, b, n = 60) => { const o = []; for (let i = 0; i <= n; i++) o.push(proj(f(lerp(a, b, i / n)))); return o };
  if (S.grid) { for (let a = 15; a < 90; a += 15) polyline(L(z => hv(z, a), 0, 360, 120), P.grid, 1); for (let z = 0; z < 360; z += 30) polyline(L(a => hv(z, a), 0, 88), P.grid, 1);
    for (const a of [30, 60]) { const p = proj(hv(S.az, a)); if (p && p[2] > 0) label(a + '° up', p[0] + 5, p[1] - 4, P.soft, 13) } }
  if (S.ecliptic) { const e = 23.4393 * DEG; polyline(L(q => { const l = q * DEG; return rot(NOW.R, [Math.cos(l), Math.sin(l) * Math.cos(e), Math.sin(l) * Math.sin(e)]) }, 0, 360, 120), P.next, 1.2, [2, 6]) }
}
function drawCons(P) {
  const night = limitAt(180, 70, S.lp === 'on') > 0, g = ghost(); if (!night && !g) return; cx.globalAlpha = night ? 1 : g * .85;
  if (S.lines) { const dots = []; cx.beginPath(); for (const c of CONS) for (const l of c.lines) { let on = 0; for (const v of l) { const h = rot(NOW.R, v), p = h[2] > -.12 ? proj(h) : null; if (!p || p[2] < -.5) { on = 0; continue } on ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]); on = 1; dots.push(p) } } cx.strokeStyle = P.line; cx.lineWidth = 1; cx.stroke(); cx.fillStyle = P.line; for (const p of dots) cx.fillRect(p[0] - 1.3, p[1] - 1.3, 2.6, 2.6) }
  cx.globalAlpha = 1;
}
function drawStars(P) {
  const v = STAR.v, m = STAR.m, c = STAR.c, n = STAR.n, [a, b, f] = VM, up = [NOW.R[0][2], NOW.R[1][2], NOW.R[2][2]], gain = zoomGain();
  const hdir = [NOW.R[0][0], NOW.R[1][0], NOW.R[2][0]], wdir = [NOW.R[0][1], NOW.R[1][1], NOW.R[2][1]];
  const maxLim = nelm(1) + gain, sz = Math.min(1.35, .85 + Math.min(W, H) / 2600) * (S.fov < 30 ? 1.25 : 1); let last = ''; const lab = [], g = ghost(), gOn = Math.min(4, nelm(1 + placeLP())) + gain, gOff = 4 + gain;
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    const mag = m[i]; if (mag > maxLim) break; const x = v[k], y = v[k + 1], z = v[k + 2], u = up[0] * x + up[1] * y + up[2] * z; if (u < 0) continue;
    const q = f[0] * x + f[1] * y + f[2] * z; if (q < -.6) continue; const s = 2 * K / (1 + q), px = W / 2 + (a[0] * x + a[1] * y + a[2] * z) * s, py = H / 2 - (b[0] * x + b[1] * y + b[2] * z) * s; if (px < -4 || py < -4 || px > W + 4 || py > H + 4) continue;
    const alt = Math.asin(Math.min(1, u)) / DEG, az = Math.atan2(-(wdir[0] * x + wdir[1] * y + wdir[2] * z), hdir[0] * x + hdir[1] * y + hdir[2] * z) / DEG, d = limitAt(az, alt, lpSide(px)) + gain - mag, hid = d < 0; if (hid && (!g || mag > (lpSide(px) ? gOn : gOff) - .22 * (airmass(alt) - 1))) continue;
    const r = clamp((5.4 - mag + gain * .5) * .58, .6, 5) * sz, al = hid ? .5 * g : Math.min(1, .28 + d * .3), col = `rgba(${P.star[c[i]]},${(Math.round(al * 10) / 10)})`; if (col !== last) cx.fillStyle = last = col;
    if (r < 1.05) cx.fillRect(px - r, py - r, r * 2, r * 2); else { cx.beginPath(); cx.arc(px, py, r, 0, 7); cx.fill(); if (mag < 1.3 && !hid) { cx.globalAlpha = .13; cx.beginPath(); cx.arc(px, py, r * 2.6, 0, 7); cx.fill(); cx.globalAlpha = 1 } }
    const N = STAR.names[i]; if (N) { hits.push([px, py, r + 6, N, mag]); if (S.snames && N.proper && mag < (S.fov > 120 ? 1 : S.fov > 60 ? 1.7 : S.fov > 30 ? 3.2 : 6)) lab.push([N.name, px + r + 5, py + 4]) }
  }
  return lab;
}
function drawDisc(o, P, extra) {
  const p = proj(o.h); if (!p || p[2] < -.3 || o.aa.alt < -1) return null; const trueR = radius(o) * DEG * K * (2 / (1 + p[2])) ; return { p, trueR };
}
function limbAngle(o) {               // on-screen direction from the Moon toward the Sun
  const s = BODY.Sun.h, t = unit([0, 1, 2].map(i => o.h[i] + .02 * (s[i] - o.h[i] * dot(s, o.h)))), a = proj(o.h), b = proj(t); return Math.atan2(b[1] - a[1], b[0] - a[0]);
}
function drawBodies(P) {
  const eclipse = NOW.sunMoon < .8, lab = [], big = S.fov > 40 ? 9 : 11;
  for (const n of BODIES) {
    if (n === 'Moon' && eclipse) continue; const o = BODY[n], g = drawDisc(o, P); if (!g) continue; const [x, y] = g.p; if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue; const col = P.body[n];
    if (n === 'Sun') {
      const r = Math.max(g.trueR, big); cx.globalAlpha = .12; cx.fillStyle = col; for (const k of NOW.obsc > .985 ? [] : [3, 1.9]) { cx.beginPath(); cx.arc(x, y, r * k, 0, 7); cx.fill() }
      if (NOW.obsc > .985) { const q = cx.createRadialGradient(x, y, r * .95, x, y, r * 4); q.addColorStop(0, S.red ? 'rgba(224,110,86,.75)' : 'rgba(226,222,210,.75)'); q.addColorStop(.25, S.red ? 'rgba(200,80,60,.25)' : 'rgba(210,210,210,.25)'); q.addColorStop(1, 'rgba(0,0,0,0)'); cx.globalAlpha = 1; cx.fillStyle = q; cx.beginPath(); cx.arc(x, y, r * 4, 0, 7); cx.fill() }
      cx.globalAlpha = 1; cx.fillStyle = col; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
      if (eclipse) { const mo = BODY.Moon, q = proj(mo.h), f = r / g.trueR, R = radius(mo) / radius(o) * r; if (q) { cx.fillStyle = NOW.obsc > .985 ? '#060302' : S.red ? '#1a0604' : '#23262d'; cx.save(); if (NOW.obsc < .9) { cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.clip() } cx.beginPath(); cx.arc(x + (q[0] - g.p[0]) * f, y + (q[1] - g.p[1]) * f, R, 0, 7); cx.fill(); cx.restore() } }
      hits.push([x, y, r + 8, o, -27]); lab.push(['Sun', x + r + 6, y + 4]); continue;
    }
    if (n === 'Moon') {
      const r = Math.max(g.trueR, big), a = limbAngle(o), k = 1 - 2 * o.ill; cx.save(); cx.translate(x, y); cx.rotate(a);
      cx.globalAlpha = 1; cx.fillStyle = P.dark; cx.beginPath(); cx.arc(0, 0, r, 0, 7); cx.fill(); cx.fillStyle = col; cx.beginPath(); cx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); cx.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0); cx.fill(); cx.restore();
      const T = new Date(NOW.ms), gm = unit(xyz(A.GeoVector('Moon', T, true))), as = unit(xyz(A.GeoVector('Sun', T, true))).map(q => -q); if (sep(gm, as) < 1.7) { const q = projE(unit(o.v.map((c, i) => c + as[i] - gm[i]))), f = r / g.trueR; if (q) { const X = x + (q[0] - projE(o.v)[0]) * f, Y = y + (q[1] - projE(o.v)[1]) * f, um = r * 2.65, pe = r * 4.75; cx.save(); cx.beginPath(); cx.arc(x, y, r + .5, 0, 7); cx.clip(); const z = cx.createRadialGradient(X, Y, um * .97, X, Y, pe); z.addColorStop(0, 'rgba(30,6,3,.86)'); z.addColorStop(.05, 'rgba(10,6,5,.62)'); z.addColorStop(1, 'rgba(10,6,5,0)'); cx.fillStyle = z; cx.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2); cx.restore() } }
      hits.push([x, y, r + 8, o, -12]); if (S.planets) lab.push(['Moon', x + r + 6, y + 4]); continue;
    }
    if (!S.planets && !(sel === o)) continue; const lim = limitAt(o.aa.az, o.aa.alt, lpSide(x)) + zoomGain(), seen = o.mag < lim, gh = ghost(); if (!seen && sel !== o && !(gh && o.mag < 3)) continue;
    const r = Math.max(g.trueR, clamp((4.4 - o.mag) * .62, 1.6, 5)); cx.fillStyle = col; cx.globalAlpha = seen ? .13 : .06; cx.beginPath(); cx.arc(x, y, r * 2.5, 0, 7); cx.fill(); cx.globalAlpha = seen ? 1 : Math.max(.35, gh * .55);
    if (g.trueR > 4 && o.ill < .97) { const k = 1 - 2 * o.ill; cx.save(); cx.translate(x, y); cx.rotate(limbAngle(o)); cx.beginPath(); cx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); cx.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0); cx.fill(); cx.restore() } else { cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill() }
    if (n === 'Saturn' && (g.trueR > 2 || S.fov < 12)) { cx.strokeStyle = col; cx.lineWidth = Math.max(1, r * .28); cx.beginPath(); cx.ellipse(x, y, r * 2.05, r * .5, -.35, 0, 7); cx.stroke() }
    if (n === 'Jupiter' && S.fov < 4) { const T = new Date(NOW.ms), j = xyz(A.GeoVector('Jupiter', T, true)), M = A.JupiterMoons(T); for (const mn of ['io', 'europa', 'ganymede', 'callisto']) { const q = M[mn], u = unit([j[0] + q.x, j[1] + q.y, j[2] + q.z]), w = unit(j), z = projE(unit(o.v.map((c, i) => c + u[i] - w[i]))), z0 = projE(o.v); if (z) { cx.fillStyle = P.ink; cx.beginPath(); cx.arc(x + z[0] - z0[0], y + z[1] - z0[1], 2, 0, 7); cx.fill(); label(mn[0].toUpperCase() + mn.slice(1), x + z[0] - z0[0] - 10, y + z[1] - z0[1] + 20, P.soft, 13) } } }
    cx.globalAlpha = 1; hits.push([x, y, r + 9, o, o.mag - 3]); lab.push([n, x + r + 6, y + 4]);
  }
  return lab;
}
function drawMessier(P) {
  if (!S.messier && sel?.kind !== 'dso') return; cx.lineWidth = 1;
  for (const o of MESS) { if (!S.messier && o !== sel) continue; const h = rot(NOW.R, o.v); if (h[2] < .02) continue; const p = proj(h); if (!p || p[2] < 0 || p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H) continue; const { az, alt } = altaz(h), lim = limitAt(az, alt, lpSide(p[0])) - 1.2 + zoomGain() * 1.4; if (o.mag > lim && o !== sel) continue;
    const r = clamp(parseFloat(o.dim) / 120 * DEG * K, 3.5, 70); cx.strokeStyle = P.soft; cx.beginPath(); if (/g|^[se]/.test(o.t) && !/gc|sfr|snr/.test(o.t)) cx.ellipse(p[0], p[1], r * 1.3, r * .6, .6, 0, 7); else cx.arc(p[0], p[1], r, 0, 7); cx.setLineDash(/oc|gc/.test(o.t) ? [2, 3] : []); cx.stroke(); cx.setLineDash([]); hits.push([p[0], p[1], r + 6, o, o.mag]); if (S.fov < 75 || o === sel) label(o.name, p[0] + r + 5, p[1] + 4, P.soft, 13) }
}
let pathCache = {};
function drawPaths(P) {              // where things came from (solid) and where they are heading (dashed)
  const span = S.range, key = S.anchor / 6e4 + '|' + span + '|' + S.place.lat + S.place.lon; if (pathCache.key !== key) { const n = span > 60 ? 24 : 12; pathCache = { key, n, R: [] }; for (let i = 0; i <= n; i++) pathCache.R.push(matAt(S.anchor + lerp(-span, span, i / n) * 6e4)) }
  const { n, R } = pathCache, items = []; if (!S.paths || S.fov < 6) return;
  const night = limitAt(180, 60, S.lp !== 'off') > .5; if (night) for (let i = 0; i < 60; i++) items.push([Array.from(STAR.v.subarray(i * 3, i * 3 + 3)), .5]);
  for (const b of BODIES) if (S.planets || b === 'Sun' || b === 'Moon') { const o = BODY[b]; if (b === 'Sun' || b === 'Moon' || o === sel || o.mag < Math.min(5, limitAt(o.aa.az, Math.max(o.aa.alt, 10), S.lp !== 'off') + zoomGain())) items.push([o.v, 1]); else if (ghost() && o.mag < 3) items.push([o.v, .5 * ghost()]) } if (sel?.v && sel.kind !== 'body') items.push([sel.v, 1]);
  for (const [v, a] of items) { const pts = R.map(r => { const h = rot(r, v); return h[2] < -.01 ? null : proj(h) }); if (!pts.some(p => p && p[2] > 0 && p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < H)) continue; cx.globalAlpha = a; polyline(pts.slice(0, n / 2 + 1), P.past, 1.3); polyline(pts.slice(n / 2), P.next, 1.3, [3, 5]) } cx.globalAlpha = 1;
}
function drawRadiants(P) {
  if (!S.radiants) return; for (const s of activeShowers(NOW.ms)) { const p = projE(s.v), a = where(s); if (!p || a.alt < 2 || p[2] < 0) continue; cx.strokeStyle = P.mark; cx.globalAlpha = .7; cx.lineWidth = 1.2; cx.beginPath(); for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4 + .3; cx.moveTo(p[0] + Math.cos(t) * 9, p[1] + Math.sin(t) * 9); cx.lineTo(p[0] + Math.cos(t) * (i % 2 ? 17 : 24), p[1] + Math.sin(t) * (i % 2 ? 17 : 24)) } cx.stroke(); cx.globalAlpha = 1; hits.push([p[0], p[1], 20, s, 2]); label(s.name + ' meteors', p[0] + 24, p[1] + 5, P.soft, 13) }
}
function drawSats(P) {
  if (!S.sats) return; for (const s of SATS) { if (!s.rec || !s.aa) continue; const pts = []; for (let k = -5; k <= 5; k += .5) { const q = satPos(s, NOW.ms + k * 6e4); pts.push(q && q.alt > 0 ? proj(hv(q.az, q.alt)) : null) } if (pts.some(Boolean)) polyline(pts, P.next, 1, [1, 4]); if (s.aa.alt < 0) continue; const p = proj(s.h); if (!p || p[2] < 0) continue; cx.fillStyle = s.lit ? P.mark : P.soft; cx.fillRect(p[0] - 3, p[1] - 3, 6, 6); hits.push([p[0], p[1], 12, s, -3]); label(s.name + (s.lit ? '' : ' (in shadow)'), p[0] + 9, p[1] + 4, P.ink, 13) }
}
function draw() {
  if (!NOW.R || !STAR || !W) return; setView(); const P = pal(); hits = []; boxes = []; cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawLight(); drawGrid(P); drawCons(P); drawPaths(P); const sl = drawStars(P); drawMessier(P); drawRadiants(P); const bl = drawBodies(P); drawSats(P);
  drawClouds();
  for (const [t, x, y] of bl) label(t, x, y, P.ink, 15, { w: 600 }) || label(t, x, y + 19, P.ink, 15, { w: 600 }); for (const [t, x, y] of sl) label(t, x, y, P.soft, 13);
  if (S.cnames && (limitAt(180, 70, S.lp === 'on') > 1 || ghost() > .3)) for (const c of CONS) { if (c.rank > (S.fov > 100 ? 1 : S.fov > 55 ? 2 : 3)) continue; const h = rot(NOW.R, c.v); if (h[2] < .06) continue; const p = proj(h); if (p && p[2] > 0) { cx.globalAlpha = 1; if (label(c.name, p[0], p[1], P.soft, 14, { c: 1 })) hits.push([p[0], p[1] - 5, 22, c, 9]) } }
  drawGround(P);
  for (let i = 0; i < 8; i++) { const p = proj(hv(i * 45, S.fov > 150 ? -5 : -2.2)); if (p && p[2] > -.3) { cx.font = font(i % 2 ? 14 : 18, 600); cx.textAlign = 'center'; cx.fillStyle = i % 2 ? P.soft : P.ink; cx.fillText(CSHORT[i], p[0], p[1] + 9); cx.textAlign = 'left' } }
  if (sel) { const a = where(sel), p = a && proj(sel.h && sel.kind !== 'star' ? sel.h : hv(a.az, a.alt)); if (p && p[2] > -.2 && a.alt > -2) { cx.strokeStyle = P.mark; cx.lineWidth = 1.6; const r = Math.max(17, sel.kind === 'body' ? radius(sel) * DEG * K + 10 : 0); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + Math.PI / 4; cx.beginPath(); cx.arc(p[0], p[1], r, t - .4, t + .4); cx.stroke() } } }
}
function resize() { const r = cv.getBoundingClientRect(); W = Math.round(r.width); H = Math.round(r.height); DPR = Math.min(2, devicePixelRatio || 1); cv.width = W * DPR; cv.height = H * DPR; dirty = true }

// ---------- pointing the view ----------
const homeAlt = () => H > W * 1.2 ? 50 : 33;
let tween = 0;
const still = matchMedia('(prefers-reduced-motion: reduce)');
function lookAt(az, alt, fov = S.fov, ms = 900) {
  cancelAnimationFrame(tween); const a0 = S.az, l0 = S.alt, f0 = S.fov, da = ((az - a0) % 360 + 540) % 360 - 180, t0 = performance.now(); alt = clamp(alt, 1, 90);
  const put = k => { S.az = (a0 + da * k + 360) % 360; S.alt = lerp(l0, alt, k); S.fov = f0 * Math.pow(fov / f0, k); dirty = true };
  if (still.matches || !ms) return put(1);
  const go = t => { const k = clamp((t - t0) / ms, 0, 1); moving = k < 1 ? 1 : 0; put(k * k * (3 - 2 * k)); if (k < 1) tween = requestAnimationFrame(go) }; tween = requestAnimationFrame(go);
}
function pick(x, y) { let b = null, bd = 1e9; for (const [hx, hy, r, o, m] of hits) { const d = Math.hypot(hx - x, hy - y); if (d < Math.max(r, 20)) { const s = d + clamp(m, -5, 9) * 2.2; if (s < bd) { bd = s; b = o } } } return b }
