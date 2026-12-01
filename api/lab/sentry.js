import { num, getJson, send } from '../../lib/lab.js';
// JPL Sentry impact-risk list, summary mode.
export default async function handler(req, res) {
  try {
    const j = await getJson('https://ssd-api.jpl.nasa.gov/sentry.api');
    const d = Array.isArray(j.data) ? j.data : [];
    const items = d.map(o => {
      const yr = String(o.range || '').split('-').map(Number);
      return [String(o.fullname || o.des || '').trim(), num(o.ip), num(o.diameter), yr[0] || null, yr[1] || yr[0] || null, num(o.ps_cum), num(o.n_imp)];
    }).filter(r => r[1] != null && r[3] != null);
    send(res, 200, { source: 'JPL Sentry', fields: ['name', 'ip', 'diameter_km', 'year_from', 'year_to', 'ps_cum', 'n_imp'], items });
  } catch (e) { send(res, 502, { error: e.message }); }
}
