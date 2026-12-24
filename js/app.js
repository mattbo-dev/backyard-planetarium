// Interface: panels, timeline, map, tours, and the main loop.
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let tab = 'tonight', wide = matchMedia('(min-width:900px),(min-width:700px) and (max-height:520px)'), playing = false, follow = false, tour = null, saveT = 0, ready = false;
const persist = () => { clearTimeout(saveT); saveT = setTimeout(save, 300) };
let msgT; function say(t, ms = 4200) { $('msg').textContent = t; $('msg').hidden = false; clearTimeout(msgT); msgT = setTimeout(() => $('msg').hidden = true, ms) }

// ---------- time ----------
function refresh(full) {
  if (!ready) return; compute(now()); if (follow && sel) { const a = where(sel); if (a && a.alt > 0) { S.az = a.az; S.alt = clamp(a.alt, 1, 90) } } dirty = true; clockUI(); if (full) { panels(); cardUI() }
}
function setTime(ms, o = {}) { S.live = !!o.live; S.anchor = ms; S.off = 0; $('off').value = 0; stop(); refresh(true) }
function clockUI() {
  const t = now(), r = S.range, m = Math.round(S.off); $('wPlace').textContent = S.place.name + (S.place.zip ? ' ' + S.place.zip : ''); $('wTime').textContent = `${fD(t)}, ${wall(t).year !== wall(Date.now()).year ? wall(t).year + ', ' : ''}${fT(t)} ${fZ(t)}`;
  const lab = r === 60 ? (W < 380 ? '60' : W < 480 ? '60 m' : '60 Min') : '6 h'; $('rA').textContent = '−' + lab; $('rB').textContent = '+' + lab; const ab = Math.abs(m), d = ab >= 60 && r > 60 ? `${Math.floor(ab / 60)} h ${ab % 60} min` : ab + ' min';
  $('rN').textContent = (m === 0 ? (S.live ? 'Now' : 'Set to') : m < 0 ? d.replace('min', 'Min') + ' Earlier' : d.replace('min', 'Min') + ' Ahead') + (m === 0 && !S.live ? ' ' : ' · ') + fT(t); $('nowb').setAttribute('aria-pressed', S.live && m === 0);
  const sun = BODY.Sun.aa.alt, ch = $('chip'); if (sun > -6 && !tour && S.off === 0) { const n = night(t); ch.hidden = false; ch.textContent = `${sun > -.8 ? 'Daytime' : 'Twilight'}. Skip to Dark, ${fT(n.dark)}`; ch.onclick = () => setTime(n.dark + 6e4 * 5) } else ch.hidden = true;
  $('veil').hidden = !(ghost() > .3); $('dayl').hidden = !!tour;
}
let last = 0, uiT = 0;
function stop() { playing = false; moving = 0; $('pp').setAttribute('d', 'M7 4l13 8-13 8z'); $('play').setAttribute('aria-label', 'Play the sky\'s motion'); dirty = true }
function start(from) { if (S.off >= S.range - .3 || from || S.off === 0) S.off = -S.range; playing = true; last = 0; $('pp').setAttribute('d', 'M6 4h4v16H6zM14 4h4v16h-4z'); $('play').setAttribute('aria-label', 'Pause') }
function frame(t) {
  if (playing) { const dt = last ? Math.min(100, t - last) : 0; last = t; S.off = Math.min(S.range, S.off + dt / 1000 * 2 * S.range / S.speed / (S.range > 60 ? 1.6 : 1)); $('off').value = S.off; moving = 1; compute(now()); if (follow && sel) { const a = where(sel); if (a && a.alt > 0) { S.az = a.az; S.alt = clamp(a.alt, 1, 90) } } clockUI(); dirty = true; if (S.off >= S.range) { stop(); refresh(true) } }
  if (dirty) { dirty = false; draw(); turnUI() } requestAnimationFrame(frame);
}
$('play').onclick = () => { playing ? (stop(), refresh(true)) : start() };
$('off').oninput = e => { playing = false; let v = +e.target.value; if (Math.abs(v) < S.range / 45) v = 0; S.off = v; moving = 1; refresh() };
$('off').onchange = () => { stop(); refresh(true) };
$('nowb').onclick = () => { endTour(); setTime(Date.now(), { live: true }) };
setInterval(() => { if (!ready || document.hidden) return; if (S.live && !playing) { S.anchor = Date.now(); refresh() } if (++uiT % 30 === 0 && S.live && !playing) panels() }, 2000);

// ---------- looking around ----------
const ptr = new Map(); let pd = 0, tapAt = null, lastTap = 0, settle;
const calm = () => { clearTimeout(settle); settle = setTimeout(() => { if (!playing) { moving = 0; dirty = true } }, 160) };
function zoom(f, x = W / 2, y = H / 2) { const a = altaz(unproj(x, y)); S.fov = clamp(S.fov * f, .5, 205); setView(); if (S.fov < 150) { const b = altaz(unproj(x, y)); S.az = (S.az + clamp(((a.az - b.az + 540) % 360) - 180, -20, 20) + 360) % 360; S.alt = clamp(S.alt + a.alt - b.alt, 1, 90) } moving = 1; dirty = true; calm() }
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); cancelAnimationFrame(tween); ptr.set(e.pointerId, [e.offsetX, e.offsetY]); tapAt = ptr.size === 1 ? [e.offsetX, e.offsetY] : null; if (aiming) aimOff() };
cv.onpointermove = e => { const p = ptr.get(e.pointerId); if (!p) return; const q = [e.offsetX, e.offsetY];
  if (ptr.size === 1) { if (tapAt && Math.hypot(q[0] - tapAt[0], q[1] - tapAt[1]) < 7) return; tapAt = null; follow = false; S.az = (S.az - (q[0] - p[0]) / K / DEG / Math.max(Math.cos(S.alt * DEG), .3) + 360) % 360; S.alt = clamp(S.alt + (q[1] - p[1]) / K / DEG, 1, 90); moving = 1; dirty = true; calm() }
  ptr.set(e.pointerId, q); if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) zoom(pd / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pd = d } };
