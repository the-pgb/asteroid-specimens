import { num, getJson, send } from '../../lib/lab.js';
// Real-time solar wind from NOAA's Space Weather Prediction Center. Tries the 3-day product, then 7-day, then 1-day.
const table = j => { if (!Array.isArray(j) || j.length < 2) return []; const h = j[0]; return j.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))); };
const t = s => Date.parse(String(s).replace(' ', 'T') + 'Z');
async function first(kind) {
  for (const span of ['3-day', '7-day', '1-day']) {
    try { return { span, rows: table(await getJson(`https://services.swpc.noaa.gov/products/solar-wind/${kind}-${span}.json`)) }; } catch { /* try next */ }
  }
  throw new Error(`NOAA ${kind} feed unavailable`);
}
export default async function handler(req, res) {
  try {
    const [p, m] = await Promise.all([first('plasma'), first('mag')]);
    const cut = Date.now() - 3 * 864e5;
    const plasma = p.rows.map(r => [t(r.time_tag), num(r.speed), num(r.density)]).filter(r => r[0] >= cut);
    const mag = m.rows.map(r => [t(r.time_tag), num(r.bz_gsm), num(r.bt)]).filter(r => r[0] >= cut);
    send(res, 200, { source: 'NOAA SWPC real-time solar wind', spans: [p.span, m.span], plasma, mag }, 600);
  } catch (e) { send(res, 502, { error: e.message }); }
}
