import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRockKit } from './rock.js';

const { TYPES, buildGeometry, makeMat, fnv, mulberry32 } = makeRockKit(THREE, mergeVertices);
const $ = id => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- data ----------
const state = { tab: 'week', sort: 'date', week: null, notable: null, idx: 0, err: {} };
const fmtInt = n => n == null ? null : Math.round(n).toLocaleString('en-GB');
const fmt1 = (n, d = 1) => n == null ? null : (+n).toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
const fmtDate = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function typeFor(it) { const s = fnv(it.id); if (it.diameterKm != null && it.diameterKm >= 100) return 'cratered'; if (s % 13 === 0) return 'chalk'; return ['fractured', 'cratered', 'rubble', 'pebble'][s % 4]; }
function list() {
  if (state.tab === 'notable') return state.notable || [];
  const by = { date: (a, b) => (a.approachEpoch ?? 0) - (b.approachEpoch ?? 0), closest: (a, b) => (a.missKm ?? 1e18) - (b.missKm ?? 1e18),
    largest: (a, b) => (b.diameterMaxM ?? 0) - (a.diameterMaxM ?? 0), fastest: (a, b) => (b.speedKms ?? 0) - (a.speedKms ?? 0) };
  return [...(state.week || [])].sort(by[state.sort]);
}
const current = () => list()[state.idx];
async function load(tab) {
  if (state[tab] || state.err[tab] === 'loading') return;
  state.err[tab] = 'loading'; render();
  try {
    const r = await fetch(tab === 'week' ? '/api/today' : '/api/notable'); const j = await r.json();
    if (!r.ok || !Array.isArray(j.items)) throw new Error(j.error || 'Bad response');
    state[tab] = j.items; state.err[tab] = null;
  } catch (e) { state.err[tab] = e.message || 'Could not load data'; }
  render();
}

// ---------- info pane ----------
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
const btn = (txt, fn, cls = 'b') => { const b = el('button', cls, txt); b.type = 'button'; b.addEventListener('click', fn); return b; };
const link = (href, txt) => { const a = el('a', null, txt); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
function seg(opts, cur, fn) { const s = el('div', 'seg'); for (const [k, l] of opts) { const b = btn(l, () => fn(k), 'b' + (cur === k ? ' on' : '')); b.setAttribute('aria-pressed', cur === k); s.append(b); } return s; }
function dl(pairs) { const d = el('dl', 'rec'); for (const [k, v] of pairs) { if (v == null || v === '') continue; const dd = el('dd'); v instanceof Node ? dd.append(v) : (dd.textContent = v); d.append(el('dt', null, k), dd); } return d; }
let shownId = null;
function render() {
  const items = list(), err = state.err[state.tab];
  if (state.idx >= items.length) state.idx = 0;
  const it = items[state.idx], info = $('info');
  const head = el('div', 'head');
  const kicker = el('div', 'kicker', state.tab === 'week' ? 'Passing Earth this week' : 'Notable');
  const name = el('h1', null, it ? it.name : (err && err !== 'loading' ? 'No data' : 'Loading'));
  const type = el('div', 'kicker', it ? TYPES[typeFor(it)].label + ' · shape generated' : '');
  head.append(kicker, name, type);
  let body;
  if (err === 'loading' || (!it && !err)) body = el('div', 'note', 'Fetching data…');
  else if (err) { body = el('div'); body.append(el('div', null, 'Could not load the data. ' + err), btn('Try again', () => { state.err[state.tab] = null; load(state.tab); })); }
  else {
    const o = orbits.get(it.id), ok = o && o !== 'loading' && !o.error;
    const flags = el('span'); if (it.hazardous) flags.append(el('span', 'flag', 'Potentially hazardous')); if (it.sentry) flags.append(el('span', 'flag', 'On impact-risk list'));
    const orbitLine = ok ? `${fmt1(o.a, 2)} au · e ${fmt1(o.e, 2)} · ${fmt1(o.i, 1)}° · ${fmtInt(o.per)} d lap` : null;
    body = state.tab === 'week'
      ? dl([['Closest', it.approach], ['Miss', it.missKm != null ? fmtInt(it.missKm) + ' km · ' + fmt1(it.missLd) + ' LD' : null], ['Speed', it.speedKms != null ? fmt1(it.speedKms) + ' km/s' : null],
          ['Size', it.diameterMinM != null ? fmtInt(it.diameterMinM) + '–' + fmtInt(it.diameterMaxM) + ' m' : null], ['Orbit', orbitLine],
          ['Orbits meet', ok && o.moid != null ? fmt1(o.moid, 3) + ' au' : null], ['Flags', flags.childNodes.length ? flags : null], ['Source', it.url ? link(it.url, 'JPL record') : null]])
      : dl([['Note', it.tag], ['Size', it.diameterKm != null ? fmt1(it.diameterKm) + ' km' : null], ['Spin', it.rotationH != null ? fmt1(it.rotationH, 2) + ' h' : null],
          ['Class', it.orbitClass], ['Orbit', orbitLine], ['Orbits meet', ok && o.moid != null ? fmt1(o.moid, 3) + ' au' : null], ['Source', it.url ? link(it.url, 'JPL record') : null]]);
  }
  const ctrls = el('div', 'ctrls');
  ctrls.append(seg([['week', 'This week'], ['notable', 'Notable']], state.tab, k => { state.tab = k; state.idx = 0; load(k); render(); }));
  if (state.tab === 'week') ctrls.append(seg([['date', 'Soonest'], ['closest', 'Closest'], ['largest', 'Largest'], ['fastest', 'Fastest']], state.sort, k => { state.sort = k; state.idx = 0; render(); }));
  const nav = el('div', 'row'); nav.append(btn('‹', () => go(-1), 'b sq'), btn('›', () => go(1), 'b sq'), el('span', 'count', items.length ? (state.idx + 1) + ' / ' + items.length : ''));
  ctrls.append(nav);
  const note = el('div', 'note'); note.append('Data: ', link('https://api.nasa.gov/', 'NASA NeoWs'), ', ', link('https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html', 'JPL SBDB'), '. Shapes are generated. Orbits are simplified two-body paths.');
  info.replaceChildren(head, body, ctrls, note);
  $('spLabel').textContent = it ? TYPES[typeFor(it)].label : '';
  if (it && it.id !== shownId) { shownId = it.id; showRock(it); loadOrbit(it); resetView(); if (it.approachEpoch) setTime(it.approachEpoch); }
  drawOrbit(); updateOrbitBar();
}
function go(d) { const n = list().length; if (!n) return; state.idx = (state.idx + d + n) % n; render(); }
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); });