cv.onpointerup = cv.onpointercancel = e => { ptr.delete(e.pointerId); pd = 0; if (tapAt && e.type === 'pointerup') { const t = performance.now(); if (t - lastTap < 300) zoom(.5, ...tapAt); else select(pick(...tapAt)); lastTap = t } tapAt = null };
cv.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.pow(1.0016, clamp(e.deltaY, -240, 240)), e.offsetX, e.offsetY) }, { passive: false });
cv.onkeydown = e => { const s = S.fov / 12, k = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key]; if (k) { e.preventDefault(); follow = false; S.az = (S.az + k[0] + 360) % 360; S.alt = clamp(S.alt + k[1], 1, 90); dirty = true } else if (e.key === '+' || e.key === '=') zoom(.8); else if (e.key === '-') zoom(1.25) };
document.addEventListener('keydown', e => { if (/INPUT|SELECT|BUTTON/.test(e.target.tagName)) return; if (e.key === ' ') { e.preventDefault(); $('play').click() } else if (e.key === 'n') $('nowb').click(); else if (e.key === 'Escape') { if (tour) endTour(); else select(null) } });
$('zin').onclick = () => zoom(.7); $('zout').onclick = () => zoom(1.43);
$('all').onclick = () => { follow = false; S.fov > 150 ? lookAt(180, homeAlt(), 82) : lookAt(180, 90, 196) };
const turnUI = () => { const i = (Math.round(S.az / 90) + (Math.abs(((S.az / 90) % 1)) < .02 ? 1 : 0)) % 4; $('turn').textContent = ['North', 'East', 'South', 'West'][i]; $('turn').dataset.i = i };
$('turn').onclick = () => { follow = false; lookAt($('turn').dataset.i * 90, S.alt > 70 ? homeAlt() : S.alt, S.fov > 150 ? 82 : S.fov) };
$('full').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => say('Full screen is not available here.')) }; if (!document.documentElement.requestFullscreen) $('full').hidden = true;

// point the phone at the sky
let aiming = false, aimSeen = 0, aimAbs = false, aimT;
function onAim(e) { if (e.alpha == null || e.beta == null) return; let al = e.alpha; if (e.webkitCompassHeading != null) { al = 360 - e.webkitCompassHeading; aimAbs = true } else if (!e.absolute && e.type !== 'deviceorientationabsolute') { if (aimAbs) return } else aimAbs = true; aimSeen = performance.now(); const a = al * DEG, b = e.beta * DEG, g = e.gamma * DEG, x = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g)), y = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g)), z = -Math.cos(b) * Math.cos(g), az = (Math.atan2(x, y) / DEG + 360) % 360, l = Math.asin(clamp(z, -1, 1)) / DEG; S.az = (S.az + (((az - S.az + 540) % 360) - 180) * .25 + 360) % 360; S.alt = clamp(lerp(S.alt, l, .25), 1, 90); moving = 1; dirty = true; calm() }
function aimOff() { aiming = false; $('aim').setAttribute('aria-pressed', false); removeEventListener('deviceorientationabsolute', onAim); removeEventListener('deviceorientation', onAim); clearTimeout(aimT) }
if (window.DeviceOrientationEvent && matchMedia('(pointer:coarse)').matches) $('aim').hidden = false;
$('aim').onclick = async () => {
  if (aiming) return aimOff(); const no = () => { aimOff(); say('This browser is not sharing motion sensors with the page. Drag to look around instead.', 6000) };
  try { if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return no() } catch { try { const p = await window.claude?.use?.('permissions'); if (p) await p.request(['motion']) } catch {} return no() }
  aiming = true; aimSeen = 0; aimAbs = false; follow = false; $('aim').setAttribute('aria-pressed', true); addEventListener('deviceorientationabsolute', onAim); addEventListener('deviceorientation', onAim); aimT = setTimeout(() => { if (!aimSeen) no(); else say('Hold the phone up to the sky. Move it in a figure 8 if north looks wrong.') }, 1500);
};

// ---------- selection card ----------
function select(o, go) { sel = o; follow = false; if (o && go) { const a = where(o); if (!a) return; if (a.alt < 0) { const r = riseSet(o); say(`${o.name} is below the horizon${r.rise ? `. Rises at ${fT(r.rise)}` : ''}.`, 5000) } else { lookAt(a.az, a.alt, o.kind === 'dso' ? Math.min(S.fov, 40) : Math.min(S.fov, 75)); if (!wide.matches) openTab(null) } } cardUI(); dirty = true }
function cardUI() {
  const o = sel, c = $('card'); if (!o || tour) { c.hidden = true; return } const a = where(o); if (!a) { c.hidden = true; return }
  const lim = limitAt(a.az, Math.max(a.alt, 0), S.lp !== 'off'), kind = o.kind === 'body' ? (o.name === 'Sun' ? 'Our star' : o.name === 'Moon' ? `Moon, ${pct(o.ill)} lit` : `Planet, ${(o.dist * 92.956).toFixed(0)} million miles away`) : o.kind === 'star' ? [o.alt || 'Star', o.proper ? '' : o.con].filter(Boolean).join(', ') : o.kind === 'con' ? 'Constellation' + (o.en !== o.name ? `, ${o.en}` : '') : o.kind === 'dso' ? [o.type, o.alt].filter(Boolean).join(', ') : o.kind === 'radiant' ? `Meteor shower, up to ${o.zhr} an hour at its peak in a perfect sky` : `Satellite, ${Math.round(a.km / 1.609)} miles away${a.lit ? ', sunlit' : ', in Earth\'s shadow'}`;
  let t = `<button class="x bare" aria-label="Close">×</button><h2>${esc(o.name)}</h2><p>${esc(kind)}${o.mag != null && !['con', 'radiant', 'sat'].includes(o.kind) ? `. Magnitude ${o.mag.toFixed(1).replace('-', '−')}` : ''}</p><p>${a.alt > 0 ? `Look ${at(o)}. ` : 'Below the horizon. '}`;
  if (a.alt > 0 && !['con', 'radiant', 'sat'].includes(o.kind)) { const s = optics(o, lim), dark = optics(o, limitAt(a.az, a.alt, false)); t += o.name === 'Sun' ? 'Never look at it without a proper solar filter.' : BODY.Sun.aa.alt > -4 && o.mag > lim ? 'The sky is too bright to see it right now.' : s === 'Naked eye' ? 'Bright enough to see by eye.' : `${s} needed${dark !== s ? ` here, but ${dark.toLowerCase()} would do without light pollution` : ''}.` }
  t += '</p>'; if (o.kind !== 'sat') { const r = riseSet(o); t += `<p class="note">${r.rise ? `Rises ${fT(r.rise)}. ` : a.alt > 0 ? 'Never sets from here. ' : 'Never rises from here. '}${r.top ? `Highest at ${fT(r.top.t)}${r.top.alt > 0 ? `, ${Math.round(r.top.alt)}° up` : ''}. ` : ''}${r.set ? `Sets ${fT(r.set)}.` : ''}</p>` }
  c.innerHTML = t + `<div class="row"><button id="cGo">Center</button><button id="cF" aria-pressed="${follow}">Follow</button>${o.kind === 'body' || o.kind === 'dso' ? '<button id="cZ">Zoom In</button>' : ''}</div>`; c.hidden = false;
  c.querySelector('.x').onclick = () => select(null); $('cGo').onclick = () => select(o, true); $('cF').onclick = () => { follow = !follow; cardUI(); refresh() }; if ($('cZ')) $('cZ').onclick = () => { follow = true; const a = where(o); lookAt(a.az, Math.max(a.alt, 1), o.name === 'Moon' || o.name === 'Sun' ? 2 : o.kind === 'dso' ? 8 : .8); cardUI() };
}

