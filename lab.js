// Lab: data graphics drawn from live NASA, JPL and NOAA feeds. Loaded only when the Lab is opened.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const D2R = Math.PI / 180, AU_LD = 389.17, JDnow = () => Date.now() / 864e5 + 2440587.5;
const FONT = '"IBM Plex Mono", ui-monospace, monospace';
const fmtInt = n => Math.round(n).toLocaleString('en-GB');
const fmtDay = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const jdToMs = jd => (jd - 2440587.5) * 864e5;
const getJSON = async url => { const r = await fetch(url); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Request failed'); return j; };

// Approximate planet elements (JPL "Approximate Positions of the Planets", Table 1).
const planet = (name, a, e, I, L, peri, node, Lrate) => ({ name, a, e, i: I, om: node, w: peri - node, ma: L - peri, epoch: 2451545, n: Lrate / 36525 });
const EARTH = planet('Earth', 1.00000261, .01671123, 0, 100.46457166, 102.93768193, 0, 35999.37244981);
const MARS = planet('Mars', 1.52371034, .0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 19140.30268499);
const JUP = planet('Jupiter', 5.202887, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, 3034.74612775);
function kepler(M, e) { let E = M; for (let k = 0; k < 12; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); return E; }
function flatPos(a, e, lp, M) { const E = kepler(M, e), x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E), c = Math.cos(lp), s = Math.sin(lp); return [x * c - y * s, x * s + y * c]; }
const planetNow = p => flatPos(p.a, p.e, (p.om + p.w) * D2R, ((p.ma + p.n * (JDnow() - p.epoch)) % 360) * D2R);

// ---------- canvas helpers ----------
function setup(cv) {
  const dpr = Math.min(devicePixelRatio || 1, 2), W = cv.clientWidth, H = cv.clientHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, W, H); return { g, W, H };
}
const text = (g, s, x, y, { size = 11, color = '#8b8b8b', align = 'left', weight = 400, base = 'alphabetic' } = {}) => {
  g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = base; g.fillText(s, x, y);
};
const ring = (g, x, y, r, color, lw = 1, dash) => { g.beginPath(); g.setLineDash(dash || []); g.strokeStyle = color; g.lineWidth = lw; g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); };
const dot = (g, x, y, r, color) => { g.beginPath(); g.fillStyle = color; g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
function youAreHere(g, x, y) { dot(g, x, y, 4, '#fff'); ring(g, x, y, 9, 'rgba(255,255,255,.8)'); }
function grainPass(g, W, H) {
  const n = Math.round(W * H / 18); g.fillStyle = 'rgba(255,255,255,.035)';
  for (let i = 0; i < n; i++) g.fillRect(Math.random() * W, Math.random() * H, 1, 1);
}

// ---------- 1. near-miss rings ----------
const rings = {
  id: 'rings', title: 'Near-miss rings', sub: 'Every close approach of the past year. Angle is the date, distance from Earth is the miss.',
  src: 'JPL close-approach data', load: () => getJSON('/api/lab/rings'),
  draw(cv, d) {
    const { g, W, H } = setup(cv), cx = W / 2, cy = H / 2 + 10, R = Math.min(W, H) * .43;
    const t1 = JDnow(), t0 = t1 - 365, lo = Math.log10(.1), hi = Math.log10(40);
    const rad = ld => R * Math.max(0, (Math.log10(Math.max(ld, .1)) - lo) / (hi - lo));
    const ang = jd => -Math.PI / 2 + (jd - t0) / 365 * Math.PI * 2;
    for (const [ld, lab] of [[1, 'Moon distance'], [10, '10 × Moon'], [39, '0.1 au']]) {
      ring(g, cx, cy, rad(ld), ld === 1 ? 'rgba(220,220,220,.7)' : '#262626', 1, ld === 1 ? [2, 4] : null);
      text(g, lab, cx + 6, cy - rad(ld) - 4, { size: 10, color: '#6f6f6f' });
    }
    for (let m = 0; m < 12; m++) { // month labels round the rim
      const ms = Date.UTC(new Date().getUTCFullYear() - 1, new Date().getUTCMonth() + 1 + m, 1), jd = ms / 864e5 + 2440587.5, a = ang(jd);
      g.strokeStyle = '#2a2a2a'; g.beginPath(); g.moveTo(cx + Math.cos(a) * R * .97, cy + Math.sin(a) * R * .97); g.lineTo(cx + Math.cos(a) * R * 1.02, cy + Math.sin(a) * R * 1.02); g.stroke();
      text(g, new Date(ms).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), cx + Math.cos(a) * R * 1.08, cy + Math.sin(a) * R * 1.08 + 4, { size: 10, align: 'center', color: '#6f6f6f' });
    }
    let best = null;
    for (const [jd, au, , h, name] of d.items) {
      const ld = au * AU_LD, r = rad(ld), a = ang(jd), dm = 1329e3 / Math.sqrt(.14) * Math.pow(10, -(h ?? 26) / 5), len = 3 + 16 * Math.min(1, Math.max(0, Math.log10(dm) / 3));
      g.strokeStyle = `rgba(255,255,255,${Math.max(.25, 1 - r / R * .75)})`; g.lineWidth = .8; g.beginPath();
      g.moveTo(cx + Math.cos(a) * (r - len / 2), cy + Math.sin(a) * (r - len / 2)); g.lineTo(cx + Math.cos(a) * (r + len / 2), cy + Math.sin(a) * (r + len / 2)); g.stroke();
      if (!best || au < best.au) best = { au, jd, name, r, a };
    }
    youAreHere(g, cx, cy); text(g, 'Earth', cx, cy + 22, { color: '#fff', align: 'center', size: 11 });
    const bx = cx + Math.cos(best.a) * best.r, by = cy + Math.sin(best.a) * best.r, lx = 16, ly = H - 44; ring(g, bx, by, 6, '#fff');
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = .8; g.beginPath(); g.moveTo(bx, by); g.lineTo(lx - 4, ly - 10); g.stroke();
    g.fillStyle = 'rgba(11,11,11,.85)'; g.fillRect(lx - 2, ly - 22, 230, 36);
    text(g, `Closest: ${best.name.replace(/[()]/g, '')}`, lx + 4, ly - 8, { color: '#fff' }); text(g, `${(best.au * AU_LD).toFixed(2)} × Moon distance · ${fmtDay(jdToMs(best.jd))}`, lx + 4, ly + 7, { size: 10 });
    text(g, 'Today', cx, cy - R * 1.08 - 14, { align: 'center', color: '#fff', size: 10 });
    text(g, `${fmtInt(d.items.length)} approaches within 0.1 au · tick length is estimated size`, 16, H - 14, { size: 10, color: '#6f6f6f' });
    grainPass(g, W, H);
  },
};

