// A point the user chose, turned into a site the rest of the app treats like any other.
// It always says how much it knows about the terrain: nothing ("geometric") or a reduced model.
import type { SiteData } from '../engine/index';
import { formatCoordinate } from './format';
import { t } from './i18n';

export const CUSTOM_SITE_ID = 'custom';
/** The reduced terrain model covers the south polar cap down to this latitude. */
export const TERRAIN_CAP_LAT_DEG = -75;
export const TERRAIN_MODEL_LABEL = 'Reduced terrain model (240 m)';
export const GEOMETRIC_LABEL = 'Geometric only: terrain not considered';

export interface ComputedTerrain {
  elevDeg: number[];
  azStepDeg: number;
  elevationM: number;
}

export function hasTerrainCoverage(latDeg: number): boolean {
  return latDeg <= TERRAIN_CAP_LAT_DEG;
}

export function makeCustomSite(latDeg: number, lonDeg: number, terrain?: ComputedTerrain): SiteData {
  const lon = lonDeg >= 0 && lonDeg < 360 ? lonDeg : ((lonDeg % 360) + 360) % 360;
  return {
    id: CUSTOM_SITE_ID,
    kind: 'custom',
    name: t('Custom point {coordinates}', { coordinates: formatCoordinate(latDeg, lon) }),
    program: terrain
      ? 'Horizon computed in your browser from a reduced LOLA model; less exact than the listed sites.'
      : 'Sun and Earth positions are exact; the horizon is a flat level line.',
    latDeg,
    lonDeg: lon,
    elevationM: terrain ? terrain.elevationM : 0,
    horizon: terrain
      ? { source: 'reduced-terrain', approximate: true, azStepDeg: terrain.azStepDeg, elevDeg: terrain.elevDeg }
      : { source: 'geometric', approximate: true, azStepDeg: 90, elevDeg: [0, 0, 0, 0] },
  };
}
