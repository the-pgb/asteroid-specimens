// Helpers for the Lab endpoints: small, defensive mappers. Each returns compact arrays to keep responses light.
export const num = v => (v === undefined || v === null || v === '' || isNaN(+v)) ? null : +v;
export const isoDate = d => d.toISOString().slice(0, 10);

// JPL APIs return { fields: [...], data: [[...], ...] }. Turn rows into objects keyed by field name.
export function rows(json) {
  const f = json?.fields || [];
  const d = Array.isArray(json?.data) ? json.data : [];
  return d.map(r => Array.isArray(r) ? Object.fromEntries(f.map((k, i) => [k, r[i]])) : r);
}

import { jplFetch } from './jpl.js';
export async function getJson(url, init) {
  const r = init ? await fetch(url, init) : await jplFetch(url, 3);
  if (!r.ok) throw new Error(`${new URL(url).host} returned ${r.status}`);
  return r.json();
}

export function send(res, status, body, maxAge = 86400) {
  res.setHeader('Cache-Control', status === 200 ? `s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 7}` : 'no-store');
  res.status(status).json(body);
}
