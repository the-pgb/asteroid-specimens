import { jplFetch } from '../lib/jpl.js';

// Earth-centred track of one close approach, from JPL Horizons (ecliptic J2000, km, TDB).
// With ?t=<ms> the window is centred on that time. Without it, JPL's close-approach data finds the next pass within 0.2 au.
const DAY = 864e5;
const fmt = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const cadDate = s => { const m = /^(\d{4})-(\w{3})-(\d{2}) (\d{2}):(\d{2})/.exec(s || ''); if (!m) return null; const mo = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[2]) / 3; return Date.UTC(+m[1], mo, +m[3], +m[4], +m[5]); };

async function vectors(command, t0, t1, step) {
  const q = new URLSearchParams({ format: 'json', COMMAND: `'${command}'`, EPHEM_TYPE: 'VECTORS', CENTER: "'500@399'", START_TIME: `'${fmt(t0)}'`, STOP_TIME: `'${fmt(t1)}'`, STEP_SIZE: `'${step}'`, VEC_TABLE: '2', REF_PLANE: 'ECLIPTIC', OUT_UNITS: 'KM-S', CSV_FORMAT: 'YES', OBJ_DATA: 'NO' });
  const r = await jplFetch('https://ssd.jpl.nasa.gov/api/horizons.api?' + q);
  if (!r.ok) throw new Error('Horizons returned ' + r.status);
  const j = await r.json(), txt = j.result || '';
  const a = txt.indexOf('$$SOE'), b = txt.indexOf('$$EOE');
  if (a < 0 || b < 0) throw new Error('Horizons: ' + (j.error || txt.split('\n').find(l => /error|no matches|cannot/i.test(l)) || 'no data').slice(0, 120));
  return txt.slice(a + 5, b).trim().split('\n').map(l => l.split(',').map(s => s.trim())).filter(c => c.length >= 8)
    .map(c => [+c[2], +c[3], +c[4], +c[5], +c[6], +c[7]].map(v => Math.round(v * 1000) / 1000));
}

export default async function handler(req, res) {
  const id = String(req.query?.id || '').replace(/[^0-9]/g, '').slice(0, 12);
  if (!id) { res.status(400).json({ error: 'Missing id' }); return; }
  try {
    let t = Number(req.query?.t) || null, dist = null, source = 'request';
    if (!t) {
      const now = new Date().toISOString().slice(0, 10);
      const r = await jplFetch(`https://ssd-api.jpl.nasa.gov/cad.api?spk=${id}&date-min=${now}&date-max=2100-01-01&dist-max=0.2&sort=date&limit=1`);
      if (!r.ok) throw new Error('JPL close-approach data returned ' + r.status);
      const j = await r.json(), f = j.fields || [], row = (j.data || [])[0];
      if (!row) { res.setHeader('Cache-Control', 's-maxage=86400'); res.status(200).json({ id, none: true, note: 'No approach within 0.2 au before 2100' }); return; }
      const o = Object.fromEntries(f.map((k, i) => [k, row[i]]));
      t = cadDate(o.cd); dist = +o.dist; source = 'JPL CAD';
      if (!t) throw new Error('Could not read close-approach date');
    }
    // one hour steps over six days, the Moon every three hours
    const t0 = t - 3 * DAY, t1 = t + 3 * DAY;
    const rock = await vectors(`DES=${id};`, t0, t1, '1 h');
    const moon = await vectors('301', t0, t1, '3 h');
    if (rock.length < 10) throw new Error('Horizons returned too few points');
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ source: 'JPL Horizons', id, t, t0, stepH: 1, moonStepH: 3, distAu: dist, tSource: source, rock, moon });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: e.message || 'Could not reach JPL' });
  }
}