// ---------- 2. speed fan ----------
const fan = {
  id: 'fan', title: 'Speed fan', sub: 'This week’s passing asteroids fanned out from Earth. Length is speed, weight is size, brightness is closeness.',
  src: 'NASA NeoWs', load: () => getJSON('/api/today'),
  draw(cv, d) {
    const { g, W, H } = setup(cv), cx = W / 2, cy = H * .84, R = Math.min(W * .46, H * .74), items = [...d.items].sort((a, b) => a.approachEpoch - b.approachEpoch);
    for (const v of [10, 20, 30]) {
      g.beginPath(); g.setLineDash([2, 4]); g.strokeStyle = '#2c2c2c'; g.arc(cx, cy, R * v / 30, Math.PI, 2 * Math.PI); g.stroke(); g.setLineDash([]);
      text(g, `${v} km/s`, cx + R * v / 30 + 4, cy + 14, { size: 10, color: '#6f6f6f' });
    }
    const n = items.length, fastest = [...items].sort((a, b) => b.speedKms - a.speedKms).slice(0, 3).map(x => x.id);
    items.forEach((it, i) => {
      const a = Math.PI + (i + .5) / n * Math.PI, len = R * Math.min(it.speedKms, 30) / 30, size = it.diameterMaxM || 30;
      const close = Math.max(0, 1 - Math.log10(Math.max(it.missLd, 1)) / 2.4);
      g.strokeStyle = `rgba(255,255,255,${.25 + .75 * close})`; g.lineWidth = .6 + 3.4 * Math.min(1, Math.log10(size) / 3); g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14); g.lineTo(cx + Math.cos(a) * (14 + len), cy + Math.sin(a) * (14 + len)); g.stroke();
      if (fastest.includes(it.id)) { const x = cx + Math.cos(a) * (22 + len), y = cy + Math.sin(a) * (22 + len); text(g, `${it.name} · ${it.speedKms.toFixed(1)} km/s`, x, y, { size: 10, color: '#e6e6e6', align: Math.cos(a) < 0 ? 'right' : 'left' }); }
    });
    youAreHere(g, cx, cy); text(g, 'Earth', cx, cy + 26, { color: '#fff', align: 'center' });
    if (n) { text(g, fmtDay(items[0].approachEpoch), cx - R, cy + 32, { size: 10 }); text(g, fmtDay(items[n - 1].approachEpoch), cx + R, cy + 32, { size: 10, align: 'right' }); }
    text(g, `${n} asteroids, in date order from left to right`, 16, H - 14, { size: 10, color: '#6f6f6f' });
    grainPass(g, W, H);
  },
};

