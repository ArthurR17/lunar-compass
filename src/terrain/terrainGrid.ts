// The reduced terrain model in memory, and the horizon computed from it.
// Uses exactly the same geometry as the data scripts (scripts/lib/horizon-core.mjs).
import { horizonProfile, MOON_RADIUS_M, type TerrainGrid } from '../../scripts/lib/horizon-core.mjs';
import type { ComputedTerrain } from '../app/customSite';

export interface TerrainMeta {
  lines: number;
  samples: number;
  scaleM: number;
  lineOffset: number;
  sampleOffset: number;
  /** Stored integers times this give meters above the reference radius. */
  heightUnitM: number;
  referenceRadiusM: number;
  bytes: number;
}

/** Same settings as the horizons of the catalog sites (scripts/build-horizon.mjs). */
export const HORIZON_SETTINGS = { observerHeightM: 2, azStepDeg: 0.5, maxDistanceM: 450_000 };

export function gridFromHeights(meta: TerrainMeta, heights: Int16Array): TerrainGrid {
  if (heights.length !== meta.lines * meta.samples) {
    throw new Error(`Terrain data has the wrong size: ${heights.length} values for a ${meta.samples} x ${meta.lines} grid`);
  }
  return {
    lines: meta.lines,
    samples: meta.samples,
    scaleM: meta.scaleM,
    lineOffset: meta.lineOffset,
    sampleOffset: meta.sampleOffset,
    radiusAt: (i) => heights[i] * meta.heightUnitM + meta.referenceRadiusM,
  };
}

/** Horizon of a point inside the model. Throws when the point is outside it. */
export function computeTerrainHorizon(
  grid: TerrainGrid,
  latDeg: number,
  lonDeg: number,
  onProgress?: (fraction: number) => void,
): ComputedTerrain {
  const { siteRadiusM, elevDeg } = horizonProfile({ latDeg, lonDeg, grids: [grid], onProgress, ...HORIZON_SETTINGS });
  return {
    elevDeg: elevDeg.map((v) => Number(v.toFixed(3))),
    azStepDeg: HORIZON_SETTINGS.azStepDeg,
    elevationM: Math.round(siteRadiusM - MOON_RADIUS_M),
  };
}
