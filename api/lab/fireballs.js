import { rows, num, getJson, send } from '../../lib/lab.js';
// Fireballs with a known location, from JPL's fireball API (energy in kilotons).
export default async function handler(req, res) {
  try {
    const j = await getJson('https://ssd-api.jpl.nasa.gov/fireball.api?req-loc=true');
    const items = rows(j).map(r => {
      const lat = num(r.lat), lon = num(r.lon);
      return [String(r.date || ''), lat == null ? null : lat * (r['lat-dir'] === 'S' ? -1 : 1), lon == null ? null : lon * (r['lon-dir'] === 'W' ? -1 : 1), num(r['impact-e']), num(r.energy), num(r.alt)];
    }).filter(r => r[1] != null && r[2] != null);
    send(res, 200, { source: 'JPL Fireball Data API', fields: ['date', 'lat', 'lon', 'impact_kt', 'radiated_1e10J', 'alt_km'], items });
  } catch (e) { send(res, 502, { error: e.message }); }
}