// ---------- 3. orbit fingerprints ----------
const prints = {
  id: 'prints', title: 'Orbit fingerprints', sub: 'This week’s visitors, each orbit seen from above with Earth’s faint behind. A specimen drawer.',
  src: 'NASA NeoWs + JPL SBDB',
  async load(onPart) {
    const wk = await getJSON('/api/today'), items = [...wk.items].sort((a, b) => a.missKm - b.missKm).slice(0, 24), orbits = new Map(); let i = 0;
    const worker = async () => { while (i < items.length) { const it = items[i++]; try { orbits.set(it.id, (await getJSON('/api/orbit?id=' + it.id)).orbit); } catch { orbits.set(it.id, null); } onPart && onPart({ items, orbits }); } };
    await Promise.all(Array.from({ length: 2 }, worker)); return { items, orbits };
  },
  draw(cv, d) {
    const { g, W, H } = setup(cv), cols = W > 520 ? 6 : 4, rowsN = Math.ceil(d.items.length / cols), cw = (W - 32) / cols, ch = Math.min(cw * 1.15, (H - 40) / rowsN);
    d.items.forEach((it, k) => {
      const c = k % cols, r = Math.floor(k / cols), x0 = 16 + c * cw + cw / 2, y0 = 16 + r * ch + ch * .44, o = d.orbits.get(it.id), s = cw * .4;
      if (!o) { text(g, d.orbits.has(it.id) ? '—' : '…', x0, y0, { align: 'center' }); }
      else {
        const lim = Math.max(o.ad || o.a * (1 + o.e), 1.15), k2 = s / lim, ci = Math.cos(o.i * D2R), O = o.om * D2R, w = o.w * D2R;
        ring(g, x0, y0, k2, '#2e2e2e', 1); g.beginPath(); g.strokeStyle = '#eaeaea'; g.lineWidth = .9;
        for (let j = 0; j <= 120; j++) {
          const E = j / 120 * Math.PI * 2, xp = o.a * (Math.cos(E) - o.e), yp = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
          const X = xp * (Math.cos(O) * Math.cos(w) - Math.sin(O) * Math.sin(w) * ci) - yp * (Math.cos(O) * Math.sin(w) + Math.sin(O) * Math.cos(w) * ci);
          const Y = xp * (Math.sin(O) * Math.cos(w) + Math.cos(O) * Math.sin(w) * ci) - yp * (Math.sin(O) * Math.sin(w) - Math.cos(O) * Math.cos(w) * ci);
          j ? g.lineTo(x0 + X * k2, y0 - Y * k2) : g.moveTo(x0 + X * k2, y0 - Y * k2);
        }
        g.stroke(); dot(g, x0, y0, 1.6, '#fff');
      }
      text(g, it.name, x0, y0 + s + 16, { size: 9, align: 'center', color: '#8b8b8b' });
    });
    grainPass(g, W, H);
  },
};

