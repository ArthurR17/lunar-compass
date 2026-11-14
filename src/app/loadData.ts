// Loads the two pre-computed data files and builds the engine, keeping the raw ephemeris at hand
// (the globe needs the sub-solar point to shade the sunlit side).
import { createEngine, interpolateEphemeris, type Engine, type Ephemeris, type SiteData, type SubPoint } from '../engine/index';

export interface AppData {
  engine: Engine;
  /** Point on the Moon directly under the Sun at a given instant (inside the data period). */
  subSolarPoint(tMs: number): SubPoint;
}

export async function loadAppData(baseUrl = `${import.meta.env.BASE_URL}data/`): Promise<AppData> {
  const [ephemeris, catalog] = await Promise.all([
    fetch(`${baseUrl}ephemeris.json`).then((r) => r.json() as Promise<Ephemeris>),
    fetch(`${baseUrl}sites.json`).then((r) => r.json() as Promise<{ sites: SiteData[] }>),
  ]);
  return {
    engine: createEngine({ ephemeris, sites: catalog.sites }),
    subSolarPoint: (tMs) => interpolateEphemeris(ephemeris, tMs).sun,
  };
}