// ---------- specimen pane ----------
const spPane = $('specimen'), canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.setClearColor(0, 0);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, .1, 100);
const key = new THREE.DirectionalLight(0xffffff, 3.8); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .015; key.shadow.radius = 2;
scene.add(key, key.target, new THREE.AmbientLight(0xffffff, .02));
const holder = new THREE.Group(); scene.add(holder);
let rock = null, rockR = 1, spin = .05, dragV = { x: 0, y: 0 }, dragging = false;
const geoCache = new Map();
function showRock(it) {
  spPane.classList.add('busy');
  setTimeout(() => {
    const t = typeFor(it), seed = fnv(it.id), k = seed + t;
    if (!geoCache.has(k)) geoCache.set(k, buildGeometry(t, seed, 72));
    const geo = geoCache.get(k);
    if (rock) { holder.remove(rock); rock.material.dispose(); }
    rock = new THREE.Mesh(geo, makeMat(t, true)); rock.castShadow = rock.receiveShadow = true;
    const r = mulberry32(seed); rock.rotation.set(r() * .6, r() * 6, r() * .4); holder.rotation.set(0, 0, 0); holder.add(rock);
    rockR = geo.boundingSphere.radius;
    spin = it.speedKms != null ? .03 + Math.min(it.speedKms, 40) * .006 : (it.rotationH ? Math.min(.3, 1.2 / it.rotationH) : .05);
    spPane.classList.remove('busy'); layoutRock();
  }, 20);
}
function layoutRock() {
  const W = spPane.clientWidth, H = spPane.clientHeight; if (!W || !H) return;
  renderer.setSize(W, H, false);
  const floorH = H * .16, avail = H - floorH, FH = H + floorH;
  cam.aspect = W / FH; cam.setViewOffset(W, FH, 0, floorH, W, H);
  const px = Math.max(60, Math.min(avail * .74, W * .74)), d = rockR * FH / (Math.tan(10 * Math.PI / 180) * px);
  cam.position.set(0, 0, d); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
  const sc = key.shadow.camera; sc.left = sc.bottom = -rockR * 1.2; sc.right = sc.top = rockR * 1.2; sc.near = 1; sc.far = 40; sc.updateProjectionMatrix();
}
// drag to rotate, with a little momentum
let last = null;
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); dragging = true; last = [e.clientX, e.clientY, performance.now()]; dragV = { x: 0, y: 0 }; });
canvas.addEventListener('pointermove', e => {
  if (!dragging) return; const now = performance.now(), dx = e.clientX - last[0], dy = e.clientY - last[1], dt = Math.max(8, now - last[2]);
  holder.rotation.y += dx * .01; holder.rotation.x = Math.max(-1.3, Math.min(1.3, holder.rotation.x + dy * .01));
  dragV = { x: dy * .01 / dt * 1000, y: dx * .01 / dt * 1000 }; last = [e.clientX, e.clientY, now];
});
const endDrag = () => { dragging = false; };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