// ---------- panels ----------
function openTab(t) { if (t && t === tab && !$('panel').hidden && !wide.matches) t = null; if (t) tab = t; $('panel').hidden = !t; for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.tab === tab && (!!t || wide.matches)); for (const s of document.querySelectorAll('#panel>section')) s.hidden = s.id !== 'p-' + tab; if (t) { $('panel').scrollTop = 0; panels(); if (t === 'place') requestAnimationFrame(mapDraw) } }
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) openTab(b.dataset.tab) }; $('shut').onclick = () => openTab(null); $('where').onclick = () => { if ($('panel').hidden || tab !== 'place') openTab('place') };
wide.onchange = () => openTab(wide.matches ? tab : null);
function panels() { if (!ready || $('panel').hidden && !wide.matches) return; ({ tonight: tonightUI, tours: toursUI, find: findUI, layers: layersUI, place: placeUI })[tab]() }

function nextHour(ms, len = 60) {
  const end = ms + len * 6e4, L = [], add = (t, h, s, o) => { if (t && t >= ms && t <= end) L.push({ t, h, s, o }) }, T = new Date(ms), n = night(ms), try_ = f => { try { const x = f(); return x ? +x.date : null } catch { return null } };
  for (const b of BODIES) { if (BODY[b].mag > 6) continue; const r = try_(() => A.SearchRiseSet(b, OBS, 1, T, .5)), s = try_(() => A.SearchRiseSet(b, OBS, -1, T, .5)); if (r && r <= end) add(r, `${b} rises`, `in the ${dirWord(bodyAA(b, r).az)}`, BODY[b]); if (s && s <= end) add(s, `${b} sets`, `in the ${dirWord(bodyAA(b, s).az)}`, BODY[b]) }
  for (const k in STAR.names) { const o = STAR.names[k]; if (o.mag > 1.5 || !o.proper) continue; const a0 = where(o), a1 = altaz(rot(matAt(end), o.v)); if (BODY.Sun.aa.alt < -6 && a0.alt < 0 !== a1.alt < 0) { let lo = ms, hi = end; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; (altaz(rot(matAt(m), o.v)).alt < 0) === (a0.alt < 0) ? lo = m : hi = m } add(hi, `${o.name} ${a0.alt < 0 ? 'rises' : 'sets'}`, `in the ${dirWord(a1.az)}`, o) } }
  add(n.dusk, 'Fully dark', 'Twilight ends'); add(n.dawn, 'First light', 'Dawn begins in the east'); add(n.civil, 'Brightest stars appear', 'Civil twilight ends');
  for (const p of satPasses(ms, end)) add(p.a, `${p.s.name} passes over`, `From ${dirWord(p.az)} to ${dirWord(p.baz)}, ${Math.round(p.max)}° up at ${fT(p.top)}`, p.s); return L.sort((a, b) => a.t - b.t);
}
function tonightUI() {
  const t = now(), n = night(t), a = n.from, b = n.to, w = b - a, X = x => clamp((x - a) / w * 100, 0, 100), seg = (p, q, c = '') => q > p ? `<i class="${c}" style="left:${X(p)}%;width:${X(q) - X(p)}%"></i>` : '', cur = t > a && t < b ? `<u style="left:${X(t)}%"></u>` : '';
  const runs = f => { let h = '', s = null; for (let q = a; q <= b; q += w / 60) { const y = f(q); if (y && s == null) s = q; if (!y && s != null) { h += seg(s, q); s = null } } return h + (s != null ? seg(s, b) : '') };
  const dk = [a, n.civil, n.naut, n.dusk, n.dawn, n.naut2, n.civil2, b], rows = [['Darkness', n.dusk ? seg(a, dk[1], 'd3') + seg(dk[1], dk[2], 'd2') + seg(dk[2], dk[3], 'd1') + seg(dk[3], dk[4]) + seg(dk[4], dk[5], 'd1') + seg(dk[5], dk[6], 'd2') + seg(dk[6], b, 'd3') : seg(n.dark, n.light, 'd1')]];
  const mUp = q => bodyAA('Moon', q).alt > 0, ill = A.Illumination('Moon', new Date((a + b) / 2)).phase_fraction; rows.push(['Moon', runs(mUp)]);
  if (cloudsAt((a + b) / 2)) { let h = ''; for (let i = 0; i < 24; i++) { const q = a + w * (i + .5) / 24, c = cloudsAt(q); if (c) h += `<i style="left:${i / 24 * 100}%;width:4.3%;opacity:${(c.c / 100).toFixed(2)}"></i>` } rows.push(['Clouds', h]) }
  for (const p of ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']) { const h = runs(q => bodyAA(p, q).alt > 4); if (h) rows.push([p, h]) }
  let ax = ''; { const h0 = Math.ceil(a / 36e5) * 36e5, st = w > 11 * 36e5 ? 3 : 2; for (let q = h0; q < b; q += 36e5) if (wall(q).hour % st === 0) ax += `<span style="left:${clamp(X(q), 5, 95)}%">${F(q, { hour: 'numeric' })}</span>` }
  let bs = null, run = null; for (let q = n.dark; q <= n.light; q += 12e5) { const c = cloudsAt(q), s = (mUp(q) ? ill * 1.4 : 0) + (c ? c.c / 60 : 0); if (!run || Math.abs(s - run.s) > .45) { if (run && s > run.s) { if (!bs || run.s < bs.s - .1 || Math.abs(run.s - bs.s) <= .1 && run.b - run.a > bs.b - bs.a) bs = run } run = { a: q, b: q, s } } else { run.b = q; run.s = Math.min(run.s, s) } } if (run && (!bs || run.s < bs.s - .1 || Math.abs(run.s - bs.s) <= .1 && run.b - run.a > bs.b - bs.a)) bs = run;
  const cM = bs && cloudsAt((bs.a + bs.b) / 2), why = bs ? `Best from ${fT(bs.a)} to ${fT(bs.b)}${ill > .25 ? (mUp((bs.a + bs.b) / 2) ? `, though the Moon is up and ${pct(ill)} lit` : ', while the Moon is down') : ', with little or no moonlight'}${cM ? `. Clouds around ${Math.round(cM.c)}%` : ''}.` : 'The sky never gets properly dark tonight.';
  const list = bestNow(t), up = nextHour(t), sh = activeShowers(t);
  $('p-tonight').innerHTML = `<h2>${fD(a)}, Sunset ${fT(n.set)}</h2><p>${why}</p><div class="strip">${rows.map(r => `<span>${r[0]}</span><div class="bar" data-bar>${r[1]}${cur}</div>`).join('')}<span></span><div class="axis">${ax}</div></div><p class="note">Tap a bar to jump to that time.${sh.length ? ` Meteor shower active: ${sh.map(s => s.name).join(' and ')}.` : ''}</p>
  <h3>Coming Up in the Next Hour</h3>${up.length ? `<ul class="list">${up.map((x, i) => `<li><button data-up="${i}"><b>${esc(tc(x.h))}</b><i>${fT(x.t)}</i><small>${esc(tc(x.s))}</small></button></li>`).join('')}</ul>` : '<p class="note">Nothing bright rises or sets. Play the timeline to see the drift.</p>'}
  <h3>Up Right Now</h3>${list.length ? `<ul class="list">${list.map((x, i) => `<li><button data-ob="${i}"><b>${esc(x.o.name)}</b><i>${dirShort(x.a.az)}, ${Math.round(x.a.alt)}°</i><small>${tc(optics(x.o, x.lim) + (x.o.type ? ', ' + x.o.type : x.o.kind === 'star' && x.o.con ? ', star in ' + x.o.con : ''))}</small></button></li>`).join('')}</ul>` : '<p class="note">Nothing yet. Skip ahead to dark with the button on the sky.</p>'}`;
  $('p-tonight').onclick = e => { const bar = e.target.closest('[data-bar]'), k = e.target.closest('button'); if (bar) { const r = bar.getBoundingClientRect(); setTime(a + (e.clientX - r.left) / r.width * w) } else if (k?.dataset.ob) select(list[k.dataset.ob].o, true); else if (k?.dataset.up) { const x = up[k.dataset.up]; setTime(x.t + 6e4); if (x.o) { const q = where(x.o); sel = x.o; if (q) lookAt(q.az, Math.max(q.alt, 14), 70); cardUI(); if (!wide.matches) openTab(null) } } };
}

let tf = 'All', TOURS = null;
async function toursUI() {
  if (tour) return;   // a travel tour moves the place for a while; keep the list for home
  if (EVENTS.key !== S.place.lat + ',' + S.place.lon) EVENTS.list = null;
  const cats = ['All', 'Eclipse', 'Meteors', 'Planets', 'Pairings', 'Moon', 'Seasons'], box = $('p-tours'), key = S.place.lat + ',' + S.place.lon; if (!TOURS || TOURS.key !== key) { TOURS = openTours(); TOURS.key = key }
  const li = (x, i, k) => `<li><button data-${k}="${i}"><b>${esc(tc(x.title))}</b><i>${x.t ? fD(x.t) : 'Any Night'}</i><small>${esc(x.blurb)}</small></button></li>`;
  const paint = () => { let h = `<h2>Guided Tours</h2><ul class="list">${TOURS.map((x, i) => li(x, i, 'o')).join('')}</ul><h3>What's Coming, Through January 1, 2028</h3><p class="note">Times are for ${esc(S.place.name)}.</p><div class="row" style="gap:6px">${cats.map(c => `<button data-c="${c}" aria-pressed="${c === tf}">${c}</button>`).join('')}</div>`;
    if (!EVENTS.list) h += `<p class="note" style="margin-top:14px">Working out the dates for this location…</p>`; else { let m = '', list = EVENTS.list.filter(e => tf === 'All' || e.cat === tf); if (!list.length) h += '<p class="note" style="margin-top:14px">Nothing of this kind left before January 2028.</p>'; list.forEach(e => { const k = F(e.t, { month: 'long', year: 'numeric' }); if (k !== m) { h += (m ? '</ul>' : '') + `<h3 class="mon">${k}</h3><ul class="list">`; m = k } h += li(e, EVENTS.list.indexOf(e), 'e') }); h += '</ul>' } box.innerHTML = h };
  paint(); box.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.c) { tf = b.dataset.c; const y = $('panel').scrollTop; paint(); $('panel').scrollTop = y } else if (b.dataset.o) startTour(TOURS[b.dataset.o]); else if (b.dataset.e) startTour(EVENTS.list[b.dataset.e]) };
  if (!EVENTS.list) { await buildEvents(); if (tab === 'tours' && EVENTS.list) paint() }
}
function startTour(T) { endTour(true); tour = { T, i: 0, back: { place: S.place, live: S.live, anchor: S.anchor, off: S.off, az: S.az, alt: S.alt, fov: S.fov, lp: S.lp, cloud: S.cloud, radiants: S.radiants, sel } }; tour.steps = T.steps(); if (!tour.steps.length) { tour = null; return say('Nothing in this tour is above the horizon from here.') } if (!wide.matches) openTab(null); showStep() }
function showStep() {
  const q = tour.steps[tour.i], el = $('tour'), pl = q.place || tour.back.place; if (pl.lat !== S.place.lat || pl.lon !== S.place.lon) setPlace(pl, true);
  S.live = false; S.off = 0; $('off').value = 0; stop(); S.lp = q.set?.lp ?? tour.back.lp; S.cloud = q.set?.cloud ?? tour.back.cloud; S.radiants = q.set?.radiants ?? tour.back.radiants; if (q.t) S.anchor = q.t; compute(now()); lpUI();
  let L = q.look; if (typeof L === 'function') L = L(); follow = false; sel = null; if (L?.kind) { sel = L; const a = where(L); if (a) lookAt(a.az, clamp(a.alt + (q.fov > 40 ? 5 : 0), 1, 90), q.fov || S.fov); if (q.fov < 20) follow = true } else if (L) lookAt(L.az, L.alt, q.fov);
  $('card').hidden = true; const n = tour.steps.length, z = tour.i === n - 1; el.innerHTML = `<button class="x bare" aria-label="End tour">×</button><h2>${esc(tc(q.h))}</h2><p>${esc(typeof q.p === 'function' ? q.p() : q.p)}</p><div class="row"><button id="tB" ${tour.i ? '' : 'disabled style="opacity:.4"'}>Back</button><span id="dots">${tour.i + 1} of ${n}</span><button id="tN">${z ? 'Finish' : 'Next'}</button></div>`; el.hidden = false; el.scrollTop = 0;
  el.querySelector('.x').onclick = () => endTour(); $('tB').onclick = () => { tour.i--; showStep() }; $('tN').onclick = () => { if (z) endTour(); else { tour.i++; showStep() } };
  clockUI(); dirty = true; if (tab !== 'tours') panels(); if (q.play && !still.matches) setTimeout(() => { if (tour?.steps[tour.i] === q) start(true) }, 1100);
}
function endTour(quiet) { if (!tour) return; const b = tour.back; tour = null; $('tour').hidden = true; stop(); follow = false; sel = b.sel; Object.assign(S, { live: b.live, anchor: b.live ? Date.now() : b.anchor, off: 0, lp: b.lp, cloud: b.cloud, radiants: b.radiants }); $('off').value = 0; if (b.place !== S.place) setPlace(b.place, true); lpUI(); if (!quiet) { refresh(true); lookAt(b.az, b.alt, b.fov) } }

