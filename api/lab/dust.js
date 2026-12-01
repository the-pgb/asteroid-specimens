import { rows, num, getJson, send } from '../../lib/lab.js';
// Orbital elements for the first N numbered asteroids in JPL's database, for the "catalogue as dust" view.
export default async function handler(req, res) {
  const limit = 25000;
  try {
    const j = await getJson(`https://ssd-api.jpl.nasa.gov/sbdb_query.api?fields=a,e,om,w,ma,epoch&sb-kind=a&sb-ns=n&limit=${limit}`);
    const r = rows(j);
    const round = (v, d) => v == null ? null : Math.round(v * 10 ** d) / 10 ** d;
    const items = r.map(o => [round(num(o.a), 4), round(num(o.e), 4), round(num(o.om), 2), round(num(o.w), 2), round(num(o.ma), 2), num(o.epoch)])
      .filter(x => x.every(v => v != null) && x[1] < 1);
    send(res, 200, { source: 'JPL SBDB Query API', note: `First ${limit} numbered asteroids`, fields: ['a', 'e', 'om', 'w', 'ma', 'epoch'], items });
  } catch (e) { send(res, 502, { error: e.message }); }
}
