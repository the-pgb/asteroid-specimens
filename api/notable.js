import { mapSbdb } from '../lib/map.js';
import NOTABLE from '../lib/notable.js';
import { jplFetch, pool } from '../lib/jpl.js';

// Hand-picked shelf. Numbers come live from JPL's Small-Body Database, so nothing is typed in by hand.
export default async function handler(req, res) {
  const results = await pool(NOTABLE, 2, async t => {
    try {
      const r = await jplFetch(`https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=${encodeURIComponent(t.q)}&phys-par=1`);
      if (!r.ok) return null;
      const j = await r.json();
      if (!j.object) return null;
      return mapSbdb(j, t);
    } catch { return null; }
  });
  const items = results.filter(Boolean);
  // only cache a full shelf; a partial or failed one should be retried soon
  res.setHeader('Cache-Control', items.length === NOTABLE.length ? 's-maxage=86400, stale-while-revalidate=604800' : 'no-store');
  res.status(items.length ? 200 : 502).json({ source: 'JPL Small-Body Database', fetched: new Date().toISOString(), items });
}