function findUI() {
  const q = $('q').value.trim().toLowerCase(), nice = ['Moon', 'Jupiter', 'Saturn', 'Mars', 'Venus', 'Polaris', 'Orion', 'Sirius', 'Pleiades', 'Andromeda', 'M31', 'Vega'];
  const L = q ? INDEX.filter(o => o.kind !== 'sat' || o.rec).map(o => { const f = [o.name, o.en, o.id, o.alt].filter(x => typeof x === 'string').map(x => x.toLowerCase()); const s = f.some(x => x === q) ? 0 : f.some(x => x.startsWith(q)) ? 1 : f.some(x => x.includes(q)) ? 2 : 9; return [s * 10 + (o.kind === 'body' ? 0 : o.kind === 'star' ? 1 + o.mag / 3 : 2), o] }).filter(x => x[0] < 50).sort((a, b) => a[0] - b[0]).slice(0, 30).map(x => x[1]) : nice.map(n => INDEX.find(o => o.id === n) || find(n)).filter(Boolean);
  const K_ = { body: 'Solar System', star: 'Star', con: 'Constellation', dso: 'Deep Sky', radiant: 'Meteor Shower', sat: 'Satellite' };
  $('found').innerHTML = L.length ? L.map((o, i) => { const a = where(o); return `<li><button data-i="${i}"><b>${esc(o.name)}</b><i>${a && a.alt > 0 ? `${dirShort(a.az)}, ${Math.round(a.alt)}°` : 'Not Up'}</i><small>${o.kind === 'dso' ? esc(tc(o.type)) + (o.id !== o.name ? ', ' + o.id : '') : K_[o.kind]}${o.kind === 'con' && o.en !== o.name ? ', ' + esc(o.en) : ''}</small></button></li>` }).join('') : '<li><p class="note" style="padding:12px 6px">No match. Try a star name, a planet, or a Messier number such as M13.</p></li>'; $('found').onclick = e => { const b = e.target.closest('button'); if (b) select(L[b.dataset.i], true) };
}
$('q').oninput = findUI;