// ---------- 4. catalogue as dust ----------
const dust = {
  id: 'dust', title: 'The catalogue as dust', sub: '25,000 numbered asteroids, each one grain at today’s position. The main belt, its gaps and Jupiter’s companions.',
  src: 'JPL SBDB query', load: () => getJSON('/api/lab/dust'),
  draw(cv, d) {
    const { g, W, H } = setup(cv), dpr = cv.width / W, cx = W / 2, cy = H / 2, s = Math.min(W, H) * .46 / 5.6;
    const Wp = cv.width, Hp = cv.height, acc = new Float32Array(Wp * Hp), jd = JDnow();
    for (const [a, e, om, w, ma, ep] of d.items) {
      const n = .9856076686 / Math.pow(a, 1.5), [x, y] = flatPos(a, e, (om + w) * D2R, ((ma + n * (jd - ep)) % 360) * D2R);
      const px = Math.round((cx + x * s) * dpr), py = Math.round((cy - y * s) * dpr); if (px >= 0 && py >= 0 && px < Wp && py < Hp) acc[py * Wp + px] += 1;
    }
    const img = g.getImageData(0, 0, Wp, Hp);
    for (let i = 0; i < acc.length; i++) if (acc[i]) { const v = Math.min(255, 11 + 150 * (1 - Math.exp(-acc[i] * .9))); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; }
    g.putImageData(img, 0, 0);
    ring(g, cx, cy, MARS.a * s, '#2c2c2c'); ring(g, cx, cy, JUP.a * s, '#2c2c2c'); ring(g, cx, cy, EARTH.a * s, 'rgba(255,255,255,.75)', 1.6);
    dot(g, cx, cy, 4, '#fff'); text(g, 'Sun', cx + 8, cy - 6, { size: 10, color: '#6f6f6f' });
    const [ex, ey] = planetNow(EARTH), [jx, jy] = planetNow(JUP);
    youAreHere(g, cx + ex * s, cy - ey * s); text(g, 'Earth · you are here', cx + ex * s + 14, cy - ey * s + 4, { color: '#fff' });
    dot(g, cx + jx * s, cy - jy * s, 3, '#9a9a9a'); text(g, 'Jupiter', cx + jx * s + 8, cy - jy * s + 4, { size: 10 });
    text(g, `${fmtInt(d.items.length)} asteroids · positions for ${fmtDay(Date.now())} · seen from above`, 16, H - 14, { size: 10, color: '#6f6f6f' });
  },
};

// ---------- 5. fireballs ----------
const fire = {
  id: 'fire', title: 'Fireballs', sub: 'Small rocks that burned up in the atmosphere, as recorded by US government sensors. Each flash sized by its energy.',
  src: 'JPL fireball data', load: () => getJSON('/api/lab/fireballs'), animate: true,
  draw(cv, d, t = 0) {
    const { g, W, H } = setup(cv), cx = W / 2, cy = H / 2 + 6, R = Math.min(W, H) * .41, lon0 = (reduce ? 20 : 20 + t * 6) * D2R, lat0 = 20 * D2R;
    const P = (lon, lat) => { const cl = Math.cos(lat), x = cl * Math.sin(lon - lon0), y = Math.cos(lat0) * Math.sin(lat) - Math.sin(lat0) * cl * Math.cos(lon - lon0), v = Math.sin(lat0) * Math.sin(lat) + Math.cos(lat0) * cl * Math.cos(lon - lon0); return [cx + x * R, cy - y * R, v]; };
    const grd = g.createRadialGradient(cx - R * .3, cy - R * .3, R * .1, cx, cy, R); grd.addColorStop(0, '#1d1d1d'); grd.addColorStop(1, '#0f0f0f');
    g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill(); ring(g, cx, cy, R, '#7a7a7a');
    g.strokeStyle = '#262626'; g.lineWidth = .6;
    const line = pts => { g.beginPath(); let on = false; for (const [x, y, v] of pts) { if (v > 0) { on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; } else on = false; } g.stroke(); };
    for (let la = -60; la <= 60; la += 30) line(Array.from({ length: 121 }, (_, k) => P((k * 3 - 180) * D2R, la * D2R)));
    for (let lo = -180; lo < 180; lo += 30) line(Array.from({ length: 61 }, (_, k) => P(lo * D2R, (k * 3 - 90) * D2R)));
    let big = null;
    for (const f of d.items) {
      const [, lat, lon, kt] = f, [x, y, v] = P(lon * D2R, lat * D2R); if (v <= 0) continue; const e = Math.max(kt || .05, .05), r = 1.2 + 3.2 * Math.cbrt(e);
      g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.arc(x, y, Math.min(r * 4, 22), 0, Math.PI * 2); g.fill();
      dot(g, x, y, Math.min(r, 9), `rgba(255,255,255,${Math.min(1, .45 + e / 2)})`);
      if (!big || e > big.e) big = { e, x, y, f };
    }
    if (big) { ring(g, big.x, big.y, 12, '#fff'); text(g, `${big.f[0].slice(0, 10)} · ${big.f[3]} kt`, big.x + 16, big.y + 4, { color: '#fff' }); }
    text(g, `${fmtInt(d.items.length)} fireballs with a known location · biggest visible side labelled`, 16, H - 14, { size: 10, color: '#6f6f6f' });
  },
};

