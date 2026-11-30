import { mapFeed, isoDate } from '../lib/map.js';

// Close approaches to Earth for today and the next 6 days, from NASA NeoWs.
// Set NASA_API_KEY in Vercel. DEMO_KEY works for a quick test but is heavily rate limited.
export default async function handler(req, res) {
  const key = process.env.NASA_API_KEY || 'DEMO_KEY';
  const start = new Date();
  const end = new Date(start.getTime() + 6 * 864e5);
  const url = `https://api.nasa.gov/neo/rest/v1/feed?start_date=${isoDate(start)}&end_date=${isoDate(end)}&api_key=${encodeURIComponent(key)}`;
  try {
    const r = await fetch(url);
    if (!r.ok) {
      res.status(502).json({ error: 'NASA NeoWs returned ' + r.status });
      return;
    }
    const items = mapFeed(await r.json());
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    res.status(200).json({ source: 'NASA NeoWs', range: [isoDate(start), isoDate(end)], fetched: new Date().toISOString(), items });
  } catch (e) {
    res.status(502).json({ error: 'Could not reach NASA NeoWs' });
  }
}