const TOG = [['lines', 'Constellation lines'], ['cnames', 'Constellation names'], ['snames', 'Star names'], ['planets', 'Planets'], ['mw', 'Milky Way'], ['messier', 'Galaxies and clusters'], ['paths', 'Motion paths'], ['moonlight', 'Moonlight in the sky'], ['radiants', 'Meteor showers'], ['sats', 'Space stations'], ['trees', 'Treeline'], ['grid', 'Altitude grid'], ['ecliptic', 'Path of the planets']];
$('toggles').innerHTML = TOG.map(([k, n]) => `<label class="sw"><span>${tc(n)}</span><input type="checkbox" id="t-${k}"></label>`).join('');
for (const k of [...TOG.map(t => t[0]), 'cloud', 'daystars']) $('t-' + k).onchange = e => { S[k] = e.target.checked; persist(); refresh(); if (k === 'daystars' && S[k] && BODY.Sun.aa.alt < -12) say('Day Stars show while the Sun is up.'); if (k === 'moonlight') layersUI(); if (k === 'sats' && S.sats && !SATS.some(s => s.rec)) say('Satellite orbits could not be loaded here.') };
function lpUI() { for (const b of $('lpseg').children) b.setAttribute('aria-pressed', b.dataset.lp === S.lp); const s = S.lp === 'split'; for (const i of ['split', 'sL', 'sR']) $(i).hidden = !s; $('split').style.left = S.split * 100 + '%'; $('split').setAttribute('aria-valuenow', Math.round(S.split * 100)); $('sL').style.right = `calc(${100 - S.split * 100}% + 26px)`; $('sR').style.left = `calc(${S.split * 100}% + 26px)` }
$('lpseg').onclick = e => { const b = e.target.closest('button'); if (b) { S.lp = b.dataset.lp; lpUI(); refresh(); if (S.lp === 'split' && !wide.matches) openTab(null) } };
{ const sp = $('split'), mv = x => { S.split = clamp((x - cv.getBoundingClientRect().left) / W, .04, .96); lpUI(); moving = 1; dirty = true; calm() }; sp.onpointerdown = e => { sp.setPointerCapture(e.pointerId); sp.onpointermove = q => mv(q.clientX) }; sp.onpointerup = sp.onpointercancel = () => sp.onpointermove = null; sp.onkeydown = e => { const d = { ArrowLeft: -.04, ArrowRight: .04 }[e.key]; if (d) mv(cv.getBoundingClientRect().left + (S.split + d) * W) } }
function layersUI() {
  lpUI(); const r = placeLP(); for (const k of [...TOG.map(t => t[0]), 'cloud']) $('t-' + k).checked = S[k];
  $('lpinfo').innerHTML = LPW || S.place.lp != null ? `<div class="stat"><div><span class="big">${r < 1 ? r.toFixed(2) : r.toFixed(1)}×</span><small>artificial light overhead, compared with a natural night sky</small></div><div><span class="big">${sqm(1 + r).toFixed(1)}</span><small>magnitudes per square arcsecond. 22 is perfectly dark, 17 is a city center.</small></div></div><p>${lpWords(r)}</p>${BODY.Sun.aa.alt < -10 ? `<p>Stars above the horizon at this moment: about <b>${countStars(true).toLocaleString()}</b> here, or <b>${countStars(false).toLocaleString()}</b> without light pollution${BODY.Moon.aa.alt > 0 && BODY.Moon.ill > .3 && S.moonlight ? '. Moonlight is hiding some of both. Turn off "Moonlight in the sky" below to compare the lights alone' : ''}.</p>` : ''}` : '<p class="note">Loading the light pollution map…</p>';
  $('ladj').value = S.lpAdj; $('ladjv').textContent = S.lpAdj === 0 ? 'Atlas Value' : `${Math.pow(2, Math.abs(S.lpAdj)).toFixed(1)}× ${S.lpAdj > 0 ? 'Brighter' : 'Darker'}`; $('cclear').value = S.cloudClear; $('cclearv').textContent = S.cloudClear + '%'; $('dimr').value = S.dim; $('dimv').textContent = S.dim ? S.dim + '%' : 'Off'; $('textr').value = S.text * 100; $('textv').textContent = Math.round(S.text * 100) + '%'; wxUI();
}
$('ladj').oninput = e => { S.lpAdj = +e.target.value; persist(); refresh(); layersUI() }; $('cclear').oninput = e => { S.cloudClear = +e.target.value; $('cclearv').textContent = S.cloudClear + '%'; persist(); dirty = true };
const dimUI = () => $('dim').style.opacity = S.dim / 100; $('dimr').oninput = e => { S.dim = +e.target.value; dimUI(); $('dimv').textContent = S.dim ? S.dim + '%' : 'Off'; persist() }; $('textr').oninput = e => { S.text = e.target.value / 100; $('textv').textContent = e.target.value + '%'; persist(); dirty = true };
let asker = null;
function wxUI() {
  const c = cloudsAt(now()), man = S.manual != null; $('man').value = S.manual ?? (c ? Math.round(c.c) : 0); $('manv').textContent = man ? S.manual + '%' : 'Off'; $('wxauto').hidden = !man || !WX.hours; $('wxask').hidden = !asker || WX.state === 'live'; $('wxgo').hidden = WX.state === 'loading';
  $('wxs').textContent = man ? `Set by hand to ${S.manual}%.` : WX.state === 'loading' ? 'Getting the cloud forecast…' : c ? `${Math.round(c.c)}% cloud at ${fT(now())} (${Math.round(c.l)}% low, ${Math.round(c.m)}% middle, ${Math.round(c.h)}% high). ${c.src}, updated ${fT(WX.at)}.` : WX.hours ? 'No cloud forecast for this date. Forecasts reach about two weeks ahead.' : WX.state === 'none' ? (window.claude?.use ? 'This hosted page is not allowed to contact weather services. Set the cloud cover by hand below, or use the downloaded copy for live clouds.' : 'The weather service could not be reached. Try again, or set the cloud cover by hand.') : '';
}
function onWeather() { wxUI(); dirty = true; if (tab === 'tonight') panels() }
$('wxgo').onclick = () => { S.manual = null; persist(); loadWeather(true) }; $('wxauto').onclick = () => { S.manual = null; persist(); onWeather(); refresh() };
$('man').oninput = e => { S.manual = +e.target.value; S.cloud = true; $('t-cloud').checked = true; persist(); wxUI(); dirty = true };
$('wxask').onclick = async () => {
  const p = S.place; $('wxs').textContent = `Searching the web for tonight's cloud cover near ${p.name}. This can take a minute…`; $('wxask').disabled = true;
  try { const r = await asker.json(`It is ${new Date().toUTCString()}. Search the web for the current sky condition and tonight's hourly cloud cover forecast near ${p.name} (${p.lat.toFixed(1)}, ${p.lon.toFixed(1)}). Reply with JSON only: {"now": cloud cover percent 0-100 right now, "hours": [{"in": hours from now 0-12, "cloud": percent}], "source": "site name", "found": true or false}. If the pages only give words, convert: clear 5, mostly clear 20, partly cloudy 45, mostly cloudy 75, overcast 100. Set found to false if you did not find a forecast for today.`, { webSearch: true, cache: false });
    const ok = x => Number.isFinite(+x) && +x >= 0 && +x <= 100; if (!r?.found || !ok(r.now)) throw 0; const t0 = Date.now(), H = [{ in: 0, cloud: r.now }, ...(Array.isArray(r.hours) ? r.hours : []).filter(h => ok(h.cloud) && +h.in > 0 && +h.in <= 24)].sort((a, b) => a.in - b.in);
    if (S.place !== p) return; WX.hours = H.map(h => ({ t: t0 + h.in * 36e5, c: +h.cloud, l: +h.cloud, m: 0, h: 0 })); if (WX.hours.length === 1) WX.hours.push({ ...WX.hours[0], t: t0 + 2 * 36e5 }); WX.src = `Claude's reading of ${String(r.source || 'web forecasts').slice(0, 40)}, approximate`; WX.at = t0; S.manual = null; S.cloud = true; onWeather(); layersUI();
  } catch { $('wxs').textContent = 'Claude could not find a usable forecast. Set the cloud cover by hand below.' } $('wxask').disabled = false;
};

