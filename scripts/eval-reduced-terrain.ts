// How much accuracy is lost when the horizon is computed from a reduced terrain model
// (the kind a browser can download) instead of the full LOLA maps?
// Compares, for the 8 catalog sites, the horizon and what the user would see.
// Run with: npx vite-node scripts/eval-reduced-terrain.ts
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JS module shared with the data scripts
import { loadLolaGrid, horizonProfile } from './lib/horizon-math.mjs';
// @ts-expect-error plain JS module shared with the data scripts
import { downsampleGrid } from './lib/reduced-terrain.mjs';
import { createEngine } from '../src/engine/engine';
import type { Ephemeris, SiteData, TimeWindow } from '../src/engine/types';

const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
const sites: SiteData[] = JSON.parse(readFileSync('public/data/sites.json', 'utf8')).sites;
const full = await loadLolaGrid('data-raw/lola/ldem_75s_120m');
const DAY = 86_400_000;

const reference = createEngine({ ephemeris, sites });
const { startMs, endMs } = reference.coverage;
const share = (ws: TimeWindow[]) => (ws.reduce((a, w) => a + w.endMs - w.startMs, 0) / (endMs - startMs)) * 100;
const hours = (ws: TimeWindow[]) => ws.reduce((a, w) => a + w.endMs - w.startMs, 0) / 3_600_000;
const landing = Date.UTC(2026, 10, 15, 11, 15);

for (const factor of [8, 4, 2]) {
  const started = Date.now();
  const grid = downsampleGrid(full, factor);
  const bytes = grid.lines * grid.samples * 2;
  let sumAbs = 0;
  let worst = 0;
  let n = 0;
  const reduced: SiteData[] = sites.map((site) => {
    const { siteRadiusM, elevDeg } = horizonProfile({ latDeg: site.latDeg, lonDeg: site.lonDeg, observerHeightM: 2, grids: [grid], azStepDeg: 0.5, maxDistanceM: 450_000 });
    elevDeg.forEach((v: number, i: number) => {
      const d = Math.abs(v - site.horizon.elevDeg[i]);
      sumAbs += d;
      worst = Math.max(worst, d);
      n++;
    });
    return { ...site, elevationM: Math.round(siteRadiusM - 1_737_400), horizon: { ...site.horizon, elevDeg } };
  });
  const engine = createEngine({ ephemeris, sites: reduced });
  console.log(`\n=== ${grid.scaleM} m per pixel | ${grid.samples} x ${grid.lines} | ${(bytes / 1e6).toFixed(1)} MB raw | horizon: mean |diff| ${(sumAbs / n).toFixed(2)} deg, worst ${worst.toFixed(1)} deg | ${Date.now() - started} ms for 8 sites`);
  console.log('site               | Sun % of year (ref -> reduced) | Earth % (ref -> reduced) | 14-day Sun h (ref -> reduced) | 14-day Earth h');
  let sunErr = 0;
  let earthErr = 0;
  let missionErr = 0;
  for (const site of sites) {
    const a = share(reference.windows(site.id, 'sun', startMs, endMs));
    const b = share(engine.windows(site.id, 'sun', startMs, endMs));
    const c = share(reference.windows(site.id, 'earth', startMs, endMs));
    const d = share(engine.windows(site.id, 'earth', startMs, endMs));
    const m1 = hours(reference.windows(site.id, 'sun', landing, landing + 14 * DAY));
    const m2 = hours(engine.windows(site.id, 'sun', landing, landing + 14 * DAY));
    const e1 = hours(reference.windows(site.id, 'earth', landing, landing + 14 * DAY));
    const e2 = hours(engine.windows(site.id, 'earth', landing, landing + 14 * DAY));
    sunErr += Math.abs(a - b);
    earthErr += Math.abs(c - d);
    missionErr += Math.abs(m1 - m2);
    console.log(`${site.id.padEnd(18)} | ${a.toFixed(1).padStart(5)} -> ${b.toFixed(1).padStart(5)} | ${c.toFixed(1).padStart(5)} -> ${d.toFixed(1).padStart(5)} | ${m1.toFixed(0).padStart(4)} -> ${m2.toFixed(0).padStart(4)} | ${e1.toFixed(0).padStart(4)} -> ${e2.toFixed(0).padStart(4)}`);
  }
  console.log(`mean error: Sun ${(sunErr / 8).toFixed(1)} points of the year, Earth ${(earthErr / 8).toFixed(1)} points, 14-day sunlight ${(missionErr / 8).toFixed(0)} h`);
}
