import { mapSbdb } from '../lib/map.js';
import NOTABLE from '../lib/notable.js';

// Hand-picked shelf. Numbers come live from JPL's Small-Body Database, so nothing is typed in by hand.
export default async function handler(req, res) {
  const results = await Promise.all(NOTABLE.map(async t => {
    try {
      const r = await fetch(`https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=${encodeURIComponent(t.q)}&phys-par=1`);
      if (!r.ok) return null;
      const j = await r.json();
      if (!j.object) return null;
      return mapSbdb(j, t);
    } catch { return null; }
  }));
  const items = results.filter(Boolean);
  res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
  res.status(items.length ? 200 : 502).json({ source: 'JPL Small-Body Database', fetched: new Date().toISOString(), items });
}
