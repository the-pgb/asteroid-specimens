# Task 001: show when the data was fetched

## Why

Downlink is about live data. At the moment the page does not say how fresh it is. A small, calm timestamp makes it feel more like a real downlink and builds trust.

## What to do

Both `/api/today` and `/api/notable` already return a `fetched` field (an ISO timestamp). The page ignores it.

1. In `app.js`, when `load(tab)` gets a good response, also keep `j.fetched` for that tab (for example `state.fetched[tab]`).
2. In the info pane's `note` (the "Data: NASA NeoWs, JPL SBDB..." line at the bottom), add the time for the current tab at the start, in this form:

   `Fetched 4 Dec 2026, 10:42 UTC. Data: NASA NeoWs, ...`

3. Format with `en-GB`, 24-hour clock, UTC, and label it "UTC".
4. If `fetched` is missing, show nothing extra. Do not show a placeholder.

## Rules

- Only change `app.js`. No CSS changes should be needed; the note style already fits.
- Follow `AGENTS.md`, especially tone and the no em dash rule.
- Keep it to a few lines of code.

## Done when

- Switching between "This week" and "Notable" shows the right time for each.
- Nothing breaks when the data fails to load.
- Branch `grok/001-data-freshness` has one commit, and `tasks/001-report.md` exists.
