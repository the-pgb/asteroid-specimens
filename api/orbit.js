import { mapOrbit } from '../lib/map.js';
import { jplFetch } from '../lib/jpl.js';

// Orbital elements for one object, by JPL SPK-ID, from the Small-Body Database.
export default async function handler(req, res) {
  const id = String(req.query?.id || '').replace(/[^0-9]/g, '').slice(0, 12);
  if (!id) { res.status(400).json({ error: 'Missing id' }); return; }
  try {
    let r = await jplFetch(`https://ssd-api.jpl.nasa.gov/sbdb.api?spk=${id}&full-prec=1`);
    if (!r.ok && r.status !== 404) r = await jplFetch(`https://ssd-api.jpl.nasa.gov/sbdb.api?spk=${id}`, 2);
    if (!r.ok) { res.setHeader('Cache-Control', 'no-store'); res.status(r.status === 404 ? 404 : 502).json({ error: 'JPL returned ' + r.status }); return; }
    const orbit = mapOrbit(await r.json());
    if (!orbit) { res.status(404).json({ error: 'No usable orbit for this object' }); return; }
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ source: 'JPL Small-Body Database', id, orbit });
  } catch {
    res.status(502).json({ error: 'Could not reach JPL' });
  }
}