// ---------- 6. Earth from a million miles (image) ----------
const epic = {
  id: 'epic', title: 'Earth from a million miles', sub: 'The latest full-disc photo from NASA’s EPIC camera on the DSCOVR spacecraft, turned to grey.',
  src: 'NASA EPIC', load: () => getJSON('/api/lab/epic'), image: true,
};

// ---------- 7. impact-risk watch list ----------
const risk = {
  id: 'risk', title: 'Impact-risk watch list', sub: 'Every object JPL tracks with a non-zero chance of hitting Earth. Nearly all of them are tiny odds.',
  src: 'JPL Sentry', load: () => getJSON('/api/lab/sentry'),
  draw(cv, d) {
    const { g, W, H } = setup(cv), L = 64, R = W - 20, T = 40, B = H - 54, y0 = 2026, y1 = 2126;
    const X = yr => L + (Math.min(yr, y1) - y0) / (y1 - y0) * (R - L), Y = p => T + (-1 - Math.log10(Math.max(p, 1e-11))) / 10 * (B - T);
    const GRID = [[1e-2, '1 in 100'], [1e-4, '1 in 10,000'], [1e-6, '1 in a million'], [1e-8, '1 in 100 million'], [1e-10, '1 in 10 billion']];
    for (const [p] of GRID) { g.strokeStyle = '#222'; g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(R, Y(p)); g.stroke(); }
    for (let yr = 2030; yr <= 2120; yr += 30) text(g, String(yr), X(yr), B + 18, { size: 10, align: 'center', color: '#6f6f6f' });
    let top = null, later = 0;
    for (const [name, ip, dkm, ya] of d.items) {
      if (ya > y1) { later++; continue; }
      const r = 1.2 + 7 * Math.min(1, Math.max(0, Math.log10((dkm || .01) * 1000) / 3)); ring(g, X(ya), Y(ip), r, 'rgba(255,255,255,.7)', .8);
      if (!top || ip > top.ip) top = { name, ip, ya, x: X(ya), y: Y(ip) };
    }
    for (const [p, lab] of GRID) { g.font = `400 10px ${FONT}`; const w = g.measureText(lab).width; g.fillStyle = 'rgba(11,11,11,.85)'; g.fillRect(R - w - 6, Y(p) - 16, w + 6, 14); text(g, lab, R, Y(p) - 5, { size: 10, align: 'right', color: '#9a9a9a' }); }
    if (top) { ring(g, top.x, top.y, 12, '#fff'); const right = top.x > W * .6; text(g, `Highest odds: ${top.name.replace(/[()]/g, '')} · 1 in ${fmtInt(1 / top.ip)}`, right ? top.x - 16 : top.x + 16, top.y + 4, { color: '#fff', align: right ? 'right' : 'left' }); }
    text(g, `First possible year · circle size is estimated diameter · ${fmtInt(d.items.length)} objects${later ? `, ${later} beyond ${y1} not shown` : ''}`, 16, H - 14, { size: 10, color: '#6f6f6f' });
    grainPass(g, W, H);
  },
};