// ---------- place ----------
function setPlace(p, temp) {
  S.place = p; if (p.lp == null && p.zip && ZIP) { const z = ZIP.find(z => z.zip === p.zip); if (z) p.lp = z.lp } TZ = tzOf(p); OBS = obsOf(p); magAt = 0; buildDomes(); if (!temp) { persist(); MV.lat = p.lat; MV.lon = p.lon; TOURS = null } loadWeather(); refresh(true); if (tab === 'place') mapDraw();
}
const move = p => { endTour(); setPlace(p); say(`Moved to ${p.name}`) };
const custom = (la, lo) => { const zz = nearestZip(la, lo), z = zz && zz.km < 12 ? zz : nearestCity(la, lo); return { name: z ? 'Near ' + z.name : `${Math.abs(la).toFixed(2)}°${la < 0 ? 'S' : 'N'}, ${Math.abs(lo).toFixed(2)}°${lo < 0 ? 'W' : 'E'}`, lat: +la.toFixed(4), lon: +lo.toFixed(4) } };
function suggest() {
  const q = $('zq').value.trim(), c = q.match(/^(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?[\s,]+(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?$/i); let L = [];
  if (c) { const la = c[1] * (/s/i.test(c[2] || '') ? -1 : 1), lo = c[3] * (/w/i.test(c[4] || '') ? -1 : 1); if (Math.abs(la) <= 90 && Math.abs(lo) <= 180) L = [custom(la, lo)] }
  else if (ZIP && /^\d{3,5}$/.test(q)) L = ZIP.filter(z => z.zip.startsWith(q)).slice(0, 7); else if (ZIP && /^\d{4}$/.test(q)) L = []; else if (ZIP && q.length > 2) L = findPlaces(q);
  if (ZIP && /^\d{4}$/.test(q)) { const z = ZIP.find(z => z.zip === '0' + q); if (z) L = [z, ...L].slice(0, 7) }
  $('sug').innerHTML = L.map((z, i) => `<li><button data-i="${i}"><b>${esc(z.name)}</b><i>${z.zip || ''}</i></button></li>`).join('') || (q.length > 2 && ZIP ? `<li><p class="note" style="padding:10px;margin:0">${/^\d+$/.test(q) ? 'Postal codes only work for US ZIP codes. Try the city name instead.' : 'No city matches. Try the nearest larger town, tap the map, or type coordinates, such as 39.81, -98.56.'}</p></li>` : ''); return L;
}
let SG = []; $('zq').oninput = () => SG = suggest(); const take = z => { if (!z) return; move({ name: z.name, zip: z.zip, lat: z.lat, lon: z.lon, lp: z.lp }); $('zq').value = ''; $('sug').innerHTML = ''; $('zq').blur() };
$('zq').onkeydown = e => { if (e.key === 'Enter') take(SG[0]) }; $('sug').onclick = e => { const b = e.target.closest('button'); if (b) take(SG[b.dataset.i]) };
$('gps').onclick = () => { const no = () => say(window.claude?.use ? 'This hosted page can\'t read your location. Type your ZIP code or tap the map.' : 'Your location is not available. Type a ZIP code or tap the map.', 6000); navigator.geolocation ? navigator.geolocation.getCurrentPosition(g => move(custom(g.coords.latitude, g.coords.longitude)), no, { timeout: 9000 }) : no() };
$('star').onclick = () => { const p = S.place, i = S.saved.findIndex(q => q.lat === p.lat && q.lon === p.lon); i >= 0 ? S.saved.splice(i, 1) : S.saved.push(p); persist(); placeUI() };
function placeUI() {
  const t = now(), w = wall(t), z = n => String(n).padStart(2, '0'), n = night(t), J = [['Sunset', n.set], ['Dark', n.dark], ['Midnight', (() => { const q = wall(n.noon); return unwall(q.year, q.month, q.day + 1) })()], ['Before Dawn', n.light]].filter(j => j[1]);
  if (document.activeElement !== $('date')) $('date').value = `${w.year}-${z(w.month)}-${z(w.day)}`; if (document.activeElement !== $('clock')) $('clock').value = `${z(w.hour)}:${z(w.minute)}`;
  $('jumps').innerHTML = J.map((j, i) => `<button data-j="${i}">${j[0]} ${fT(j[1])}</button>`).join('') + '<button data-d="-1">Day Before</button><button data-d="1">Day After</button>'; $('jumps').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.j) setTime(+J[b.dataset.j][1]); else setTime(unwall(w.year, w.month, w.day + +b.dataset.d, w.hour, w.minute)) };
  $('tzn').textContent = `Times are local to ${S.place.name} (${fZ(t)}).`; const on = S.saved.some(q => q.lat === S.place.lat && q.lon === S.place.lon); $('star').textContent = on ? 'Remove From Saved' : 'Save This Place'; $('saved').innerHTML = S.saved.map((p, i) => `<button data-i="${i}">${esc(p.name)}</button>`).join(''); $('saved').onclick = e => { const b = e.target.closest('button'); if (b) move(S.saved[b.dataset.i]) };
  for (const b of $('rseg').children) b.setAttribute('aria-pressed', +b.dataset.r === S.range); for (const b of $('sseg').children) b.setAttribute('aria-pressed', +b.dataset.s === S.speed);
  if (LPW) { const r = placeLP(); $('mapn').textContent = `${S.place.name}: ${sqm(1 + r).toFixed(1)} mag/arcsec², ${r < 1 ? r.toFixed(2) : r.toFixed(1)}× natural. Tap anywhere to move there.`; darkUI() } mapDraw();
}
let dkey = ''; function darkUI() { const k = S.place.lat + ',' + S.place.lon; if (k === dkey) return; dkey = k; const L = darkerPlaces(); $('darker').innerHTML = L.length ? `<h3>Darker Skies Nearby</h3><ul class="list">${L.map((d, i) => `<li><button data-i="${i}"><b>${esc(d.name)}</b><i>${Math.round(d.km / 1.609)} mi</i><small>To the ${d.dir}. ${d.r < 1 ? d.r.toFixed(2) : d.r.toFixed(1)}× natural, in a straight line. Check public access before you go.</small></button></li>`).join('')}</ul>` : ''; $('darker').onclick = e => { const b = e.target.closest('button'); if (b) { const d = L[b.dataset.i]; move({ name: d.name, lat: d.lat, lon: d.lon }) } } }
const dt = () => { const d = $('date').value.split('-').map(Number), c = $('clock').value.split(':').map(Number); if (d.length === 3 && d[0] > 1000 && c.length >= 2 && !isNaN(c[0])) { endTour(); setTime(unwall(...d, c[0], c[1])) } }; $('date').onchange = $('clock').onchange = dt;
$('rseg').onclick = e => { const b = e.target.closest('button'); if (b) { S.range = +b.dataset.r; S.off = 0; rangeUI(); persist(); refresh(true) } }; $('sseg').onclick = e => { const b = e.target.closest('button'); if (b) { S.speed = +b.dataset.s; persist(); placeUI() } };
const rangeUI = () => { $('off').min = -S.range; $('off').max = S.range; $('off').value = S.off };

