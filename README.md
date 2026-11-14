# Lunar Compass

Compare lunar south pole landing sites and dates: where the Sun and the Earth sit above the real terrain horizon, how long until sunset and Earthset, and what changes if the mission slips.

NASA Space Apps Challenge 2026 — "Lunar Landing Site Navigator". Planning documents (in Portuguese) are in `docs/`.

## Status
Stage 2 of 5: data and calculation engine are done; the product interface comes next. The page served today is a plain engine check table.

## Run
Requires Node 20+.

```bash
npm install
npm test        # 93 tests: geometry, horizon, engine, agreement with JPL Horizons
npm run dev     # engine check page at http://localhost:5173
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

## Engine
Import from `src/engine`. One rule decides rise and set everywhere: a body is visible when the center of its disc is above the terrain in its direction, for an observer 2 m above the ground, with no atmosphere (`src/engine/criteria.ts`).

```ts
const engine = await loadEngine();
engine.skyAt('haworth', t);                 // Sun and Earth: azimuth, elevation, terrain, visible?
engine.countdown('haworth', 'sun', t);      // time until sunset (or sunrise)
engine.windows('haworth', 'earth', t0, t1); // Earth visibility intervals
engine.timeline('haworth', t0, t1, step);   // samples for the timeline strips
engine.summarize('haworth', t, 14);         // hours of light / Earth / both, longest darkness
compareScenarios(engine, a, b, 14);         // B minus A
delayScenario(a, 'week');                   // 'day' | 'week' | 'lunarCycle'
```

## Credits
Ephemerides: NASA/JPL Horizons (DE441). Terrain: LRO LOLA (NASA/GSFC/MIT) via PDS Geosciences Node. Site coordinates: LROC (NASA/GSFC/Arizona State University). Full list in `docs/FONTES.md`.
