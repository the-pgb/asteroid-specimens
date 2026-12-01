import { getJson, send } from '../../lib/lab.js';
// Latest full-disc Earth image from NASA's EPIC camera on DSCOVR.
export default async function handler(req, res) {
  const key = process.env.NASA_API_KEY || 'DEMO_KEY';
  try {
    const list = await getJson(`https://api.nasa.gov/EPIC/api/natural?api_key=${encodeURIComponent(key)}`);
    const last = Array.isArray(list) && list.length ? list[list.length - 1] : null;
    if (!last || !last.image || !last.date) { send(res, 502, { error: 'No EPIC image available' }); return; }
    const [y, m, d] = String(last.date).slice(0, 10).split('-');
    const url = `https://epic.gsfc.nasa.gov/archive/natural/${y}/${m}/${d}/png/${last.image}.png`;
    send(res, 200, { source: 'NASA EPIC (DSCOVR)', date: last.date, caption: last.caption || null, url }, 3600);
  } catch (e) { send(res, 502, { error: e.message }); }
}
