# Downlink: notes for coding agents

Read this before you change anything. It applies to every agent working in this repo (Grok Build, Claude, Cursor, Copilot).

## What Downlink is

A small site showing asteroids passing Earth this week, plus a shelf of notable asteroids. Each one is shown as a lit "specimen" rock, with its track past Earth and its orbit round the Sun. A Lab view (`/#lab`) has live data graphics from NASA, JPL and NOAA.

The owner is a product designer. Design quality and tone matter as much as working code.

## Stack

- No framework, no build step, no bundler. Plain ES modules loaded by `index.html`.
- three.js comes from jsDelivr through the import map in `index.html`.
- `api/` holds Vercel serverless functions (Node 18+). `lib/` holds shared helpers.
- Deployed on Vercel from the `main` branch of `the-pgb/asteroid-specimens`.

## Files

- `index.html`: page shell and all CSS.
- `app.js`: state, info pane, specimen pane, wiring.
- `rock.js`: generates rock shapes from each asteroid's ID. Shapes are not real models, and the page says so.
- `orbit.js`: the pass and orbit views, drawn like a phosphor tube monitor.
- `lab.js`: the eight Lab graphics.
- `api/today.js`, `api/notable.js`, `api/orbit.js`, `api/pass.js`, `api/lab/*`: data endpoints.
- `lib/map.js`, `lib/jpl.js`, `lib/notable.js`, `lib/lab.js`: data shaping.

## Look and feel

- Black and white only. Use the CSS variables in `index.html` (`--ink`, `--dim`, `--faint`, `--line`). No new colours.
- One typeface: IBM Plex Mono. Base size 13px. Small text 11 to 12px.
- The feel is an early live TV transmission: scan lines, grain, vignette, short "live cut" glitches on navigation. Keep effects subtle and brief. Respect `prefers-reduced-motion`.
- Buttons use the existing `.b` style, at least 36px tall. Keep `:focus-visible` outlines.
- Layout: three panes on desktop (specimen, info, orbit as hero). Stacked on screens under 900px. Check both.

## Tone of copy

- Technical and calm, like a mission log. Passes are not dramatic. No "whoa", no countdowns, no hype.
- British English. Numbers formatted with `en-GB`. Dates like "4 Dec 2026". Times in UTC, labelled.
- Short plain sentences. Never use em dashes.
- Be honest about data: name the source, say when something is generated or simplified.

## Code rules

- Match the existing style: compact, small helper functions, no classes unless needed.
- No new dependencies and no build tooling.
- Keep changes small and focused on the task. Do not refactor unrelated code.
- Never invent data. If a value is missing, leave it out rather than guessing.
- Handle network errors gracefully, as the existing loaders do.
- Do not touch `.vercel/`, `.env*` or any keys.
- Never look for or read credentials: no keychain queries, tokens, SSH keys or saved passwords. If a step seems to need them, stop and say so in your report. Pushing is done after review, not by you.

## How to work on a task

1. Tasks live in `tasks/`, one file each, numbered. Read the whole task file first.
2. Create a branch named after the task, for example `grok/001-data-freshness`.
3. Make the change. Commit with a clear message. Do not push and do not merge. The owner and Claude review first.
4. Write a short report next to the task: `tasks/<number>-report.md`. Say what you changed, which files, how you checked it, and anything you were unsure about.

## Checking your work

- If the Vercel CLI is installed, `vercel dev` runs the site with the API locally. The NASA endpoints need `NASA_API_KEY`; `DEMO_KEY` works but is rate limited.
- Without it, at least check the browser console for errors and read your diff carefully.
