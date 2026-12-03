// Pure mapping functions, kept separate so they can be tested without network.

const num = v => (v === undefined || v === null || v === '' || isNaN(+v)) ? null : +v;

// NASA NeoWs feed -> compact list of this week's close approaches
export function mapFeed(feed) {
  const out = [];
  const days = feed?.near_earth_objects || {};
  for (const date of Object.keys(days)) {
    for (const o of days[date] || []) {
      const ca = (o.close_approach_data || []).find(c => c.orbiting_body === 'Earth') || (o.close_approach_data || [])[0] || {};
      const dm = o.estimated_diameter?.meters || {};
      out.push({
        id: String(o.id),
        name: String(o.name || '').trim().replace(/^\((.*)\)$/, '$1'),
        diameterMinM: num(dm.estimated_diameter_min),
        diameterMaxM: num(dm.estimated_diameter_max),
        hazardous: !!o.is_potentially_hazardous_asteroid,
        sentry: !!o.is_sentry_object,
        approach: ca.close_approach_date_full || ca.close_approach_date || date,
        approachEpoch: num(ca.epoch_date_close_approach),
        speedKms: num(ca.relative_velocity?.kilometers_per_second),
        missKm: num(ca.miss_distance?.kilometers),
        missLd: num(ca.miss_distance?.lunar),
        url: o.nasa_jpl_url || null,
      });
    }
  }
  return out.sort((a, b) => (a.approachEpoch ?? 0) - (b.approachEpoch ?? 0));
}

// JPL SBDB lookup -> compact record for the notable shelf
export function mapSbdb(json, tag) {
  const obj = json?.object || {};
  const phys = {};
  for (const p of json?.phys_par || []) phys[p.name] = { value: num(p.value), units: p.units || null };
  const el = {};
  for (const e of json?.orbit?.elements || []) el[e.name] = num(e.value);
  return {
    id: String(obj.spkid || obj.des || tag.q),
    name: obj.fullname ? String(obj.fullname).replace(/\s+/g, ' ').trim() : tag.q,
    tag: tag.tag,
    orbitClass: obj.orbit_class?.name || null,
    neo: !!obj.neo,
    pha: !!obj.pha,
    diameterKm: phys.diameter?.value ?? null,
    rotationH: phys.rot_per?.value ?? null,
    albedo: phys.albedo?.value ?? null,
    semiMajorAu: el.a ?? null,
    eccentricity: el.e ?? null,
    url: obj.spkid ? `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${obj.spkid}` : null,
  };
}

export function isoDate(d) { return d.toISOString().slice(0, 10); }

// JPL SBDB lookup -> orbital elements for the orbit view (two-body, ecliptic J2000)
export function mapOrbit(json) {
  const o = json?.orbit;
  if (!o) return null;
  const el = {};
  for (const e of o.elements || []) el[e.name] = num(e.value);
  const epoch = num(o.epoch);
  if ([el.a, el.e, el.i, el.om, el.w, el.ma, epoch].some(v => v == null) || el.e >= 1) return null;
  return {
    a: el.a, e: el.e, i: el.i, om: el.om, w: el.w, ma: el.ma, epoch,
    n: el.n ?? 0.9856076686 / Math.pow(el.a, 1.5),
    per: el.per ?? null, q: el.q ?? null, ad: el.ad ?? el.a * (1 + el.e),
    moid: num(o.moid),
    cls: json?.object?.orbit_class?.name ?? null,
  };
}