// ---------- orbit pane ----------
// Keplerian elements, ecliptic J2000. Planets from JPL "Approximate Positions of the Planets", Table 1 (1800 AD to 2050 AD).
const D2R = Math.PI / 180, JD = ms => ms / 864e5 + 2440587.5;
const planet = (name, a, e, I, L, peri, node, Lrate) => ({ name, a, e, i: I, om: node, w: peri - node, ma: L - peri, epoch: 2451545, n: Lrate / 36525 });
const PLANETS = [
  planet('Mercury', .38709927, .20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 149472.67411175),
  planet('Venus', .72333566, .00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 58517.81538729),
  planet('Earth', 1.00000261, .01671123, -.00001531, 100.46457166, 102.93768193, 0, 35999.37244981),
  planet('Mars', 1.52371034, .0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 19140.30268499),
  planet('Jupiter', 5.202887, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, 3034.74612775),
];
const EARTH = PLANETS[2];
const orbits = new Map();
function kepler(M, e) { let E = e < .8 ? M : Math.PI; for (let k = 0; k < 40; k++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-10) break; } return E; }
function pt(o, E) {
  const xp = o.a * (Math.cos(E) - o.e), yp = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const O = o.om * D2R, w = o.w * D2R, i = o.i * D2R, cO = Math.cos(O), sO = Math.sin(O), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(i), si = Math.sin(i);
  return [xp * (cO * cw - sO * sw * ci) - yp * (cO * sw + sO * cw * ci), xp * (sO * cw + cO * sw * ci) - yp * (sO * sw - cO * cw * ci), xp * sw * si + yp * cw * si];
}
const posAt = (o, ms) => pt(o, kepler(((o.ma + o.n * (JD(ms) - o.epoch)) % 360) * D2R, o.e));
async function loadOrbit(it) {
  if (orbits.has(it.id)) return; orbits.set(it.id, 'loading');
  try { const r = await fetch('/api/orbit?id=' + encodeURIComponent(it.id)); const j = await r.json(); if (!r.ok || !j.orbit) throw new Error(j.error || 'No orbit'); orbits.set(it.id, j.orbit); }
  catch (e) { orbits.set(it.id, { error: e.message || 'Could not load orbit' }); }
  if (current() && current().id === it.id) { resetView(); render(); }
}
const svg = $('orbitSvg'), orPane = $('orbit');
const view = { z: 1, x: 0, y: 0 };   // zoom and pan in screen pixels
let orbitT = Date.now(), playing = false;
function resetView() { view.z = 1; view.x = 0; view.y = 0; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function drawOrbit() {
  const it = current(), W = orPane.clientWidth, H = orPane.clientHeight; if (!W) return;
  const o = it && orbits.get(it.id);
  if (!it || !o || o === 'loading' || o.error) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" class="ol">${o && o.error ? esc(o.error) : 'Loading orbit…'}</text>`; return; }
  const T = 1.0, cT = Math.cos(T), sT = Math.sin(T), barH = document.querySelector('.bar').offsetHeight || 64;
  const R = Math.max(o.ad || o.a * (1 + o.e), 1.15) * 1.08, base = Math.min(W * .46, (H - barH - 40) * .5 / cT) / R, s = base * view.z;
  const cx = W / 2 + view.x, cy = (H - barH) / 2 + 10 + view.y;
  const P = p => [cx + p[0] * s, cy - (p[1] * cT + p[2] * sT) * s];
  const path = (obj, split) => { let up = '', dn = '', pu = null; for (let k = 0; k <= 360; k++) { const p = pt(obj, k / 360 * 2 * Math.PI), q = P(p), u = !split || p[2] >= 0, c = q[0].toFixed(1) + ' ' + q[1].toFixed(1); if (u) up += (pu === true ? 'L' : 'M') + c; else dn += (pu === false ? 'L' : 'M') + c; pu = u; } return { up, dn }; };
  let out = `<circle cx="${cx}" cy="${cy}" r="5" class="sun"/><text x="${cx + 9}" y="${cy - 8}" class="ol dim">Sun</text>`;
  let earthMark = '';
  for (const pl of PLANETS) {
    const isE = pl === EARTH, pp = path(pl, false), q = P(posAt(pl, orbitT));
    if (isE) { earthMark = `<circle cx="${q[0]}" cy="${q[1]}" r="10" class="here"/>` + (reduce ? '' : `<circle cx="${q[0]}" cy="${q[1]}" r="6" class="pulse"><animate attributeName="r" from="6" to="22" dur="2.4s" repeatCount="indefinite"/><animate attributeName="opacity" from=".7" to="0" dur="2.4s" repeatCount="indefinite"/></circle>`)
        + `<circle cx="${q[0]}" cy="${q[1]}" r="4.5" class="earth"/><text x="${q[0] - 15}" y="${q[1] + 20}" text-anchor="end" class="ol here-l">Earth</text><text x="${q[0] - 15}" y="${q[1] + 34}" text-anchor="end" class="ol here-s">you are here</text>`;
      out += `<path d="${pp.up}" class="eoh"/><path d="${pp.up}" class="eo"/>`; continue; }
    out += `<path d="${pp.up}" class="po"/>`;
    if (q[0] > -50 && q[0] < W + 50 && q[1] > -50 && q[1] < H + 50) out += `<circle cx="${q[0]}" cy="${q[1]}" r="2.5" class="pl"/><text x="${q[0] + 7}" y="${q[1] - 7}" class="ol dim">${pl.name}</text>`;
  }
  const ao = path(o, true), A = P(posAt(o, orbitT));
  out += `<path d="${ao.dn}" class="ad"/><path d="${ao.up}" class="au"/>`;
  if (it.approachEpoch) {
    const e2 = P(posAt(EARTH, it.approachEpoch)), a2 = P(posAt(o, it.approachEpoch)), right = a2[0] + 270 > W;
    out += `<line x1="${e2[0]}" y1="${e2[1]}" x2="${a2[0]}" y2="${a2[1]}" class="ca"/><circle cx="${a2[0]}" cy="${a2[1]}" r="6" class="ring"/>
      <text x="${right ? a2[0] - 10 : a2[0] + 10}" y="${a2[1] + 18}" text-anchor="${right ? 'end' : 'start'}" class="ol">Closest approach · ${esc(fmtDate(it.approachEpoch))}</text>`;
  }
  const right = A[0] + 12 + it.name.length * 7.5 > W;
  out += earthMark;
  out += `<circle cx="${A[0]}" cy="${A[1]}" r="4" class="ast"/><text x="${right ? A[0] - 9 : A[0] + 9}" y="${A[1] - 9}" text-anchor="${right ? 'end' : 'start'}" class="ol b">${esc(it.name)}</text>`;
  out += `<text x="${W - 20}" y="28" text-anchor="end" class="ol big">${esc(fmtDate(orbitT))}</text>
    ${W > 640 ? '<text x="20" y="28" class="ol dim">Orbit · drag to pan, scroll or pinch to zoom</text>' : ''}
    <g class="legend" transform="translate(20 ${H - barH - 16})"><line x1="0" y1="0" x2="22" y2="0" class="au"/><text x="30" y="4" class="ol dim">above Earth’s orbital plane</text>
    <line x1="250" y1="0" x2="272" y2="0" class="ad"/><text x="280" y="4" class="ol dim">below</text>
    <line x1="350" y1="0" x2="372" y2="0" class="eo"/><text x="380" y="4" class="ol dim">Earth’s orbit</text></g>`;
  svg.innerHTML = out;
}
// pan and zoom
const ptrs = new Map(); let pinch = null;
function zoomAt(f, sx, sy) { const W = orPane.clientWidth, H = orPane.clientHeight, cx = W / 2 + view.x, cy = (H - (document.querySelector('.bar').offsetHeight || 64)) / 2 + 10 + view.y, nz = Math.min(60, Math.max(.25, view.z * f)), k = nz / view.z;
  view.x += (sx - cx) * (1 - k); view.y += (sy - cy) * (1 - k); view.z = nz; drawOrbit(); }
svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
svg.addEventListener('pointerdown', e => { svg.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; } });
svg.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 2 && pinch) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = svg.getBoundingClientRect();
    zoomAt(d / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); pinch.d = d; return; }
  view.x += e.clientX - prev[0]; view.y += e.clientY - prev[1]; drawOrbit();
});
const endP = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
svg.addEventListener('pointerup', endP); svg.addEventListener('pointercancel', endP);
svg.addEventListener('dblclick', () => { resetView(); drawOrbit(); });
// time bar
const base = Date.now(), slider = $('date');
function setTime(ms) { orbitT = ms; slider.value = Math.round((ms - base) / 864e5); drawOrbit(); }
slider.addEventListener('input', () => { orbitT = base + (+slider.value) * 864e5; setPlay(false); drawOrbit(); });
const playB = $('play');
function setPlay(v) { playing = v; playB.textContent = v ? 'Pause' : 'Play'; }
playB.addEventListener('click', () => setPlay(!playing));
$('today').addEventListener('click', () => setTime(Date.now()));
$('closest').addEventListener('click', () => { const it = current(); if (it && it.approachEpoch) setTime(it.approachEpoch); });
$('zin').addEventListener('click', () => zoomAt(1.5, orPane.clientWidth / 2, (orPane.clientHeight - 64) / 2));
$('zout').addEventListener('click', () => zoomAt(1 / 1.5, orPane.clientWidth / 2, (orPane.clientHeight - 64) / 2));
$('fit').addEventListener('click', () => { resetView(); drawOrbit(); });
function updateOrbitBar() { const it = current(); $('closest').disabled = !(it && it.approachEpoch); }

