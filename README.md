# Asteroid specimens

This week's asteroid close approaches, plus a shelf of notable asteroids, each shown as a lit specimen.

- `index.html` is the page shell and styles; `app.js` runs it; `rock.js` generates the rocks (three.js from jsDelivr, no build step).
- `api/orbit.js` returns one object's orbital elements from JPL, for the orbit view.
- `api/today.js` fetches today plus 6 days from NASA NeoWs. It is cached for 1 hour at the edge.
- `api/notable.js` looks up each name in `lib/notable.js` in JPL's Small-Body Database. It is cached for 24 hours.
- `lib/map.js` turns both responses into small records for the page.

Shapes are generated from each asteroid's ID. They are not real shape models, and the page says so.

## Deploy

1. Get a free key at https://api.nasa.gov (DEMO_KEY works but is heavily rate limited).
2. `npm i -g vercel`, then run `vercel` in this folder and accept the defaults. No framework, no build command.
3. `vercel env add NASA_API_KEY` and paste the key for Production and Preview.
4. `vercel --prod`.

## Check after deploy

- `/api/today` returns `items` with names, miss distances and speeds.
- `/api/notable` returns 10 items. If any are missing, JPL didn't match that name: edit `q` in `lib/notable.js`.
- Open the page on a phone and swipe through both tabs.

## Credits

Data: NASA NeoWs (api.nasa.gov) and the JPL Small-Body Database (ssd.jpl.nasa.gov).

## Lab

`lab.js` draws eight data graphics, loaded only when you open the Lab (`/#lab`). Data comes from small endpoints in `api/lab/`:

- `rings`: JPL close approaches within 0.1 au over the past year
- `dust`: orbits of the first 25,000 numbered asteroids (JPL SBDB query)
- `fireballs`: JPL fireball records with a location
- `sentry`: JPL Sentry impact-risk list
- `epic`: latest NASA EPIC full-disc Earth photo
- `weather`: NOAA SWPC real-time solar wind (last 3 days)

The speed fan and orbit fingerprints reuse `/api/today` and `/api/orbit`.
