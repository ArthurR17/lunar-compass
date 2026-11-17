# Lunar Compass

See where the Sun and the Earth sit above the real terrain at lunar south pole landing sites, how long until sunset and Earthset, how two sites or two dates compare, and what changes if the mission slips.

NASA Space Apps Challenge 2026, challenge "Lunar Landing Site Navigator". Created by the Azimoon team (Arthur Santos and Cauê Waitman). See [sources and credits](docs/SOURCES.md) for the scientific data and [the chronological interface report](docs/Relatorio-cronologico-Lunar-Compass-v2.pdf) for the design history through Interface_v2.

## What the app does
- **Sky window.** The app opens at the first landing site and shows the terrain, Sun and Earth at the current time, updating at real-time speed. Change the time or speed to explore another moment. Drag to look around, use the wheel or the field-of-view editor to zoom, and focus on the Sun, the Earth or both.
- **Workspace.** Panels (Sites, Time, Sky view, Readings, Mission, About the data) can be opened, docked, resized and moved. The browser saves panel positions, sizes, visibility and reading preferences across reloads and tabs on the same site.
- **Two countdowns.** Time until sunset and until Earthset (or until they rise again).
- **Timeline.** When the Sun is up and when the Earth is in view, from 1 day to the whole 13 months of data. Drag it to move through time.
- **Site picker.** A globe of the Moon that turns to the south pole, with a pin for each of the 8 sites, next to a plain list.
- **Custom point.** Click the globe or type a latitude and longitude to see any point of the Moon. The point starts with a flat geometric horizon. Within 15 degrees of the south pole, the app can download a reduced 240 m terrain model (29 MB) and compute the horizon in a background worker. That model is less precise than the ones for the listed sites, especially on peaks and ridges. The last custom coordinates stay available in Sites across reloads.
- **Compare sites.** Two skies (stacked or side by side), with a table of hours of sunlight, hours of Earth in view, hours of both, and the longest darkness over a mission of 7 days, 14 days or one lunar cycle.
- **Delay mission.** One click compares the same site one day, one week or one lunar cycle later.
- **Fixed landing.** Opening a comparison fixes the landing time and preserves the current playback state. The table depends on the landing, mission length and delay. While playing, both skies advance by the same time since landing (T+). "Land at the time shown" moves the landing.
- **Explorer mode.** The **Why?** button shows three short notes for the public (why the Sun is so low, why nights are so long, why small changes matter). Every number in them comes from the engine and is checked by a test. Off (Planner mode) by default; the choice is remembered.
- **Export report.** HTML (printable to PDF), CSV or JSON can include readings, upcoming events, mission totals, visibility windows, camera settings and sources. With a comparison open, the report distinguishes observation time from the fixed landing time for each included scenario. Custom points identify whether they use a geometric horizon or the reduced terrain model.
- **Settings.** Brazilian Portuguese on the first visit when the browser lists `pt-BR`, English otherwise. A saved language choice takes priority. Settings also include the reference time zone (UTC by default, any IANA zone), dark or light theme, four text sizes, accent color and optional technical sky overlays. A short guided tour is offered on the first visit.

Disc sizes and terrain heights are drawn larger than life by default (3×, or 2× while comparing) and the screen says so; "Show true scale" switches to 1×. When the Sun or Earth climbs high (away from the poles) the heights are reduced toward true scale so it stays in view, and the scale label says so. Directions and rise and set times are always exact.

**Not modeled:** eclipses (of the Sun by the Earth), power output and radio-link budgets. Visibility is geometric: the center of the disc above the terrain.

## Status
Feature complete for the NASA Space Apps Challenge 2026. To publish the static site, run `npm run build` and serve `dist/`, or use the included GitHub Pages workflow (`.github/workflows/pages.yml`).

## 30-second demo
Time → **Featured moment**, **Pause**, **Next sunrise** (IM-2 target, sunrise of 15 Nov 2026 at 11:15 UTC) → Mission → **Compare sites** (336 h versus 116 h of sunlight in 14 days, 25 km apart) → **+1 week** (336 h → 198 h).

## Run
Requires Node 20 or newer.

```bash
npm install
npm test        # engine, agreement with JPL Horizons, scenarios, terrain, report, time zones and workspace
npm run dev     # http://localhost:5173
npm run report  # year-long numbers per site + accuracy against JPL Horizons
npm run build   # static site in dist/
```

## Data
The browser loads two files at start (0.55 MB in total), and a third only on demand:
- `public/data/ephemeris.json` — hourly sub-solar and sub-Earth points on the Moon from NASA/JPL Horizons, 2026-11-14 to 2027-12-15.
- `public/data/sites.json` — 8 sites with sourced coordinates and a horizon profile computed from LRO LOLA terrain.
- `public/terrain/south-240m.bin` (29 MB) — reduced LOLA terrain, 75 S to the pole, downloaded only for a custom point inside the polar cap.

To regenerate (optional):
```bash
npm run data:ephemeris    # JPL Horizons API
npm run data:validation   # independent check set from JPL Horizons
npm run data:horizon      # needs data-raw/lola/ldem_80s_80m.{img,lbl} and ldem_75s_120m.{img,lbl} (232 MB, see docs/SOURCES.md)
node scripts/build-reduced-terrain.mjs          # rebuilds public/terrain/south-240m.bin
npx vite-node scripts/eval-reduced-terrain.ts   # accuracy of reduced terrain against the 8 sites
```

## How it is built
- `src/engine` — the calculation engine. One rule decides rise and set everywhere: a body is visible when the center of its disc is above the terrain in its direction, for an observer 2 m above the ground, with no atmosphere (`src/engine/criteria.ts`). Checked against JPL Horizons to better than 0.01 degrees.
- `src/app` — interface logic with tests: cached visibility windows, scenarios (comparison with a fixed landing, delay), custom points, sky projection and framing, globe projection, formatting, time zones, translations, report, workspace layout.
- `src/terrain` — reduced terrain model, horizon computed in a Web Worker with the same geometry as the data scripts (`scripts/lib/horizon-core.mjs`).
- `src/ui` — canvas drawing (sky, compass, timeline, globe) and the workspace, settings, tour and report dialogs.
- `src/main.ts`, `index.html`, `src/styles.css` — the screen.

## Sources and credits
- Sun and Earth positions: NASA/JPL Horizons (DE441), https://ssd.jpl.nasa.gov/horizons/
- Terrain: LRO LOLA gridded elevation (NASA/GSFC/MIT) via the PDS Geosciences Node.
- Site coordinates: LROC (NASA/GSFC/Arizona State University).
- Official tools recommended by the challenge for inspecting a site in detail: LROC Quickmap, https://quickmap.lroc.asu.edu/ and NASA Moon Trek, https://trek.nasa.gov/moon/
- Typeface: Sora (SIL Open Font License).

Full list with links, and what each coordinate stands for, in `docs/SOURCES.md`.
