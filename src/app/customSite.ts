// A point the user chose, turned into a site the rest of the app treats like any other.
// It always says how much it knows about the terrain: nothing ("geometric") or a reduced model.
import type { SiteData } from '../engine/index';
import { formatCoordinate } from './format';
import { t } from './i18n';

export const CUSTOM_SITE_ID = 'custom';
export const CUSTOM_POINT_STORAGE_KEY = 'lunar-compass.custom-point';
/** The reduced terrain model covers the south polar cap down to this latitude. */
export const TERRAIN_CAP_LAT_DEG = -75;
export const TERRAIN_MODEL_LABEL = 'Reduced terrain model (240 m)';
export const GEOMETRIC_LABEL = 'Geometric only: terrain not considered';

export interface ComputedTerrain {
  elevDeg: number[];
  azStepDeg: number;
  elevationM: number;
}

export interface SavedCustomPoint {
  latDeg: number;
  lonDeg: number;
  selected: boolean;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

function normalizeLonDeg(lonDeg: number): number {
  return lonDeg >= 0 && lonDeg < 360 ? lonDeg : ((lonDeg % 360) + 360) % 360;
}

export function hasTerrainCoverage(latDeg: number): boolean {
  return latDeg <= TERRAIN_CAP_LAT_DEG;
}

export function makeCustomSite(latDeg: number, lonDeg: number, terrain?: ComputedTerrain): SiteData {
  const lon = normalizeLonDeg(lonDeg);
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

/** Restore the last custom point from browser storage, if valid. */
export function readCustomPoint(storage: Store): SavedCustomPoint | null {
  try {
    const raw = storage?.getItem(CUSTOM_POINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { latDeg, lonDeg, selected } = parsed as Record<string, unknown>;
    if (typeof latDeg !== 'number' || !Number.isFinite(latDeg) || latDeg < -90 || latDeg > 90) return null;
    if (typeof lonDeg !== 'number' || !Number.isFinite(lonDeg)) return null;
    return { latDeg, lonDeg: normalizeLonDeg(lonDeg), selected: selected !== false };
  } catch {
    return null;
  }
}

/** Save the custom point coordinates and whether it is currently selected. */
export function writeCustomPoint(storage: Store, point: SavedCustomPoint): void {
  try {
    storage?.setItem(
      CUSTOM_POINT_STORAGE_KEY,
      JSON.stringify({ latDeg: point.latDeg, lonDeg: normalizeLonDeg(point.lonDeg), selected: Boolean(point.selected) }),
    );
  } catch {
    // Storage may be disabled or full; keep working in memory for this visit.
  }
}

/** Remove any saved custom point from browser storage. */
export function clearCustomPoint(storage: Store): void {
  try {
    storage?.removeItem(CUSTOM_POINT_STORAGE_KEY);
  } catch {
    // Storage may be disabled; ignore.
  }
}
