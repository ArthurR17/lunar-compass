export interface TerrainGrid {
  lines: number;
  samples: number;
  scaleM: number;
  lineOffset: number;
  sampleOffset: number;
  radiusAt(index: number): number;
}
export const MOON_RADIUS_M: number;
export function polarStereoPixel(latDeg: number, lonDeg: number, grid: Pick<TerrainGrid, 'scaleM' | 'lineOffset' | 'sampleOffset'>): { line: number; sample: number };
export function destination(latDeg: number, lonDeg: number, bearingDeg: number, angularDistRad: number): { latDeg: number; lonDeg: number };
export function elevationAngleDeg(observerRadiusM: number, terrainRadiusM: number, angularDistRad: number): number;
export function sampleRadius(grid: TerrainGrid, line: number, sample: number): number;
export function radiusFromGrids(grids: TerrainGrid[], latDeg: number, lonDeg: number): number;
export function horizonProfile(options: {
  latDeg: number;
  lonDeg: number;
  observerHeightM: number;
  grids: TerrainGrid[];
  azStepDeg: number;
  maxDistanceM: number;
  onProgress?: (fraction: number) => void;
}): { siteRadiusM: number; elevDeg: number[] };
