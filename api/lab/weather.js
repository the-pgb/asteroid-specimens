import { num, getJson, send } from '../../lib/lab.js';
// Real-time solar wind from NOAA's Space Weather Prediction Center: the last 3 days of plasma and magnetic field.
const table = j => { if (!Array.isArray(j) || j.length < 2) return []; const h = j[0]; return j.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))); };
export default async function handler(req, res) {
  try {
    const [p, m] = await Promise.all([
      getJson('https://services.swpc.noaa.gov/products/solar-wind/plasma-3-day.json'),
      getJson('https://services.swpc.noaa.gov/products/solar-wind/mag-3-day.json'),
    ]);
    const plasma = table(p).map(r => [Date.parse(String(r.time_tag).replace(' ', 'T') + 'Z'), num(r.speed), num(r.density)]).filter(r => r[0]);
    const mag = table(m).map(r => [Date.parse(String(r.time_tag).replace(' ', 'T') + 'Z'), num(r.bz_gsm), num(r.bt)]).filter(r => r[0]);
    send(res, 200, { source: 'NOAA SWPC real-time solar wind', plasma, mag }, 600);
  } catch (e) { send(res, 502, { error: e.message }); }
}