// ---------- transmission glitch ----------
// Occasional short jolt on the specimen pane, like a weak broadcast signal.
function glitch() {
  if (!reduce) { spPane.classList.add('glitch'); setTimeout(() => spPane.classList.remove('glitch'), 140 + Math.random() * 160); }
  setTimeout(glitch, 2500 + Math.random() * 6000);
}
setTimeout(glitch, 3000);

// ---------- lab ----------
const labRoot = $('lab');
let labMod = null;
async function showLab() { labMod = labMod || await import('./lab.js'); labMod.openLab(labRoot); history.replaceState(null, '', '#lab'); }
function showSpecimens() { if (labMod) labMod.closeLab(labRoot); history.replaceState(null, '', location.pathname); }
$('toLab').addEventListener('click', showLab);
$('toSpec').addEventListener('click', showSpecimens);
if (location.hash === '#lab') showLab();

// ---------- grain, layout, loop ----------
const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gx = gc.getContext('2d'), gi = gx.createImageData(256, 256);
for (let i = 0; i < gi.data.length; i += 4) { const v = Math.random() * 255; gi.data[i] = gi.data[i + 1] = gi.data[i + 2] = v; gi.data[i + 3] = 255; } gx.putImageData(gi, 0, 0);
const grains = document.querySelectorAll('.grain'); grains.forEach(g => g.style.backgroundImage = `url(${gc.toDataURL()})`);
new ResizeObserver(() => { layoutRock(); drawOrbit(); }).observe(document.body);
const clock = new THREE.Clock(); let gt = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime; gt += dt;
  if (!reduce && gt > .08) { gt = 0; const p = `${Math.random() * 256 | 0}px ${Math.random() * 256 | 0}px`; grains.forEach(g => g.style.backgroundPosition = p); }
  const az = (reduce ? 80 : 78 + 34 * Math.sin(t * .22)) * D2R, e = 14 * D2R;
  key.position.set(-Math.sin(az) * Math.cos(e) * 12, Math.sin(e) * 12, Math.cos(az) * Math.cos(e) * 12);
  if (rock) {
    if (!dragging) { holder.rotation.y += dragV.y * dt; holder.rotation.x = Math.max(-1.3, Math.min(1.3, holder.rotation.x + dragV.x * dt)); dragV.x *= .94; dragV.y *= .94; if (!reduce) rock.rotation.y += dt * spin; }
    rock.updateMatrixWorld(true); rock.material.userData.U.uRot.value.setFromMatrix4(rock.matrixWorld);
  }
  renderer.render(scene, cam);
  if (playing) { orbitT += dt * 30 * 864e5; slider.value = Math.round((orbitT - base) / 864e5); drawOrbit(); }
  requestAnimationFrame(frame);
}
render(); load('week'); frame();
window.__ready = true;
window.__test = { next: () => go(1), tab: t => { state.tab = t; load(t); render(); }, zoom: f => zoomAt(f, orPane.clientWidth / 2, orPane.clientHeight / 2) };
