// Orbit view: a tilted ecliptic plane drawn like a phosphor tube monitor.
// Scene is drawn to an offscreen canvas only when something changes, then composited with bloom.
// Effects (occasional flare, live-TV cut on navigation) run for a fraction of a second, then stop.

const D2R = Math.PI / 180, AU_KM = 149597870.7, DAY = 864e5;
const JD = ms => ms / DAY + 2440587.5;
const planet = (name, a, e, I, L, peri, node, Lrate) => ({ name, a, e, i: I, om: node, w: peri - node, ma: L - peri, epoch: 2451545, n: Lrate / 36525 });
// JPL "Approximate Positions of the Planets", Table 1 (1800 AD to 2050 AD).
const PLANETS = [
  planet('Mercury', .38709927, .20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 149472.67411175),
  planet('Venus', .72333566, .00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 58517.81538729),
  planet('Earth', 1.00000261, .01671123, -.00001531, 100.46457166, 102.93768193, 0, 35999.37244981),
  planet('Mars', 1.52371034, .0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 19140.30268499),
  planet('Jupiter', 5.202887, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, 3034.74612775),
];
const EARTH = PLANETS[2];
function kepler(M, e) { let E = e < .8 ? M : Math.PI; for (let k = 0; k < 30; k++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-9) break; } return E; }
function pt(o, E) {
  const xp = o.a * (Math.cos(E) - o.e), yp = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const O = o.om * D2R, w = o.w * D2R, i = (o.i || 0) * D2R, cO = Math.cos(O), sO = Math.sin(O), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(i), si = Math.sin(i);
  return [xp * (cO * cw - sO * sw * ci) - yp * (cO * sw + sO * cw * ci), xp * (sO * cw + cO * sw * ci) - yp * (sO * sw - cO * cw * ci), xp * sw * si + yp * cw * si];
}
const posAt = (o, ms) => pt(o, kepler(((((o.ma + o.n * (JD(ms) - o.epoch)) % 360) + 360) % 360) * D2R, o.e));

const TILT = 55 * D2R, YAW = -25 * D2R, ZX = 3, CAM = 6;
const FONT = '"IBM Plex Mono", ui-monospace, monospace';
const ink = a => `rgba(236,240,234,${Math.min(1, a * 1.3 + .1).toFixed(3)})`;
const iso = ms => new Date(ms).toISOString().slice(0, 10);

