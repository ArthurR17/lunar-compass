// Geometry used to turn LOLA elevation maps into a "horizon profile": for each compass
// direction around a site, how many degrees above (or below) horizontal the terrain reaches.
// No atmosphere on the Moon, so the horizon is simply terrain + curvature of the Moon.
import { readFile } from 'node:fs/promises';

export const MOON_RADIUS_M = 1_737_400;
const RAD = Math.PI / 180;

/**
 * Pixel position of a lat/lon in a LOLA south-polar stereographic grid
 * (longitude 0 points up, 90 E points right, pole at the projection offsets). 0-based, pixel centers at integers.
 */
export function polarStereoPixel(latDeg, lonDeg, grid) {
  const r = 2 * MOON_RADIUS_M * Math.tan(((90 + latDeg) / 2) * RAD);
  const x = r * Math.sin(lonDeg * RAD);
  const y = r * Math.cos(lonDeg * RAD);
  return { line: grid.lineOffset - y / grid.scaleM, sample: grid.sampleOffset + x / grid.scaleM };
}

/** Point reached by leaving (lat, lon) on a given compass bearing and travelling a given angle over the sphere. */
export function destination(latDeg, lonDeg, bearingDeg, angularDistRad) {
  const lat1 = latDeg * RAD;
  const bearing = bearingDeg * RAD;
  const sinLat2 = Math.sin(lat1) * Math.cos(angularDistRad) + Math.cos(lat1) * Math.sin(angularDistRad) * Math.cos(bearing);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
  const dLon = Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistRad) * Math.cos(lat1),
    Math.cos(angularDistRad) - Math.sin(lat1) * sinLat2,
  );
  return { latDeg: lat2 / RAD, lonDeg: (((lonDeg + dLon / RAD) % 360) + 360) % 360 };
}

/** Elevation angle of a terrain point (radius, angular distance away) seen from an observer at observerRadiusM. */
export function elevationAngleDeg(observerRadiusM, terrainRadiusM, angularDistRad) {
  const vertical = terrainRadiusM * Math.cos(angularDistRad) - observerRadiusM;
  const horizontal = terrainRadiusM * Math.sin(angularDistRad);
  return Math.atan2(vertical, horizontal) / RAD;
}

/** Bilinear sample of the grid (radius in meters). NaN when the position is outside the grid. */
export function sampleRadius(grid, line, sample) {
  if (!(line >= 0 && sample >= 0 && line <= grid.lines - 1 && sample <= grid.samples - 1)) return NaN;
  const l0 = Math.min(Math.floor(line), grid.lines - 2);
  const s0 = Math.min(Math.floor(sample), grid.samples - 2);
  const fl = line - l0;
  const fs = sample - s0;
  const i = l0 * grid.samples + s0;
  const top = grid.radiusAt(i) * (1 - fs) + grid.radiusAt(i + 1) * fs;
  const bottom = grid.radiusAt(i + grid.samples) * (1 - fs) + grid.radiusAt(i + grid.samples + 1) * fs;
  return top * (1 - fl) + bottom * fl;
}

/** Radius at a lat/lon from the first grid in the list that covers it (grids are ordered finest first). */
export function radiusFromGrids(grids, latDeg, lonDeg) {
  for (const grid of grids) {
    const p = polarStereoPixel(latDeg, lonDeg, grid);
    const r = sampleRadius(grid, p.line, p.sample);
    if (!Number.isNaN(r)) return r;
  }
  return NaN;
}

/**
 * Horizon profile around a site: walks outward along every compass direction and keeps the
 * highest elevation angle the terrain reaches. Steps are half a pixel near the site and grow
 * slowly with distance (0.3 % of the distance).
 */
export function horizonProfile({ latDeg, lonDeg, observerHeightM, grids, azStepDeg, maxDistanceM }) {
  const siteRadiusM = radiusFromGrids(grids, latDeg, lonDeg);
  if (Number.isNaN(siteRadiusM)) throw new Error(`Site ${latDeg}, ${lonDeg} is outside every terrain grid`);
  const observerRadiusM = siteRadiusM + observerHeightM;
  const nearStepM = grids[0].scaleM / 2;

  const elevDeg = [];
  for (let k = 0; k * azStepDeg < 360 - 1e-9; k++) {
    const az = k * azStepDeg;
    let best = -90;
    for (let d = nearStepM; d <= maxDistanceM; d += Math.max(nearStepM, d * 0.003)) {
      const angle = d / MOON_RADIUS_M;
      const p = destination(latDeg, lonDeg, az, angle);
      const r = radiusFromGrids(grids, p.latDeg, p.lonDeg);
      if (Number.isNaN(r)) continue;
      const el = elevationAngleDeg(observerRadiusM, r, angle);
      if (el > best) best = el;
    }
    elevDeg.push(best);
  }
  return { siteRadiusM, elevDeg };
}

/** Load a LOLA polar gridded product (PDS3 .lbl + .img, 16-bit little-endian integers). */
export async function loadLolaGrid(basePath) {
  const label = await readFile(`${basePath}.lbl`, 'utf8');
  const num = (key) => {
    const m = new RegExp(`^\\s*${key}\\s*=\\s*([-+0-9.eE]+)`, 'm').exec(label);
    if (!m) throw new Error(`Label ${basePath}.lbl has no ${key}`);
    return Number(m[1]);
  };
  const lines = num('LINES');
  const samples = num('LINE_SAMPLES');
  const scaling = num('SCALING_FACTOR');
  const offset = num('OFFSET');
  if (num('SAMPLE_BITS') !== 16 || !/SAMPLE_TYPE\s*=\s*LSB_INTEGER/.test(label)) {
    throw new Error(`Unexpected sample format in ${basePath}.lbl`);
  }
  const buffer = await readFile(`${basePath}.img`);
  if (buffer.byteLength !== lines * samples * 2) throw new Error(`Unexpected size for ${basePath}.img`);
  const dn = new Int16Array(buffer.buffer, buffer.byteOffset, lines * samples);
  return {
    name: basePath.split('/').pop(),
    lines,
    samples,
    scaleM: num('MAP_SCALE'),
    lineOffset: num('LINE_PROJECTION_OFFSET'),
    sampleOffset: num('SAMPLE_PROJECTION_OFFSET'),
    radiusAt: (i) => dn[i] * scaling + offset,
  };
}