// ---------- light pollution map ----------
const MV = { lat: HOME.lat, lon: HOME.lon, z: 34 }, mc = $('map'), mx = mc.getContext('2d');   // z = pixels per degree of longitude
const RAMP = { red: [[0, [9, 2, 1]], [.05, [22, 6, 4]], [.35, [46, 13, 8]], [1, [74, 22, 14]], [3, [106, 33, 21]], [9, [146, 48, 31]], [27, [190, 74, 52]], [80, [232, 120, 94]]], color: [[0, [9, 11, 15]], [.05, [20, 26, 36]], [.35, [28, 45, 70]], [1, [38, 74, 78]], [3, [84, 92, 52]], [9, [140, 106, 56]], [27, [172, 104, 78]], [80, [206, 184, 170]]] };
const RLUT = {}; for (const k in RAMP) { RLUT[k] = new Uint8Array(768); for (let q = 0; q < 256; q++) { const r = q2r(q), R = RAMP[k]; let i = 1; while (i < R.length - 1 && r > R[i][0]) i++; const [a, b] = [R[i - 1], R[i]], f = clamp((Math.log(r + .03) - Math.log(a[0] + .03)) / (Math.log(b[0] + .03) - Math.log(a[0] + .03)), 0, 1); for (let c = 0; c < 3; c++) RLUT[k][q * 3 + c] = lerp(a[1][c], b[1][c], f) } }
let mapQ = 0;
function mapDraw() { cancelAnimationFrame(mapQ); mapQ = requestAnimationFrame(() => {
  const r = mc.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height); if (!w || !LPW) return; const lut = RLUT[S.red ? 'red' : 'color'], cl = Math.cos(MV.lat * DEG), zy = MV.z / cl; mc.width = w; mc.height = h; const im = mx.createImageData(w, h), d = im.data; let p = 0;
  for (let y = 0; y < h; y++) { const la = MV.lat - (y - h / 2) / zy; for (let x = 0; x < w; x++, p += 4) { const q = Math.abs(la) > 89 ? 0 : lpCell(la, MV.lon + (x - w / 2) / MV.z) * 3; d[p] = lut[q]; d[p + 1] = lut[q + 1]; d[p + 2] = lut[q + 2]; d[p + 3] = 255 } } mx.putImageData(im, 0, 0);
  const P = pal(), X = lo => w / 2 + (((lo - MV.lon + 540) % 360) - 180) * MV.z, Y = la => h / 2 - (la - MV.lat) * zy; mx.strokeStyle = S.red ? 'rgba(255,140,112,.38)' : 'rgba(220,215,200,.38)'; mx.lineWidth = 1;
  for (const k of ['world', 'states']) { if (k === 'world' && MV.z > 22 && MV.lon > -128 && MV.lon < -64 && MV.lat > 22 && MV.lat < 52) continue; mx.beginPath(); for (const l of LINES[k]) { let px = null; for (let i = 0; i < l.length; i += 2) { const x = X(l[i]), y = Y(l[i + 1]); px == null || Math.abs(x - px) > w ? mx.moveTo(x, y) : mx.lineTo(x, y); px = x } } mx.stroke() }
  const dots = [[S.place.lat, S.place.lon, S.place.name.replace(/^Near /, ''), 1], ...[[42.36, -71.06, 'Boston'], [40.71, -74.01, 'New York'], [41.82, -71.41, 'Providence'], [41.76, -72.68, 'Hartford'], [43.66, -70.26, 'Portland'], [39.95, -75.17, 'Philadelphia'], [38.9, -77.04, 'Washington'], [33.75, -84.39, 'Atlanta'], [25.76, -80.19, 'Miami'], [41.88, -87.63, 'Chicago'], [44.98, -93.27, 'Minneapolis'], [29.76, -95.37, 'Houston'], [32.78, -96.8, 'Dallas'], [39.74, -104.99, 'Denver'], [33.45, -112.07, 'Phoenix'], [36.17, -115.14, 'Las Vegas'], [34.05, -118.24, 'Los Angeles'], [37.77, -122.42, 'San Francisco'], [47.61, -122.33, 'Seattle'], [40.76, -111.89, 'Salt Lake City'], [61.22, -149.9, 'Anchorage'], [21.31, -157.86, 'Honolulu'], [51.51, -.13, 'London'], [30.04, 31.24, 'Cairo'], [-34.6, -58.38, 'Buenos Aires'], [35.68, 139.69, 'Tokyo'], [-33.87, 151.21, 'Sydney']]], used = []; mx.font = '600 13px "Atkinson Hyperlegible Next",system-ui,sans-serif';
  { let n = 0; for (const c of CITY || []) { const x = X(c.lon), y = Y(c.lat); if (x < 0 || x > w || y < 8 || y > h - 4) continue; dots.push([c.lat, c.lon, c.name.split(',')[0]]); if (++n > 16) break } }
  for (const [la, lo, n, me] of dots) { const x = X(lo), y = Y(la); if (x < 0 || x > w || y < 8 || y > h - 4) continue; if (me) { mx.strokeStyle = P.mark; mx.lineWidth = 2; mx.beginPath(); mx.arc(x, y, 8, 0, 7); mx.stroke() } else { mx.fillStyle = P.ink; mx.fillRect(x - 1.5, y - 1.5, 3, 3) } const tw = mx.measureText(n).width, lx = x + (me ? 13 : 6) + tw > w - 4 ? x - tw - 13 : x + (me ? 13 : 6), b = [lx, y - 9, lx + tw, y + 7]; if (used.some(q => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1])) continue; used.push(b); mx.lineWidth = 3; mx.strokeStyle = 'rgba(5,2,1,.8)'; mx.strokeText(n, lx, y + 4); mx.fillStyle = me ? P.mark : S.red ? '#ffab95' : '#e8e2d4'; mx.fillText(n, lx, y + 4) }
}) }
const rampUI = () => { const l = RLUT[S.red ? 'red' : 'color']; $('ramp').style.background = `linear-gradient(90deg,${Array.from({ length: 12 }, (_, i) => { const q = Math.round(i / 11 * 205) * 3; return `rgb(${l[q]},${l[q + 1]},${l[q + 2]})` }).join()})` };
const mz = f => { MV.z = clamp(MV.z * f, 2, 900); mapDraw() }; $('mi').onclick = () => mz(1.8); $('mo').onclick = () => mz(1 / 1.8); mc.addEventListener('wheel', e => { e.preventDefault(); mz(Math.pow(.998, clamp(e.deltaY, -240, 240))) }, { passive: false });
{ const mp = new Map(); let tap = null, md = 0; mc.onpointerdown = e => { mc.setPointerCapture(e.pointerId); mp.set(e.pointerId, [e.offsetX, e.offsetY]); tap = mp.size === 1 ? [e.offsetX, e.offsetY] : null }; mc.onpointermove = e => { const p = mp.get(e.pointerId); if (!p) return; const q = [e.offsetX, e.offsetY]; if (tap && Math.hypot(q[0] - tap[0], q[1] - tap[1]) < 7) return; tap = null; if (mp.size === 1) { MV.lon -= (q[0] - p[0]) / MV.z; MV.lon = ((MV.lon + 540) % 360) - 180; MV.lat = clamp(MV.lat + (q[1] - p[1]) / MV.z * Math.cos(MV.lat * DEG), -64, 74); mapDraw() } mp.set(e.pointerId, q); if (mp.size === 2) { const [a, b] = [...mp.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (md) mz(d / md); md = d } };
  mc.onpointerup = mc.onpointercancel = e => { mp.delete(e.pointerId); md = 0; if (tap && e.type === 'pointerup' && LPW) { const r = mc.getBoundingClientRect(), lo = MV.lon + (tap[0] - r.width / 2) / MV.z, la = MV.lat - (tap[1] - r.height / 2) / MV.z * Math.cos(MV.lat * DEG), keep = { ...MV }; move(custom(clamp(la, -89, 89), ((lo + 540) % 360) - 180)); Object.assign(MV, keep); mapDraw() } tap = null } }

// ---------- boot ----------
function modeUI() { document.documentElement.dataset.mode = S.red ? 'red' : 'color'; $('mode').textContent = S.red ? 'Color' : 'Night Red'; rampUI(); dirty = true }
$('mode').onclick = () => { S.red = !S.red; modeUI(); persist(); if (tab === 'place') mapDraw() };
function onSats() { if (tab === 'tonight') panels(); refresh() }
async function boot(d) {
  Object.assign(S, store.get('planetarium') || {}); if (!S.place || !isFinite(S.place.lat)) S.place = HOME; if (d?.s) Object.assign(S, d.s); $('t-daystars').checked = S.daystars; modeUI(); dimUI(); rangeUI(); TZ = tzOf(S.place); OBS = obsOf(S.place); MV.lat = S.place.lat; MV.lon = S.place.lon; if (d?.tab) tab = d.tab;
  window.claude?.hot?.snapshot?.(() => ({ tab, s: { place: tour ? tour.back.place : S.place, live: tour ? tour.back.live : S.live, anchor: tour ? tour.back.anchor : S.anchor, az: S.az, alt: S.alt, fov: S.fov, lp: tour ? tour.back.lp : S.lp } }));
  let got = 0; const all = Object.values(FILES).reduce((a, b) => a + b); const stp = k => { got += FILES[k]; $('lb').style.width = got / 264 * 100 + '%' };
  try { await loadSky(stp) } catch (e) { $('lt').textContent = typeof DecompressionStream === 'undefined' ? 'This browser is too old to open the star catalogue. Please update it.' : 'The star catalogue did not load. Reload the page to try again.'; console.error(e); return }
  INDEX.push(...SATS); resize(); if (!d?.s) S.alt = homeAlt(); new ResizeObserver(() => { resize(); if (tab === 'place') mapDraw() }).observe($('stage')); ready = true; if (S.live) S.anchor = Date.now(); $('load').remove(); lpUI(); refresh(); if (!store.get('planetarium')) { tab = 'place'; openTab(tab); say('Welcome. Set your location to begin.', 7000) } else openTab(wide.matches ? tab : null); requestAnimationFrame(frame); document.fonts?.ready.then(() => dirty = true);
  loadWeather(); loadSats(); window.claude?.use?.('sample').then(async s => { if (s && (await s.limits()).webSearch) { asker = s; wxUI() } }).catch(() => {});
  try { await loadPlaces(() => {}) } catch (e) { say('The light pollution map did not load. Reload to try again.'); console.error(e); return } setPlace(S.place); layersUI(); buildEvents(); loadCities().then(() => { if ($('zq').value) SG = suggest(); if (tab === 'place') { dkey = ''; placeUI() } }).catch(e => console.error(e));
}
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data);
