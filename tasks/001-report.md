# Task 001 report

## What changed

The info note now starts with the time that list was fetched, when the API sends one.

`Fetched 4 Dec 2026, 10:42 UTC. Data: NASA NeoWs, ...`

This week and Notable each keep their own time. Switching tabs shows the time for the tab on screen. If `fetched` is missing or cannot be parsed, the note stays as it was.

## Files

- `app.js`

## How I checked

I served the site locally and opened it in headless Chrome (159). `/api/today` and `/api/notable` returned fixed timestamps and one asteroid each. Orbit, pass, and Lab endpoints returned errors. The page already handles those.

- This week showed `Fetched 4 Dec 2026, 10:42 UTC.` with the asteroid name.
- Notable showed `Fetched 2 Nov 2026, 18:05 UTC.`
- Switching back to This week showed the first time again.
- Opening Lab and returning to Live left the week time in place.
- At 390px wide the note wrapped inside the pane.
- A failed This week load showed "Could not load the data." and Try again, with no fetch time. Try again then showed the time.
- A good response with no `fetched` field left the note starting at "Data:".
- No uncaught script errors.

## Unsure

I did not run `vercel dev` against NASA, so I have not seen a live NeoWs timestamp. Both endpoints already return `fetched` as an ISO string, and the page formats that string.

I checked the wording in Chrome. I did not open Safari.
