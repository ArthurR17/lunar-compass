// Builds the horizon profile of every curated site from LOLA elevation maps and writes
// public/data/sites.json (the single site file the app loads).
//
// Needs the raw LOLA files in data-raw/lola/ (not in git; see docs/SOURCES.md for the URLs).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { loadLolaGrid, horizonProfile, MOON_RADIUS_M } from './lib/horizon-math.mjs';

const OBSERVER_HEIGHT_M = 2;
const AZ_STEP_DEG = 0.5;
const MAX_DISTANCE_M = 450_000;

const catalog = JSON.parse(await readFile('data/sites.json', 'utf8'));
// Finest grid first: 80 m/px down to 80 S, then 120 m/px down to 75 S for the far field.
const grids = [await loadLolaGrid('data-raw/lola/ldem_80s_80m'), await loadLolaGrid('data-raw/lola/ldem_75s_120m')];

const sites = catalog.sites.map((site) => {
  const started = Date.now();
  const { siteRadiusM, elevDeg } = horizonProfile({
    latDeg: site.latDeg,
    lonDeg: site.lonDeg,
    observerHeightM: OBSERVER_HEIGHT_M,
    grids,
    azStepDeg: AZ_STEP_DEG,
    maxDistanceM: MAX_DISTANCE_M,
  });
  const min = Math.min(...elevDeg);
  const max = Math.max(...elevDeg);
  const mean = elevDeg.reduce((a, b) => a + b, 0) / elevDeg.length;
  console.log(
    `${site.id.padEnd(18)} height ${(siteRadiusM - MOON_RADIUS_M).toFixed(0).padStart(6)} m | horizon min ${min.toFixed(2)} mean ${mean.toFixed(2)} max ${max.toFixed(2)} deg | ${Date.now() - started} ms`,
  );
  return {
    ...site,
    elevationM: Math.round(siteRadiusM - MOON_RADIUS_M),
    horizon: {
      source: 'LOLA',
      approximate: false,
      azStepDeg: AZ_STEP_DEG,
      elevDeg: elevDeg.map((v) => Number(v.toFixed(3))),
    },
  };
});

const out = {
  frame: catalog.frame,
  note: catalog.note,
  horizonMethod: {
    description:
      'For each compass direction (every 0.5 deg) the terrain is followed outward up to 450 km and the highest elevation angle is kept. Moon curvature included, no atmosphere/refraction.',
    observerHeightM: OBSERVER_HEIGHT_M,
    maxDistanceKm: MAX_DISTANCE_M / 1000,
    terrain: ['LOLA LDEM_80S_80M (80 m/px, 80S-90S)', 'LOLA LDEM_75S_120M (120 m/px, 75S-90S, far field)'],
    limitations:
      'Terrain finer than 80 m is not resolved; terrain north of 75 S is not included; site coordinates are only as precise as their source (see coordMeaning).',
  },
  generatedAt: new Date().toISOString(),
  sites,
};

await mkdir('public/data', { recursive: true });
const json = JSON.stringify(out);
await writeFile('public/data/sites.json', json);
console.log(`sites.json: ${sites.length} sites, ${(json.length / 1024).toFixed(0)} KB`);