// ---------- 8. space weather tape ----------
const tape = {
  id: 'tape', title: 'Space weather tape', sub: 'The solar wind reaching Earth over the last day, as a paper trace.',
  src: 'NOAA Space Weather Prediction Center', load: () => getJSON('/api/lab/weather'),
  draw(cv, d) {
    const all = [...d.plasma, ...d.mag].map(r => r[0]), { g, W, H } = setup(cv), L = 16, R = W - 70, t1 = Math.max(...all), t0 = Math.min(...all), span = (t1 - t0) / 36e5;
    g.fillStyle = '#121212'; g.fillRect(L, 36, R - L, H - 90);
    for (let h = 0; h <= span; h += 1) { const x = L + h / span * (R - L); g.strokeStyle = h % 6 ? '#1b1b1b' : '#2c2c2c'; g.beginPath(); g.moveTo(x, 36); g.lineTo(x, H - 54); g.stroke(); }
    const lanes = [['Solar wind speed', 'km/s', d.plasma, 1], ['Density', 'p/cm³', d.plasma, 2], ['Magnetic field Bz', 'nT', d.mag, 1]];
    const laneH = (H - 90) / 3;
    lanes.forEach(([lab, unit, rows, k], i) => {
      const pts = rows.filter(r => r[k] != null && r[0] >= t0); if (!pts.length) return;
      const vals = pts.map(r => r[k]), lo = Math.min(...vals), hi = Math.max(...vals), top = 36 + i * laneH + 14, bot = 36 + (i + 1) * laneH - 8;
      g.strokeStyle = '#f0f0f0'; g.lineWidth = .9; g.beginPath();
      pts.forEach((r, j) => { const x = L + (r[0] - t0) / (t1 - t0) * (R - L), y = bot - (r[k] - lo) / ((hi - lo) || 1) * (bot - top); j ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
      text(g, lab, L + 8, top + 2, { size: 10, color: '#8b8b8b' });
      text(g, `${vals[vals.length - 1].toFixed(k === 2 ? 1 : 0)} ${unit}`, R + 8, bot - (vals[vals.length - 1] - lo) / ((hi - lo) || 1) * (bot - top) + 4, { size: 10, color: '#e6e6e6' });
    });
    for (let h = 0; h < span - 3; h += 6) text(g, `−${Math.round(span - h)}h`, L + h / span * (R - L), H - 36, { size: 10, align: 'center', color: '#6f6f6f' });
    text(g, 'latest', R, H - 36, { size: 10, align: 'center', color: '#e6e6e6' });
    text(g, 'Real-time readings from spacecraft upstream of Earth · each line scaled to its own range', 16, H - 14, { size: 10, color: '#6f6f6f' });
    grainPass(g, W, H);
  },
};

const PANELS = [rings, dust, fire, fan, risk, prints, tape, epic];

// ---------- view ----------
let built = false;
export function openLab(root) {
  root.hidden = false; document.body.classList.add('in-lab');
  if (built) { redrawAll(); return; }
  built = true;
  const grid = root.querySelector('.lab-grid');
  for (const p of PANELS) {
    const card = document.createElement('figure'); card.className = 'lab-card'; card.id = 'lab-' + p.id;
    const cap = document.createElement('figcaption');
    const h = document.createElement('h2'); h.textContent = p.title;
    const s = document.createElement('p'); s.textContent = p.sub;
    const meta = document.createElement('div'); meta.className = 'lab-meta'; meta.textContent = 'Loading · ' + p.src;
    cap.append(h, s, meta);
    const stage = document.createElement('div'); stage.className = 'lab-stage';
    if (p.image) { const img = document.createElement('img'); img.alt = 'Latest EPIC photo of Earth'; stage.append(img, Object.assign(document.createElement('div'), { className: 'lab-scan' })); }
    else stage.append(document.createElement('canvas'));
    card.append(stage, cap); grid.append(card);
    p.card = card; p.meta = meta;
    const done = data => { p.data = data; draw(p); };
    p.load(part => { p.data = part; draw(p); }).then(data => {
      done(data);
      if (p.image) { const img = stage.querySelector('img'); img.src = data.url; meta.textContent = `Live · ${p.src} · ${data.date} UTC`; }
      else meta.textContent = `Live · ${p.src}`;
      if (!p.image) addDownload(p);
    }).catch(e => { meta.textContent = `Could not load · ${e.message}`; });
  }
  new ResizeObserver(() => redrawAll()).observe(grid);
  let t0 = performance.now();
  const tick = () => { if (!root.hidden) for (const p of PANELS) if (p.animate && p.data) p.draw(p.card.querySelector('canvas'), p.data, (performance.now() - t0) / 1000); requestAnimationFrame(tick); };
  if (!reduce) requestAnimationFrame(tick);
}
function draw(p) { if (p.image || !p.data) return; const cv = p.card.querySelector('canvas'); if (cv.clientWidth) p.draw(cv, p.data, 0); }
function redrawAll() { for (const p of PANELS) draw(p); }
function addDownload(p) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'b lab-dl'; b.textContent = 'Save PNG';
  b.addEventListener('click', () => { const cv = p.card.querySelector('canvas'); cv.toBlob(bl => { const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = `${p.id}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }); });
  p.meta.after(b);
}
export function closeLab(root) { root.hidden = true; document.body.classList.remove('in-lab'); }
