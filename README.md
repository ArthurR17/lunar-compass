# Lunar Compass

See where the Sun and the Earth sit above the real terrain at lunar south pole landing sites, how long until sunset and Earthset, how two sites or two dates compare, and what changes if the mission slips.

NASA Space Apps Challenge 2026, challenge "Lunar Landing Site Navigator". Planning documents (in Portuguese) are in `docs/`.

## What the app does
- **Sky window.** The view from the landing site: the real terrain outline, the Sun and the Earth where they actually are, moving on their own at one day per second. Terrain hides them when it really does.
- **Two countdowns.** Time until sunset and until Earthset (or until they rise again).
- **Timeline.** When the Sun is up and when the Earth is in view, for 30 days, 90 days or the whole 13 months of data. Drag it to move through time.
- **Site picker.** A globe of the Moon that turns to the south pole, with a pin for each of the 8 sites, next to a plain list.
- **Compare sites.** Two skies stacked, with a table of hours of sunlight, hours of Earth in view, hours of both, and the longest darkness over a mission of 7 days, 14 days or one lunar cycle.
- **Delay mission.** One click compares the same site one day, one week or one lunar cycle later.
- **Shareable link.** The address keeps the site, the time and the comparison, for example `?site=haworth&t=2027-03-01T12:00&vs=nobile-rim-1&dt=0&days=14` (times in UTC).

Disc sizes and terrain heights are drawn larger than life by default (3×, or 2× while comparing) and the screen says so; "Show true scale" switches to 1×. Directions and rise and set times are always exact.

## Status
Stage 4 of 6 done: data, calculation engine, main screen, comparison, delay and site picker. Next: custom points, then the explanatory mode and delivery.

## Run
Requires Node 20 or newer.

```bash
npm install
npm test        # 195+ tests: engine, agreement with JPL Horizons, cache, scenarios, globe
npm run dev     # http://localhost:5173
npm run report  # year-long numbers per site + accuracy against JPL Horizons
npm run build   # static site in dist/
```

## Data
The browser loads two files (0.55 MB in total):
- `public/data/ephemeris.json` — hourly sub-solar and sub-Earth points on the Moon from NASA/JPL Horizons, 2026-11-14 to 2027-12-15.
- `public/data/sites.json` — 8 sites with sourced coordinates and a horizon profile computed from LRO LOLA terrain.

To regenerate (optional):
```bash
npm run data:ephemeris    # JPL Horizons API
npm run data:validation   # independent check set from JPL Horizons
npm run data:horizon      # needs data-raw/lola/ldem_80s_80m.{img,lbl} and ldem_75s_120m.{img,lbl} (232 MB, see docs/FONTES.md)
```

## How it is built
- `src/engine` — the calculation engine. One rule decides rise and set everywhere: a body is visible when the center of its disc is above the terrain in its direction, for an observer 2 m above the ground, with no atmosphere (`src/engine/criteria.ts`). Checked against JPL Horizons to better than 0.01 degrees.
- `src/app` — interface logic with tests: cached visibility windows, scenarios (comparison, delay, links), sky projection, globe projection, formatting.
- `src/ui` — canvas drawing: sky, compass, timeline, globe.
- `src/main.ts`, `index.html`, `src/styles.css` — the screen.

## Sources and credits
- Sun and Earth positions: NASA/JPL Horizons (DE441), https://ssd.jpl.nasa.gov/horizons/
- Terrain: LRO LOLA gridded elevation (NASA/GSFC/MIT) via the PDS Geosciences Node.
- Site coordinates: LROC (NASA/GSFC/Arizona State University).
- Official tools recommended by the challenge for inspecting a site in detail: LROC Quickmap, https://quickmap.lroc.asu.edu/ and NASA Moon Trek, https://trek.nasa.gov/moon/
- Typeface: Sora (SIL Open Font License).

Full list with links, and what each coordinate stands for, in `docs/FONTES.md`.
