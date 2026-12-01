import { rows, num, isoDate, getJson, send } from '../../lib/lab.js';
// Close approaches to Earth over the past 365 days within 0.1 au, from JPL's close-approach API.
export default async function handler(req, res) {
  const end = new Date(), start = new Date(end.getTime() - 365 * 864e5);
  try {
    const j = await getJson(`https://ssd-api.jpl.nasa.gov/cad.api?date-min=${isoDate(start)}&date-max=${isoDate(end)}&dist-max=0.1&fullname=true`);
    const items = rows(j).map(r => [num(r.jd), num(r.dist), num(r.v_rel), num(r.h), String(r.fullname || r.des || '').trim()]).filter(r => r[0] && r[1]);
    send(res, 200, { source: 'JPL SBDB Close-Approach Data API', range: [isoDate(start), isoDate(end)], fields: ['jd', 'dist_au', 'v_rel_kms', 'h', 'name'], items });
  } catch (e) { send(res, 502, { error: e.message }); }
}
