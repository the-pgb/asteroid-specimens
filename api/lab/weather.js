import { num, getJson, send } from '../../lib/lab.js';
// Real-time solar wind from NOAA's Space Weather Prediction Center (RTSW 1-minute feeds, roughly the last day).
// The older products/solar-wind/*.json files were retired in 2026; these are their replacements.
const t = s => Date.parse(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z'));
const list = j => Array.isArray(j) ? (Array.isArray(j[0]) ? j.slice(1).map(r => Object.fromEntries(j[0].map((k, i) => [k, r[i]]))) : j) : [];
const activeOnly = rows => { const a = rows.filter(r => r.active === true); return a.length ? a : rows; };
export default async function handler(req, res) {
  try {
    const [w, m] = await Promise.all([
      getJson('https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json'),
      getJson('https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json'),
    ]);
    const plasma = activeOnly(list(w)).map(r => [t(r.time_tag), num(r.proton_speed), num(r.proton_density)]).filter(r => r[0]).sort((a, b) => a[0] - b[0]);
    const mag = activeOnly(list(m)).map(r => [t(r.time_tag), num(r.bz_gsm), num(r.bt)]).filter(r => r[0]).sort((a, b) => a[0] - b[0]);
    if (!plasma.length && !mag.length) { send(res, 502, { error: 'NOAA returned no readings' }); return; }
    send(res, 200, { source: 'NOAA SWPC real-time solar wind', plasma, mag }, 600);
  } catch (e) { send(res, 502, { error: e.message }); }
}
