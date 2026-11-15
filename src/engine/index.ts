// Public entry point of the Lunar Compass calculation engine.
// The interface (stage 3 onward) should import only from here.
export * from './types';
export { createEngine, compareScenarios, delayScenario, LUNAR_CYCLE_MS } from './engine';
export type { Engine } from './engine';
export { angularRadiusDeg, horizonAt, visibleFraction, DEFAULT_OBSERVER_HEIGHT_M } from './criteria';
export { topocentric, interpolateEphemeris, ephemerisEndMs, MOON_RADIUS_KM } from './geometry';

import { createEngine, type Engine } from './engine';
import type { Ephemeris, SiteData } from './types';

/** Load the two pre-computed data files (about 0.55 MB in total) and build the engine. */
export async function loadEngine(baseUrl = `${import.meta.env.BASE_URL}data/`): Promise<Engine> {
  const [ephemeris, catalog] = await Promise.all([
    fetch(`${baseUrl}ephemeris.json`).then((r) => r.json() as Promise<Ephemeris>),
    fetch(`${baseUrl}sites.json`).then((r) => r.json() as Promise<{ sites: SiteData[] }>),
  ]);
  return createEngine({ ephemeris, sites: catalog.sites });
}
