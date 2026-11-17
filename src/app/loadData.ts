// Loads the two pre-computed data files and builds the engine, keeping the raw ephemeris at hand
// (the globe needs the sub-solar point to shade the sunlit side).
import { createEngine, interpolateEphemeris, type Engine, type Ephemeris, type SiteData, type SubPoint } from '../engine/index';

const DATA_BASE = `${import.meta.env.BASE_URL}data/`;
const EPHEMERIS = 'ephemeris.json';
const SITES = 'sites.json';

export interface AppData {
  engine: Engine;
  /** Point on the Moon directly under the Sun at a given instant (inside the data period). */
  subSolarPoint(tMs: number): SubPoint;
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status})`);
  return response.json() as Promise<T>;
}

export function downloadedAppData(): boolean {
  return [EPHEMERIS, SITES].every((file) => {
    const url = new URL(DATA_BASE + file, document.baseURI).href;
    const timing = performance.getEntriesByName(url, 'resource').at(-1) as PerformanceResourceTiming | undefined;
    // Revalidated responses transfer only headers, while a fresh download includes the body.
    return !!timing && timing.encodedBodySize > 0 && timing.transferSize > timing.encodedBodySize;
  });
}

export async function loadAppData(baseUrl = DATA_BASE): Promise<AppData> {
  const [ephemeris, catalog] = await Promise.all([
    readJson<Ephemeris>(baseUrl + EPHEMERIS),
    readJson<{ sites: SiteData[] }>(baseUrl + SITES),
  ]);
  return {
    engine: createEngine({ ephemeris, sites: catalog.sites }),
    subSolarPoint: (tMs) => interpolateEphemeris(ephemeris, tMs).sun,
  };
}