export function createOrbit({ pane, canvas, bar, reduce, getItem, getOrbit, getPass, fmtDate, onTime }) {
  const M = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, T = Date.now();
  const view = { z: 1, x: 0, y: 0 };
  // two scene buffers so the previous picture can ghost through a cut
  const mk = () => { const c = document.createElement('canvas'); return { c, g: c.getContext('2d'), v: 0, id: null, tints: {} }; };
  let cur = mk(), prev = mk();
  const small = document.createElement('canvas'), smallG = small.getContext('2d');
  const mid = document.createElement('canvas'), midG = mid.getContext('2d');
  const tmp = document.createElement('canvas'), tmpG = tmp.getContext('2d');
  let dust = null, dustT = null, dustXYZ = null, dirty = true, fx = null, raf = 0, waitSince = 0, mode = 'pass', detail = false;
  // intro sequence: a few seconds of the orbit, a cut, then the pass drawing in to closest approach
  let seq = null, seqFor = null, lastItem = null, quiet = false, reveal = true;
  const em = () => seq ? seq.mode : mode;

  fetch('/api/lab/dust').then(r => r.ok ? r.json() : null).then(j => {
    if (!j || !Array.isArray(j.items)) return;
    dust = j.items.map(r => ({ a: r[0], e: r[1], om: r[2], w: r[3], ma: r[4], epoch: r[5], i: 0, n: 0.9856076686 / Math.pow(r[0], 1.5) }));
    invalidate();
  }).catch(() => {});
  if (document.fonts) document.fonts.ready.then(invalidate);

  function size() {
    const r = pane.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2);
    W = Math.round(r.width); H = Math.round(r.height);
    for (const c of [canvas, cur.c, prev.c, tmp]) { c.width = W * dpr; c.height = H * dpr; }
    small.width = Math.ceil(W * dpr / 4); small.height = Math.ceil(H * dpr / 4); mid.width = Math.ceil(W * dpr / 2); mid.height = Math.ceil(H * dpr / 2);
    cur.v++; cur.tints = {}; dirty = true;
  }
  const barH = () => bar.offsetHeight || 64;
  function frameOf(o) {
    const R = Math.max(o && o.ad ? o.ad : 1.2, 1.2) * 1.1, avail = H - barH() - (W < 600 ? 70 : 110);
    const base = Math.min(W * .44 / R, avail * .5 / (R * Math.cos(TILT) + .12));
    return { s: base * view.z, cx: W / 2 + view.x, cy: (H - barH()) / 2 + (W < 600 ? 22 : 30) + view.y };
  }
  function projector(o) {
    const { s, cx, cy } = frameOf(o), cY = Math.cos(YAW), sY = Math.sin(YAW), cT = Math.cos(TILT), sT = Math.sin(TILT);
    return p => { const x = p[0] * cY - p[1] * sY, y = p[0] * sY + p[1] * cY, z = p[2] * ZX, y2 = y * cT + z * sT, d = y * sT - z * cT, k = CAM / (CAM + d); return [cx + x * s * k, cy - y2 * s * k, k]; };
  }

  // ---------- scene ----------
  function kit(g) {
    const boxes = [], sm = W < 600;
    const fits = b => b.x >= 4 && b.y >= 4 && b.x + b.w <= W - 4 && b.y + b.h <= H - barH() && !boxes.some(q => b.x < q.x + q.w && b.x + b.w > q.x && b.y < q.y + q.h && b.y + b.h > q.y);
    const text = (s, x, y, a, size = 11, al = 'left', weight = 400) => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = ink(a); g.textAlign = al; g.fillText(s, x, y); };
    // place a label near a point, trying corners in order; skipped if nothing fits unless forced
    const label = (lines, px, py, opts = {}) => {
      const gap = opts.gap ?? 9, lh = opts.lh ?? 14;
      const w = Math.max(...lines.map(l => { g.font = `${l[3] || 400} ${l[2] || 11}px ${FONT}`; return g.measureText(l[0]).width; })), h = lines.length * lh;
      const cand = opts.order || ['ne', 'se', 'nw', 'sw'];
      const inside = b => b.x >= 4 && b.y >= 4 && b.x + b.w <= W - 4 && b.y + b.h <= H - barH();
      const at = c => { const x = c[1] === 'e' ? px + gap : px - gap - w, y = c[0] === 'n' ? py - gap - h : py + gap; return { x, y, b: { x: x - 2, y: y - 2, w: w + 4, h: h + 4 } }; };
      let pick = cand.map(at).find(p => fits(p.b));
      // nothing free next to the point: move the label out along a leader line
      if (!pick && (opts.lead || opts.force)) {
        const r0 = opts.r0 ?? 7;
        outer: for (const r of [34, 56, 82, 112, 146]) for (const deg of [-40, -140, 40, 140, -90, 90, -15, -165, 15, 165]) {
          const a = deg * Math.PI / 180, ax = px + Math.cos(a) * r, ay = py + Math.sin(a) * r, right = Math.cos(a) >= 0;
          const x = right ? ax + 12 : ax - 12 - w, y = ay - h / 2, b = { x: x - 2, y: y - 2, w: w + 4, h: h + 4 };
          const clear = [.35, .55, .75, .95].every(f => { const qx = px + Math.cos(a) * r * f, qy = py + Math.sin(a) * r * f; return !boxes.some(q => qx > q.x && qx < q.x + q.w && qy > q.y && qy < q.y + q.h); });
          if (clear && fits(b)) { pick = { x, y, b, lead: [px + Math.cos(a) * r0, py + Math.sin(a) * r0, ax, ay, right ? ax + 8 : ax - 8] }; break outer; }
        }
      }
      if (!pick && opts.force) pick = cand.map(at).find(p => inside(p.b)) || at(cand[0]);
      if (!pick) return false;
      if (pick.lead) { const [x0, y0, ax, ay, x2] = pick.lead; g.strokeStyle = ink(.5); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y0); g.lineTo(ax, ay); g.lineTo(x2, ay); g.stroke(); g.fillStyle = ink(.6); g.fillRect(x0 - 1, y0 - 1, 2, 2);
        for (let f = .2; f <= 1; f += .2) boxes.push({ x: x0 + (ax - x0) * f - 3, y: y0 + (ay - y0) * f - 3, w: 6, h: 6 }); }
      boxes.push(pick.b); lines.forEach((l, k) => text(l[0], pick.x, pick.y + lh * (k + .8), l[1], l[2] || 11, 'left', l[3] || 400)); return true;
    };
    const header = (it, sub, right2) => {
      if (it) { const nm = it.name || ''; text(nm, 18, 30, 1, sm ? 15 : 17, 'left', 500); boxes.push({ x: 10, y: 10, w: 20 + nm.length * 10, h: 30 });
        if (sub && !sm) { text(sub, 18, 49, .45, 10); boxes.push({ x: 10, y: 38, w: 16 + sub.length * 6.6, h: 16 }); } }
      text(new Date(T).toISOString().slice(0, 16).replace('T', '  ') + ' UTC', W - 18, 30, .85, sm ? 11 : 12, 'right', 500); boxes.push({ x: W - 190, y: 12, w: 182, h: 24 });
      if (!sm && right2) { text(right2, W - 18, 49, .3, 10, 'right'); boxes.push({ x: W - 18 - right2.length * 6.6, y: 38, w: right2.length * 6.6, h: 16 }); }
    };
    return { boxes, fits, text, label, header, sm };
  }
  const subLine = (it, o) => [o && o.cls ? o.cls.toUpperCase() : (it && it.orbitClass ? it.orbitClass.toUpperCase() : null),
    it && it.diameterMinM != null ? Math.round(it.diameterMinM) + '–' + Math.round(it.diameterMaxM) + ' M' : (it && it.diameterKm != null ? it.diameterKm + ' KM' : null),
    it && (it.hazardous || it.pha) ? 'POTENTIALLY HAZARDOUS' : null, it && it.sentry ? 'ON IMPACT-RISK LIST' : null].filter(Boolean).join(' · ');
  const nice = n => n.toLocaleString('en-GB', { maximumFractionDigits: 0 });

  // ---------- cam 1: the pass, Earth-centred, in the plane of the flyby ----------
  const LD = 384400, GEO = 42164;
  function interp(rows, t0, stepMs, ms) { const f = (ms - t0) / stepMs, i = Math.floor(f); if (i < 0 || i >= rows.length - 1) return null; const a = rows[i], b = rows[i + 1], k = f - i; return a.map((v, j) => v + (b[j] - v) * k); }
  function passGeom(p) {
    if (p._g) return p._g;
    const st = p.stepH * 36e5; let bi = 0, bd = Infinity;
    p.rock.forEach((r, i) => { const d = Math.hypot(r[0], r[1], r[2]); if (d < bd) { bd = d; bi = i; } });
    let bt = p.t0 + bi * st;
    for (let ms = bt - 2 * st; ms <= bt + 2 * st; ms += 6e4) { const r = interp(p.rock, p.t0, st, ms); if (!r) continue; const d = Math.hypot(r[0], r[1], r[2]); if (d < bd) { bd = d; bt = ms; } }
    // JPL's own close-approach time and distance take precedence over the hourly track
    if (p.t) bt = p.t;
    if (p.distAu) bd = p.distAu * 149597870.7; else if (p.missKm) bd = p.missKm;
    const c = interp(p.rock, p.t0, st, bt) || p.rock[bi], v = Math.hypot(c[3], c[4], c[5]);
    const e1 = [c[3] / v, c[4] / v, c[5] / v], dot = c[0] * e1[0] + c[1] * e1[1] + c[2] * e1[2], q = [c[0] - dot * e1[0], c[1] - dot * e1[1], c[2] - dot * e1[2]], ql = Math.hypot(...q) || 1, e2 = q.map(x => x / ql);
    return p._g = { tCA: bt, dCA: bd, vCA: v, e1, e2, st };
  }
  function drawPass(g, it, o, p) {
    const K = kit(g), { text, label, sm } = K;
    K.header(it, subLine(it, o), 'CAM 1 · PASS · EARTH-CENTRED');
    if (!it || !p || p === 'loading' || p.error || p.none) {
      const msg = p && p.none ? 'NO APPROACH WITHIN 0.2 AU BEFORE 2100 · SEE CAM 2' : p && p.error ? 'NO SIGNAL FROM JPL · ' + String(p.error).toUpperCase() : 'ACQUIRING SIGNAL';
      text(msg, W / 2, (H - barH()) / 2, .6, 12, 'center'); return;
    }
    const G = passGeom(p), prj = r => [r[0] * G.e1[0] + r[1] * G.e1[1] + r[2] * G.e1[2], r[0] * G.e2[0] + r[1] * G.e2[1] + r[2] * G.e2[2]];
    const R = Math.max(G.dCA * 1.8, LD * 1.4), base = Math.min(W * (sm ? .4 : .34), (H - barH() - (sm ? 80 : 130)) * .5) / R, s = base * view.z;
    const ex = W * (sm ? .36 : .4) + view.x, ey = (H - barH()) / 2 + (sm ? 26 : 34) + view.y;
    const S = r => { const a = prj(r); return [ex + a[1] * s, ey - a[0] * s]; };
    // range rings, in Moon distances
    const ldR = G.dCA / LD, unit = ldR < 2.5 ? .5 : ldR < 8 ? 1 : ldR < 20 ? 5 : ldR < 60 ? 10 : 25;
    g.lineWidth = 1;
    for (let r = unit; r * LD * s < Math.hypot(W, H) && r <= Math.max(ldR * 1.5, 1.5); r += unit) { if (Math.abs(r - 1) < 1e-6) continue; g.strokeStyle = ink(.07); g.setLineDash([2, 5]); g.beginPath(); g.arc(ex, ey, r * LD * s, 0, 7); g.stroke(); g.setLineDash([]); }
    g.strokeStyle = ink(.55); g.lineWidth = 1.3; g.beginPath(); g.arc(ex, ey, LD * s, 0, 7); g.stroke();
    if (GEO * s > 4) { g.strokeStyle = ink(.3); g.lineWidth = 1; g.beginPath(); g.arc(ex, ey, GEO * s, 0, 7); g.stroke(); }
    // Earth
    g.fillStyle = ink(1); g.beginPath(); g.arc(ex, ey, 4.5, 0, 7); g.fill(); g.strokeStyle = ink(.9); g.lineWidth = 1.2; g.beginPath(); g.arc(ex, ey, 11, 0, 7); g.stroke();
    K.boxes.push({ x: ex - 14, y: ey - 14, w: 28, h: 28 });
    // Moon, with its path over the window
    const mst = p.moonStepH * 36e5;
    g.strokeStyle = ink(.18); g.beginPath(); p.moon.forEach((m, i) => { const q = S(m); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke();
    const mNow = interp(p.moon, p.t0, mst, Math.min(Math.max(T, p.t0), p.t0 + mst * (p.moon.length - 1) - 1)), mq = mNow && S(mNow);
    if (mq) { g.fillStyle = ink(.85); g.beginPath(); g.arc(mq[0], mq[1], 3, 0, 7); g.fill(); K.boxes.push({ x: mq[0] - 5, y: mq[1] - 5, w: 10, h: 10 }); }
    // track: traversed part brighter, six-hour ticks
    const pts = p.rock.map(S), nowI = (T - p.t0) / G.st;
    g.lineWidth = 1; g.strokeStyle = ink(.28); g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke();
    if (nowI > 0) { g.lineWidth = 1.6; g.strokeStyle = ink(.85); g.beginPath(); for (let i = 0; i <= Math.min(nowI, pts.length - 1); i++) { const q = pts[i]; i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); } const nr = interp(p.rock, p.t0, G.st, T); if (nr) { const q = S(nr); g.lineTo(q[0], q[1]); } g.stroke(); }
    const caQ = S(interp(p.rock, p.t0, G.st, G.tCA)), dir = [pts[Math.min(pts.length - 1, 1)][0] - pts[0][0], pts[Math.min(pts.length - 1, 1)][1] - pts[0][1]], dl = Math.hypot(...dir) || 1, nx = -dir[1] / dl, ny = dir[0] / dl;
    for (let h = -72; h <= 72; h += 6) { const r = interp(p.rock, p.t0, G.st, G.tCA + h * 36e5); if (!r) continue; const q = S(r), L = h % 24 ? 3 : 7; g.strokeStyle = ink(h % 24 ? .35 : .7); g.lineWidth = 1; g.beginPath(); g.moveTo(q[0] - nx * L, q[1] - ny * L); g.lineTo(q[0] + nx * L, q[1] + ny * L); g.stroke(); }
    // closest approach
    if (reveal) { g.strokeStyle = ink(.45); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(ex, ey); g.lineTo(caQ[0], caQ[1]); g.stroke(); g.setLineDash([]);
    g.strokeStyle = ink(.9); g.beginPath(); g.arc(caQ[0], caQ[1], 7, 0, 7); g.stroke(); K.boxes.push({ x: caQ[0] - 8, y: caQ[1] - 8, w: 16, h: 16 }); }
    // rock at the chosen time
    const nr = interp(p.rock, p.t0, G.st, T); let nq = null;
    if (nr) { nq = S(nr); g.fillStyle = ink(1); g.beginPath(); g.arc(nq[0], nq[1], 4, 0, 7); g.fill(); g.strokeStyle = ink(.9); g.beginPath(); g.arc(nq[0], nq[1], 10, 0, 7); g.stroke(); K.boxes.push({ x: nq[0] - 11, y: nq[1] - 11, w: 22, h: 22 }); }
    // labels in priority order
    label([['Earth', 1, sm ? 13 : 14, 500]], ex, ey, { gap: 14, order: ['sw', 'nw', 'se', 'ne'], force: true });
    const caT = new Date(G.tCA).toISOString().slice(0, 16).replace('T', ' ');
    if (reveal) label([['CLOSEST APPROACH', .85, sm ? 10 : 11], [caT + ' UTC', .6, 10], [nice(G.dCA) + ' km · ' + (G.dCA / LD).toFixed(2) + ' LD', .6, 10]], caQ[0], caQ[1], { gap: 12, lh: 13, order: ['ne', 'se', 'nw', 'sw'], force: true });
    if (nq) { const dh = (T - G.tCA) / 36e5, rng = Math.hypot(nr[0], nr[1], nr[2]);
      label([[it.name, 1, sm ? 13 : 14, 500], ['T' + (dh < 0 ? '−' : '+') + Math.floor(Math.abs(dh)) + ' H ' + String(Math.round(Math.abs(dh) % 1 * 60)).padStart(2, '0') + ' M · ' + (rng / LD).toFixed(2) + ' LD', .6, sm ? 10 : 11]], nq[0], nq[1], { gap: 14, lh: 16, order: ['se', 'ne', 'sw', 'nw'], force: true }); }
    else label([['T OUTSIDE ±3 DAY WINDOW', .5, 10]], caQ[0], caQ[1] + 40, { gap: 0, order: ['se', 'sw'] });
    label([['MOON’S ORBIT', .5, 10]], ex + Math.cos(-2.4) * LD * s, ey + Math.sin(-2.4) * LD * s, { gap: 6, order: ['nw', 'sw', 'ne'] });
    if (mq) label([['MOON', .45, 10]], mq[0], mq[1], { gap: 6 });
    if (GEO * s > 14) label([['GEO', .35, 9]], ex + GEO * s * .71, ey - GEO * s * .71, { gap: 3, order: ['ne', 'se'] });
    for (let h = -48; h <= 48; h += 24) { if (!h) continue; const r = interp(p.rock, p.t0, G.st, G.tCA + h * 36e5); if (!r) continue; const q = S(r); label([[(h > 0 ? '+' : '−') + Math.abs(h) + ' H', .4, 10]], q[0] + nx * 8, q[1] + ny * 8, { gap: 4, lh: 12, order: ['ne', 'se', 'nw', 'sw'] }); }
    if (!sm) for (let r = unit; r <= Math.max(ldR * 1.5, 1.5); r += unit) { if (Math.abs(r - 1) < 1e-6) continue; label([[r + ' LD', .25, 10]], ex + Math.cos(-.62) * r * LD * s, ey + Math.sin(-.62) * r * LD * s, { gap: 3, lh: 12, order: ['ne'] }); }
    if ((!sm || detail) && reveal) {
      const rows = [['V REL', G.vCA.toFixed(2) + ' km/s'], ['MISS', nice(G.dCA) + ' km'], ['', (G.dCA / LD).toFixed(2) + ' LD · ' + (G.dCA / 149597870.7).toFixed(5) + ' AU'], ['TIME', caT + ' UTC']];
      const y0 = H - barH() - 20 - rows.length * 14; rows.forEach(([k, v], n) => { text(k, 18, y0 + n * 14, .3, 10); text(v, 74, y0 + n * 14, .6, 10); });
      text('SRC JPL HORIZONS · GEOCENTRIC · VIEW IN FLYBY PLANE', 18, y0 + rows.length * 14 + 2, .2, 9);
    }
  }

  // ---------- cam 2: orbit, Sun-centred ----------
  function drawScene(buf, it, o) {
    const g = buf.g; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const pass = it ? getPass(it) : null, useMode = em() === 'pass' && !(pass && pass.none) ? 'pass' : 'orbit';
    if (useMode === 'pass') return drawPass(g, it, o, pass);
    const K = kit(g), { text, sm, boxes } = K; const label = quiet ? () => false : K.label;
    K.header(it, subLine(it, o), 'CAM 2 · ORBIT · ECLIPTIC J2000 · HEIGHT ×' + ZX);
    if (!it || !o || o === 'loading' || o.error) {
      text(o && o.error ? 'NO SIGNAL FROM JPL · ' + String(o.error).replace(/^JPL /i, '').toUpperCase() : 'ACQUIRING SIGNAL', W / 2, (H - barH()) / 2, .6, 12, 'center');
      return;
    }
    const P = projector(o), D = detail;
    // dust: the numbered asteroids, positioned for the chosen date
    if (dust) {
      if (dustT === null || Math.abs(dustT - T) > 864e5) { dustXYZ = dust.map(d => posAt(d, T)); dustT = T; }
      for (const p of dustXYZ) { const q = P(p); if (q[0] < 0 || q[1] < 0 || q[0] > W || q[1] > H) continue; g.fillStyle = q[2] > 1 ? (sm ? 'rgba(235,238,232,.32)' : 'rgba(235,238,232,.5)') : (sm ? 'rgba(235,238,232,.2)' : 'rgba(235,238,232,.3)'); g.fillRect(q[0], q[1], 1, 1); }
    }
    const ring = (r, col, dash) => { g.strokeStyle = col; g.setLineDash(dash || []); g.beginPath(); for (let k = 0; k <= 180; k++) { const a = k / 90 * Math.PI, q = P([r * Math.cos(a), r * Math.sin(a), 0]); k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); } g.stroke(); g.setLineDash([]); };
    g.lineWidth = 1; if (D) for (const r of [1, 2, 3]) ring(r, ink(.05), [2, 5]);
    const path = (b, flat, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (let k = 0; k <= 360; k++) { const p = pt(b, k / 180 * Math.PI); if (flat) p[2] = 0; const q = P(p); k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); } g.stroke(); };
    if (D) for (const p of PLANETS) if (p !== EARTH) path(p, false, ink(.12), 1);
    path(EARTH, false, ink(.5), 2.2);
    path(o, true, ink(.06), 1);
    if (D) for (let k = 0; k < 360; k += 30) { const p = pt(o, k / 180 * Math.PI), a = P(p), b = P([p[0], p[1], 0]); g.strokeStyle = ink(.2); g.lineWidth = 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.fillStyle = ink(.3); g.fillRect(b[0] - 1, b[1] - 1, 2, 2); }
    g.lineWidth = 1.6; for (let k = 0; k < 360; k++) { const p = pt(o, k / 180 * Math.PI), a = P(p), b = P(pt(o, (k + 1) / 180 * Math.PI)); g.strokeStyle = p[2] >= 0 ? ink(.9) : ink(.35); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    // bodies and the main labels, in priority order
    const Sp = P([0, 0, 0]); g.fillStyle = ink(1); g.beginPath(); g.arc(Sp[0], Sp[1], 4.5, 0, 7); g.fill();
    const E0 = posAt(EARTH, T), e = P(E0), A0 = posAt(o, T), a = P(A0), ab = P([A0[0], A0[1], 0]);
    g.strokeStyle = ink(.9); g.lineWidth = 1.2; g.beginPath(); g.ellipse(e[0], e[1], 13, 13 * Math.cos(TILT), 0, 0, 7); g.stroke();
    for (let k = 0; k < 4; k++) { const an = k * Math.PI / 2; g.beginPath(); g.moveTo(e[0] + Math.cos(an) * 17, e[1] + Math.sin(an) * 17 * Math.cos(TILT)); g.lineTo(e[0] + Math.cos(an) * 23, e[1] + Math.sin(an) * 23 * Math.cos(TILT)); g.stroke(); }
    g.fillStyle = ink(1); g.beginPath(); g.arc(e[0], e[1], 4.5, 0, 7); g.fill();
    g.strokeStyle = ink(.9); g.lineWidth = 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(ab[0], ab[1]); g.stroke(); g.beginPath(); g.ellipse(ab[0], ab[1], 5, 5 * Math.cos(TILT), 0, 0, 7); g.stroke();
    g.fillStyle = ink(1); g.beginPath(); g.arc(a[0], a[1], 4, 0, 7); g.fill();
    // range line
    const dist = Math.hypot(A0[0] - E0[0], A0[1] - E0[1], A0[2] - E0[2]), ang = Math.atan2(a[1] - e[1], a[0] - e[0]);
    g.strokeStyle = ink(.32); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(a[0], a[1]); g.stroke(); g.setLineDash([]);
    for (const q of [e, a]) { g.beginPath(); g.moveTo(q[0] - Math.sin(ang) * 5, q[1] + Math.cos(ang) * 5); g.lineTo(q[0] + Math.sin(ang) * 5, q[1] - Math.cos(ang) * 5); g.stroke(); }
    boxes.push({ x: e[0] - 24, y: e[1] - 14, w: 48, h: 28 }, { x: a[0] - 8, y: a[1] - 8, w: 16, h: 16 }, { x: Sp[0] - 6, y: Sp[1] - 6, w: 12, h: 12 });
    if (quiet && seq) {
      const b = 110 - 70 * (seq.k || 0), c = 14, x0 = e[0] - b, y0 = e[1] - b * .7, x1 = e[0] + b, y1 = e[1] + b * .7;
      g.strokeStyle = ink(.75); g.lineWidth = 1; g.beginPath();
      for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { g.moveTo(x, y + sy * c); g.lineTo(x, y); g.lineTo(x + sx * c, y); }
      g.stroke();
      text('CLOSE APPROACH · ' + new Date(seq.tCA).toISOString().slice(0, 10), x0, y1 + 16, .7, 10);
      text('CAM 1', x1, y0 - 7, .5, 10, 'right');
    }
    label([['Earth', 1, sm ? 13 : 14, 500], ['you are here', .55, sm ? 11 : 12]], e[0], e[1], { gap: 16, lh: 16, order: ['ne', 'nw', 'se', 'sw'], force: true, r0: 24 });
    const zkm = Math.abs(A0[2] * AU_KM / 1e6);
    label([[it.name, 1, sm ? 13 : 14, 500], [(A0[2] >= 0 ? 'above' : 'below') + ' Earth’s plane' + (sm ? '' : ' · ' + (A0[2] >= 0 ? '+' : '−') + zkm.toFixed(2) + 'M km'), .5, sm ? 10 : 11]], a[0], a[1], { gap: 11, lh: 16, force: true });
    const mx = (e[0] + a[0]) / 2, my = (e[1] + a[1]) / 2;
    if (Math.hypot(a[0] - e[0], a[1] - e[1]) > 60) label([['RANGE ' + dist.toFixed(3) + ' AU', .75, sm ? 10 : 11], [(dist * AU_KM / 1e6).toFixed(1) + 'M km', .45, 10]], mx, my, { gap: 8, lh: 13, order: mx < Sp[0] ? ['nw', 'sw', 'ne', 'se'] : ['ne', 'se', 'nw', 'sw'], lead: true });
    // closest approach marker for this week's objects
    if (it.approachEpoch) { const c = P(posAt(o, it.approachEpoch)); g.strokeStyle = ink(.7); g.beginPath(); g.arc(c[0], c[1], 7, 0, 7); g.stroke(); label([['CLOSEST · ' + fmtDate(it.approachEpoch).toUpperCase(), .6, 10]], c[0], c[1], { gap: 9, lh: 13, order: ['se', 'sw', 'ne', 'nw'], lead: true }); }
    text('SUN', Sp[0] + 9, Sp[1] - 8, .45, 10); boxes.push({ x: Sp[0] + 6, y: Sp[1] - 20, w: 28, h: 14 });
    // nodes, perihelion, aphelion
    let asc = null, dsc = null; for (let k = 0; k < 720; k++) { const z1 = pt(o, k / 360 * Math.PI)[2], z2 = pt(o, (k + 1) / 360 * Math.PI)[2]; if (z1 < 0 && z2 >= 0) asc = pt(o, k / 360 * Math.PI); if (z1 >= 0 && z2 < 0) dsc = pt(o, k / 360 * Math.PI); }
    if (D && asc && dsc) {
      const A1 = P(asc), D1 = P(dsc); g.strokeStyle = ink(.16); g.setLineDash([1, 4]); g.beginPath(); g.moveTo(A1[0], A1[1]); g.lineTo(D1[0], D1[1]); g.stroke(); g.setLineDash([]);
      for (const [q, l] of [[A1, 'ASC NODE'], [D1, 'DESC NODE']]) {
        g.strokeStyle = ink(.55); g.beginPath(); g.moveTo(q[0] - 4, q[1]); g.lineTo(q[0], q[1] - 4); g.lineTo(q[0] + 4, q[1]); g.lineTo(q[0], q[1] + 4); g.closePath(); g.stroke();
        if (!sm) label(l === 'ASC NODE' ? [[l, .4, 10], ['i ' + o.i.toFixed(2) + '°', .6, 10]] : [[l, .4, 10]], q[0], q[1], { gap: 8, lh: 13, order: q[0] < Sp[0] ? ['sw', 'nw', 'se', 'ne'] : ['se', 'ne', 'sw', 'nw'] });
      }
    }
    if (D) for (const [E, l] of [[0, 'q ' + (o.q ?? o.a * (1 - o.e)).toFixed(3) + ' AU · PERIHELION'], [Math.PI, 'Q ' + (o.ad ?? o.a * (1 + o.e)).toFixed(2) + ' AU · APHELION']]) {
      const q = P(pt(o, E)); g.strokeStyle = ink(.6); g.beginPath(); g.moveTo(q[0] - 5, q[1]); g.lineTo(q[0] + 5, q[1]); g.moveTo(q[0], q[1] - 5); g.lineTo(q[0], q[1] + 5); g.stroke();
      if (!sm) label([[l, .4, 10]], q[0], q[1], { gap: 8, lh: 13 });
    }
    for (const p of PLANETS) if (p !== EARTH) { const q = P(posAt(p, T)); if (q[0] < 0 || q[0] > W || q[1] < 0 || q[1] > H) continue; g.fillStyle = ink(D ? .5 : .35); g.beginPath(); g.arc(q[0], q[1], 2.3, 0, 7); g.fill(); label([[p.name.toUpperCase(), D ? .3 : .22, 10]], q[0], q[1], { gap: 6, lh: 12 }); }
    if (D && !sm) for (const r of [2, 3]) { const q = P([r * Math.cos(-.75), r * Math.sin(-.75), 0]); label([[r + ' AU', .25, 10]], q[0], q[1], { gap: 4, lh: 12, order: ['se', 'ne'] }); }
    // frame furniture on larger panes
    if (D && !sm) {
      g.strokeStyle = ink(.18); g.lineWidth = 1;
      for (let x = 60; x < W - 40; x += 20) { const L = x % 100 ? 4 : 9; g.beginPath(); g.moveTo(x, 64); g.lineTo(x, 64 + L); g.stroke(); }
      g.strokeStyle = ink(.45); for (const [x, y, sx, sy] of [[12, 62, 1, 1], [W - 12, 62, -1, 1]]) { g.beginPath(); g.moveTo(x, y + sy * 14); g.lineTo(x, y); g.lineTo(x + sx * 14, y); g.stroke(); }
      if (H > 520) {
        const rows = [['a', o.a.toFixed(3) + ' AU'], ['e', o.e.toFixed(3)], ['i', o.i.toFixed(2) + '°'], ['P', o.per ? Math.round(o.per) + ' d' : '—'], ['MOID', o.moid != null ? o.moid + ' AU' : '—'], ['EPOCH', 'JD ' + o.epoch]];
        const y0 = H - barH() - 18 - rows.length * 14;
        rows.forEach(([k, v], n) => { text(k, 18, y0 + n * 14, .3, 10); text(v, 66, y0 + n * 14, .6, 10); });
        text('SRC JPL SBDB · TWO-BODY', 18, y0 + rows.length * 14 + 2, .2, 9);
      }
    }
  }

  // ---------- compositing ----------
  function tint(buf, col) {
    if (buf.tints[col]) return buf.tints[col];
    const t = document.createElement('canvas'); t.width = buf.c.width; t.height = buf.c.height; const tc = t.getContext('2d');
    tc.drawImage(buf.c, 0, 0); tc.globalCompositeOperation = 'source-in'; tc.fillStyle = col; tc.fillRect(0, 0, t.width, t.height);
    return buf.tints[col] = t;
  }
  let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function composite(q = {}) {
    const Wd = W * dpr, Hd = H * dpr, f = q.flare || 0, sc = cur.c;
    M.setTransform(1, 0, 0, 1, 0, 0); M.globalCompositeOperation = 'source-over'; M.globalAlpha = 1; M.filter = 'none';
    const bg = M.createRadialGradient(Wd / 2, Hd * .45, 0, Wd / 2, Hd / 2, Math.max(Wd, Hd) * .62); bg.addColorStop(0, '#1a1c1a'); bg.addColorStop(.6, '#101210'); bg.addColorStop(1, '#060706');
    M.fillStyle = bg; M.fillRect(0, 0, Wd, Hd);
    smallG.clearRect(0, 0, small.width, small.height); smallG.filter = 'blur(2px)'; smallG.drawImage(sc, 0, 0, small.width, small.height); smallG.filter = 'none';
    midG.clearRect(0, 0, mid.width, mid.height); midG.filter = 'blur(1px)'; midG.drawImage(sc, 0, 0, mid.width, mid.height); midG.filter = 'none';
    M.globalCompositeOperation = 'lighter';
    M.globalAlpha = .3 + .45 * f; M.drawImage(small, 0, 0, Wd, Hd);
    M.globalAlpha = .28 + .3 * f; M.drawImage(mid, 0, 0, Wd, Hd);
    if (f > .02) { const o = (1 + 4 * f) * dpr / 2; M.globalAlpha = .3 * f; M.drawImage(tint(cur, '#ff5a3c'), o, 0); M.drawImage(tint(cur, '#3c8cff'), -o, 0); }
    M.globalAlpha = 1; M.drawImage(sc, 0, 0);
    if (q.ghost) { M.globalAlpha = q.ghost; M.drawImage(prev.c, (q.gdx || 0) * dpr, 0); }
    if (q.exp) { M.globalAlpha = q.exp; M.drawImage(small, 0, 0, Wd, Hd); M.drawImage(small, 0, 0, Wd, Hd); M.globalAlpha = q.exp * .6; M.drawImage(sc, 0, 0);
      M.globalCompositeOperation = 'screen'; M.globalAlpha = 1; M.fillStyle = `rgba(210,215,210,${(q.exp * .3).toFixed(3)})`; M.fillRect(0, 0, Wd, Hd); }
    M.globalCompositeOperation = 'source-over'; M.globalAlpha = 1;
    // horizontal tears during a flare
    if (f > .3) { seed = q.seed || 7; for (let k = 0; k < Math.round(2 + 5 * f); k++) { const y = rnd() * Hd, h = (4 + rnd() * 26) * dpr * f, dx = (rnd() - .5) * 50 * dpr * f; M.drawImage(canvas, 0, y, Wd, h, dx, y, Wd, h); } }
    // sync loss: shear and vertical stretch, drawn in thin strips
    if (q.shear || q.wob || (q.sy && q.sy !== 1)) {
      tmpG.setTransform(1, 0, 0, 1, 0, 0); tmpG.clearRect(0, 0, Wd, Hd); tmpG.drawImage(canvas, 0, 0);
      M.fillStyle = '#050605'; M.fillRect(0, 0, Wd, Hd); const sy = q.sy || 1, st = 3 * dpr;
      for (let y = 0; y < Hd; y += st) { const v = y / Hd, dx = ((q.shear || 0) * Math.pow(1 - v, 1.6) + (q.wob || 0) * Math.sin(v * 22 + (q.t || 0) * 60)) * dpr; M.drawImage(tmp, 0, y, Wd, st, dx, y * sy + (q.dy || 0) * dpr, Wd, st * sy + 1); }
    }
  }

  // ---------- loop ----------
  function tick(now) {
    raf = 0;
    const it = getItem(), o = it ? getOrbit(it) : null, ps = it ? getPass(it) : null;
    if (it && it.id !== lastItem) { lastItem = it.id; seq = null; seqFor = null; quiet = false; reveal = true; }
    const oR = o && o !== 'loading' && !o.error && o.a, pR = ps && ps !== 'loading' && !ps.error && !ps.none && ps.t;
    if (!seq && !reduce && it && seqFor !== it.id && oR && pR) {
      seqFor = it.id; view.z = 1; view.x = 0; view.y = 0;
      const P0 = projector(o), E = P0(posAt(EARTH, ps.t)), f0 = frameOf(o);
      seq = { t0: now, tCA: ps.t, mode: 'orbit', dx: E[0] - f0.cx, dy: E[1] - f0.cy, k: 0 };
    }
    if (seq) {
      const dt = (now - seq.t0) / 1000, P1 = 2.6, P2 = 1.6;
      if (dt < P1) {
        const k = dt / P1, e = 1 - Math.pow(1 - k, 3), c = ease((k - .2) / .8), z = 1 + 2.6 * c;
        seq.mode = 'orbit'; seq.k = k; quiet = true; reveal = true; T = seq.tCA - 40 * DAY * (1 - e);
        view.z = z; view.x = -seq.dx * z * c; view.y = -seq.dy * z * c;
      } else if (dt < P1 + P2) {
        const k = (dt - P1) / P2, e = 1 - Math.pow(1 - k, 2);
        if (seq.mode !== 'pass') { view.z = 1; view.x = 0; view.y = 0; }
        seq.mode = 'pass'; quiet = false; reveal = false; T = seq.tCA - 30 * 36e5 * (1 - e);
      } else {
        T = seq.tCA; seq = null; quiet = false; reveal = true; mode = 'pass';
        if (onTime) onTime(T);
        if (!fx) fx = { kind: 'flare', t0: now };
      }
      dirty = true;
    }
    const usePass = em() === 'pass' && !(ps && ps.none),
      ready = usePass ? ps && ps !== 'loading' && !ps.error : o && o !== 'loading' && !o.error, key = it ? it.id + '|' + (usePass ? 'pass' : 'orbit') + (ready ? '' : ':wait') : '';
    if (dirty) {
      // on navigation, hold the old picture briefly while the new orbit loads, so the cut goes straight from one to the other
      if (!ready && it && cur.id && !cur.id.endsWith(':wait') && cur.id.split('|')[0] !== it.id) {
        if (!waitSince) { waitSince = now; setTimeout(invalidate, 950); }
        if (now - waitSince < 900) { if (fx) raf = requestAnimationFrame(tick); return; }
      }
      waitSince = 0;
      if (key !== cur.id && cur.id != null && ready && !reduce && !fx) { [cur, prev] = [prev, cur]; fx = { kind: 'cut', t0: now }; }
      drawScene(cur, it, o); cur.id = key; cur.v++; cur.tints = {}; dirty = false;
    }
    if (fx) {
      const dt = (now - fx.t0) / 1000;
      if (fx.kind === 'cut') {
        if (dt > .6) { fx = null; composite(); }
        else {
          const fr = Math.round(dt * 25), ex = Math.exp(-dt / .09);
          composite({ seed: fr + 3, t: dt, exp: ex, flare: Math.min(1, ex * 1.2), ghost: fr <= 4 ? .42 * Math.exp(-dt / .07) : 0, gdx: fr * 6,
            shear: (fr === 0 ? 70 : fr === 1 ? -38 : fr === 2 ? 14 : 0) + 38 * Math.exp(-dt / .06) * Math.cos(dt * 55),
            sy: fr === 0 ? 1.09 : fr === 1 ? .965 : fr === 2 ? 1.02 : 1 + .01 * Math.exp(-dt / .1) * Math.sin(dt * 70),
            dy: fr === 0 ? -18 : fr === 1 ? 9 : fr === 2 ? -3 : 0, wob: 6 * Math.exp(-dt / .12) });
        }
      } else {
        const d = .45; if (dt > d) { fx = null; composite(); } else composite({ flare: Math.pow(Math.sin(Math.PI * dt / d), 1.5) * .85, seed: Math.round(dt * 25) + 11 });
      }
      if (fx) raf = requestAnimationFrame(tick);
    } else composite();
    if (seq && !raf) raf = requestAnimationFrame(tick);
  }
  const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  function skip() { if (!seq) return; T = seq.tCA; seq = null; quiet = false; reveal = true; mode = 'pass'; view.z = 1; view.x = 0; view.y = 0; if (onTime) onTime(T); invalidate(); }
  function invalidate() { dirty = true; if (!raf) raf = requestAnimationFrame(tick); }
  function flare() {
    if (!reduce && !fx && !document.hidden && W) { fx = { kind: 'flare', t0: performance.now() }; if (!raf) raf = requestAnimationFrame(tick); }
    setTimeout(flare, 20000 + Math.random() * 20000);
  }
  setTimeout(flare, 12000);

  // ---------- pan, zoom, pinch ----------
  function zoomAt(f, sx, sy) {
    const it = getItem(), o = it ? getOrbit(it) : null, { cx, cy } = frameOf(o && o.a ? o : null), nz = Math.min(40, Math.max(.3, view.z * f)), k = nz / view.z;
    view.x += (sx - cx) * (1 - k); view.y += (sy - cy) * (1 - k); view.z = nz; invalidate();
  }
  const ptrs = new Map(); let pinch = null;
  canvas.addEventListener('wheel', e => { e.preventDefault(); skip(); const r = canvas.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  canvas.addEventListener('pointerdown', e => { skip(); canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; } });
  canvas.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; const p0 = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2 && pinch) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = canvas.getBoundingClientRect(); zoomAt(d / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); pinch.d = d; return; }
    view.x += e.clientX - p0[0]; view.y += e.clientY - p0[1]; invalidate();
  });
  const endP = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
  canvas.addEventListener('pointerup', endP); canvas.addEventListener('pointercancel', endP);
  canvas.addEventListener('dblclick', () => { resetView(); invalidate(); });
  function resetView() { view.z = 1; view.x = 0; view.y = 0; }
  new ResizeObserver(() => { size(); invalidate(); }).observe(pane);
  size();

  return {
    invalidate, resetView, zoomAt,
    setMode(m) { skip(); mode = m; invalidate(); }, getMode: () => mode,
    replay() { seq = null; seqFor = null; quiet = false; reveal = true; invalidate(); },
    skip,
    setDetail(d) { detail = d; invalidate(); }, getDetail: () => detail,
    setTime(ms) { if (seq) { seq = null; quiet = false; reveal = true; mode = 'pass'; view.z = 1; view.x = 0; view.y = 0; } T = ms; invalidate(); }, getTime: () => T,
    center: () => [W / 2, (H - barH()) / 2],
    flareNow: () => { fx = { kind: 'flare', t0: performance.now() }; if (!raf) raf = requestAnimationFrame(tick); },
  };
}
