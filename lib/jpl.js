// JPL's SSD APIs turn away bursts of requests from one address. Retry with a short backoff on rate limits and server errors.
const wait = ms => new Promise(r => setTimeout(r, ms));
export async function jplFetch(url, tries = 4) {
  let r;
  for (let k = 0; k < tries; k++) {
    r = await fetch(url);
    if (r.ok || (r.status < 500 && r.status !== 429)) return r;
    await wait(400 * 2 ** k + Math.random() * 300);
  }
  return r;
}
// Run tasks a few at a time, in order.
export async function pool(list, n, fn) {
  const out = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } }));
  return out;
}
