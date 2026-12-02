import { elevationAngleDeg, MOON_RADIUS_M } from '../../scripts/lib/horizon-core.mjs';
import { viewAxes } from '../app/globe';
import { horizonAt, type HorizonProfile } from '../engine/index';

const RAD = Math.PI / 180;
export const PANORAMA_COLUMNS = 2880;
export const PANORAMA_ROWS = 1000;
export const PANORAMA_RANGE_SCALE = 3072;
export const NEUTRAL_TERRAIN_LIGHT = 0.56;
export const LUNAR_SCATTER_WEIGHT = 0.68;
export const LUNAR_EXPOSURE = { dark: 0.025, gain: 0.83, shoulder: 0.72 };
// Concentrate resolution around the horizon, where ridges and crater walls are visible.
export const PANORAMA_BANDS = [
  { top: 90, bottom: 24, start: 0, end: 1 / 10 },
  { top: 24, bottom: -24, start: 1 / 10, end: 9 / 10 },
  { top: -24, bottom: -90, start: 9 / 10, end: 1 },
] as const;
type Vector = [number, number, number];
type RadiusAt = (latDeg: number, lonDeg: number) => number;
type ColorAt = (latDeg: number, lonDeg: number) => Vector;

export interface LunarPanorama {
  width: number;
  height: number;
  colors: Uint8ClampedArray;
  normals: Int16Array;
  ranges: Uint16Array;
  ridgeRows: Uint16Array;
  horizon: HorizonProfile;
}

export function lunarTexturePixel(lat: number, lon: number, width: number, height: number): [number, number] {
  const u = ((lon / 360 + 0.5) % 1 + 1) % 1;
  return [Math.floor(u * width), Math.min(height - 1, Math.max(0, Math.floor((90 - lat) / 180 * height)))];
}

function coordinates(x: number, y: number, z: number): { latDeg: number; lonDeg: number } {
  return { latDeg: Math.atan2(z, Math.hypot(x, y)) / RAD, lonDeg: Math.atan2(y, x) / RAD };
}

function rayAt(origin: Vector, heading: Vector, angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return coordinates(origin[0] * c + heading[0] * s, origin[1] * c + heading[1] * s, origin[2] * c + heading[2] * s);
}

function compassHeading(north: Vector, east: Vector, azDeg: number): Vector {
  const c = Math.cos(azDeg * RAD);
  const s = Math.sin(azDeg * RAD);
  return [north[0] * c + east[0] * s, north[1] * c + east[1] * s, north[2] * c + east[2] * s];
}

export function observerDirection(latDeg: number, lonDeg: number, azDeg: number, distanceM: number) {
  const { out, north, east } = viewAxes({ centerLatDeg: latDeg, centerLonDeg: lonDeg });
  return rayAt(out, compassHeading(north, east, azDeg), distanceM / MOON_RADIUS_M);
}

/** Bilinear global LOLA sample. Texture and DEM share a Greenwich-centered grid with north at the top. */
export function globalLunarRadius(heights: Int16Array, width: number, height: number): RadiusAt {
  return (lat, lon) => {
    const u = ((lon / 360 + 0.5) % 1 + 1) % 1;
    const x = u * width - 0.5;
    const y = Math.max(0, Math.min(height - 1, (90 - lat) / 180 * height - 0.5));
    const left = Math.floor(x);
    const top = Math.floor(y);
    const x0 = (left + width) % width;
    const x1 = (x0 + 1) % width;
    const bottom = Math.min(top + 1, height - 1);
    const fraction = x - left;
    const a = heights[top * width + x0] * (1 - fraction) + heights[top * width + x1] * fraction;
    const b = heights[bottom * width + x0] * (1 - fraction) + heights[bottom * width + x1] * fraction;
    return MOON_RADIUS_M + a + (b - a) * (y - top);
  };
}

function normalAt(lat: number, lon: number, radiusAt: RadiusAt, spacingM: number): Vector {
  const { out, north, east } = viewAxes({ centerLatDeg: lat, centerLonDeg: lon });
  const step = spacingM / MOON_RADIUS_M;
  const slope = (direction: Vector) => {
    const plus = rayAt(out, direction, step);
    const minus = rayAt(out, direction, -step);
    return (radiusAt(plus.latDeg, plus.lonDeg) - radiusAt(minus.latDeg, minus.lonDeg)) / (2 * spacingM);
  };
  const n = slope(north);
  const e = slope(east);
  const length = Math.hypot(1, n, e);
  return [(out[0] - north[0] * n - east[0] * e) / length,
    (out[1] - north[1] * n - east[1] * e) / length,
    (out[2] - north[2] * n - east[2] * e) / length];
}

function panoramaElevation(row: number, rows: number): number {
  const fraction = (row + 0.5) / rows;
  const band = PANORAMA_BANDS.find(({ end }) => fraction < end)!;
  return band.top + (band.bottom - band.top) * (fraction - band.start) / (band.end - band.start);
}

/** First ground intersection seen at each bearing and elevation from a 2 m high observer. */
export function terrainPanorama(
  latDeg: number, lonDeg: number, radiusAt: RadiusAt, colorAt: ColorAt,
  { columns = PANORAMA_COLUMNS, rows = PANORAMA_ROWS, spacingM = 240,
    referenceHorizon }: { columns?: number; rows?: number; spacingM?: number; referenceHorizon?: HorizonProfile } = {},
): LunarPanorama {
  const { out, north, east } = viewAxes({ centerLatDeg: latDeg, centerLonDeg: lonDeg });
  const observer = radiusAt(latDeg, lonDeg) + 2;
  const colors = new Uint8ClampedArray(columns * rows * 4);
  const normals = new Int16Array(columns * rows * 3);
  const ranges = new Uint16Array(columns * rows);
  const ridgeRows = new Uint16Array(columns);
  const azStepDeg = 360 / columns;
  const rowElevations = Array.from({ length: rows }, (_, row) => panoramaElevation(row, rows));
  const evolutions: number[] = [];
  for (let dist = 2; dist <= 450_000;) {
    evolutions.push(dist);
    dist += dist < 72 ? Math.max(0.055, 0.025 * dist)
      : Math.max(2, Math.min(spacingM / 2, dist * 0.07), dist * 0.004);
  }
  const rayElevations = new Float64Array(evolutions.length);
  const elevDeg: number[] = [];
  for (let column = 0; column < columns; column++) {
    const azimuth = column * azStepDeg;
    const heading = compassHeading(north, east, azimuth);
    let measuredRidge = -90;
    for (let i = 0; i < evolutions.length; i++) {
      const angle = evolutions[i] / MOON_RADIUS_M;
      const point = rayAt(out, heading, angle);
      const elevation = elevationAngleDeg(observer, radiusAt(point.latDeg, point.lonDeg), angle);
      rayElevations[i] = elevation;
      measuredRidge = Math.max(measuredRidge, elevation);
    }
    elevDeg.push(measuredRidge);
    // Catalog silhouettes use finer elevation data. Align the upper part of each ray to
    // that profile by shifting nearby samples together, with a gradual return to their angles.
    const offset = referenceHorizon ? horizonAt(referenceHorizon, azimuth) - measuredRidge : 0;
    const alignmentDepth = Math.max(6, 4 * Math.abs(offset));
    let highestPainted = -90;
    let row = rows - 1;
    let lastDistance = 0;
    let lastElevation = -90;
    for (let i = 0; i < evolutions.length; i++) {
      const dist = evolutions[i];
      const measured = rayElevations[i];
      const alignment = Math.max(0, 1 - (measuredRidge - measured) / alignmentDepth);
      const elevation = measured + offset * alignment * alignment * (3 - 2 * alignment);
      if (elevation > highestPainted) {
        highestPainted = elevation;
        // Walking from near to far means an elevation row is claimed by its nearest surface.
        while (row >= 0 && rowElevations[row] <= elevation) {
          const targetElevation = rowElevations[row];
          const fraction = Math.max(0, Math.min(1, (targetElevation - lastElevation) / (elevation - lastElevation)));
          const sampleDist = lastDistance + fraction * (dist - lastDistance);
          const hit = rayAt(out, heading, sampleDist / MOON_RADIUS_M);
          const { latDeg: lat, lonDeg: lon } = hit;
          const color = colorAt(lat, lon);
          const normal = normalAt(lat, lon, radiusAt, spacingM);
          const pixel = row * columns + column;
          ranges[pixel] = Math.round(Math.log2(1 + sampleDist) * PANORAMA_RANGE_SCALE);
          colors[pixel * 4] = color[0];
          colors[pixel * 4 + 1] = color[1];
          colors[pixel * 4 + 2] = color[2];
          colors[pixel * 4 + 3] = 255;
          normals[pixel * 3] = Math.round(normal[0] * 32767);
          normals[pixel * 3 + 1] = Math.round(normal[1] * 32767);
          normals[pixel * 3 + 2] = Math.round(normal[2] * 32767);
          row--;
        }
      }
      lastDistance = dist;
      lastElevation = elevation;
    }
    const ridgeRow = Math.min(row + 1, rows - 1);
    ridgeRows[column] = ridgeRow;
    const ridgeRange = ranges[ridgeRow * columns + column];
    for (let above = column; above < ridgeRow * columns + column; above += columns) {
      ranges[above] = ridgeRange;
    }
  }
  return { width: columns, height: rows, colors, normals, ranges, ridgeRows,
    horizon: { source: 'visual-lola', approximate: true, azStepDeg, elevDeg } };
}

export function lunarDisplayLight(radiance: number): number {
  const { dark, gain, shoulder } = LUNAR_EXPOSURE;
  return dark + gain * Math.sqrt(radiance / (1 + shoulder * radiance));
}

export interface PanoramaRegion { x: number; y: number; width: number; height: number }
type PanoramaPhotometry = { axes: ReturnType<typeof viewAxes>; irradiance: number };
const panoramaDirections = new WeakMap<LunarPanorama, {
  axes: PanoramaPhotometry['axes']; bearings: Vector[]; elevations: [number, number][];
}>();

function panoramaViewingDirections(panorama: LunarPanorama, axes: PanoramaPhotometry['axes']) {
  const cached = panoramaDirections.get(panorama);
  if (cached && axes.north.every((value, axis) => value === cached.axes.north[axis]) &&
    axes.east.every((value, axis) => value === cached.axes.east[axis])) return cached;
  const { width, height } = panorama;
  const directions = {
    axes,
    bearings: Array.from({ length: width }, (_, x) => compassHeading(axes.north, axes.east, x * 360 / width)),
    elevations: Array.from({ length: height }, (_, y): [number, number] => {
      const elevation = panoramaElevation(y, height) * RAD;
      return [Math.cos(elevation), Math.sin(elevation)];
    }),
  };
  panoramaDirections.set(panorama, directions);
  return directions;
}

export function panoramaRow(elevation: number, height: number): number {
  const band = PANORAMA_BANDS.find(({ bottom }) => elevation >= bottom) ?? PANORAMA_BANDS[2];
  const fraction = Math.max(0, Math.min(1, (band.top - elevation) / (band.top - band.bottom)));
  return (band.start + (band.end - band.start) * fraction) * height - 0.5;
}

export function createLunarPanoramaShading(
  panorama: LunarPanorama, sun: Vector | undefined, photometry?: PanoramaPhotometry,
): (pixels: Uint8ClampedArray, region: PanoramaRegion) => void {
  const { colors, normals, width, ridgeRows } = panorama;
  const axes = photometry?.axes;
  const reflected = axes && sun ? 0.014 * Math.max(0, axes.out[0] * sun[0] + axes.out[1] * sun[1] + axes.out[2] * sun[2]) : 0;
  const directions = axes && panoramaViewingDirections(panorama, axes);
  function shadePixel(x: number, y: number, pixels: Uint8ClampedArray, output: number): void {
    const source = y * width + x;
    const i = source * 4;
    const n = source * 3;
    if (!colors[i + 3]) {
      pixels[output] = pixels[output + 1] = pixels[output + 2] = pixels[output + 3] = 0;
      return;
    }
    let light = NEUTRAL_TERRAIN_LIGHT;
    if (sun) {
      const incidence = Math.max(0, (normals[n] * sun[0] + normals[n + 1] * sun[1] + normals[n + 2] * sun[2]) / 32767);
      if (axes && directions && photometry) {
        const [east, north, verticalRay] = directions.bearings[x];
        const [horizontal, vertical] = directions.elevations[y];
        const { out } = axes;
        const towardRay = normals[n] * east + normals[n + 1] * north + normals[n + 2] * verticalRay;
        const towardUp = normals[n] * out[0] + normals[n + 1] * out[1] + normals[n + 2] * out[2];
        const emission = Math.max(0, -(towardRay * horizontal + towardUp * vertical) / 32767);
        const scatter = 2 * incidence / Math.max(0.04, incidence + emission);
        const diffuse = incidence * (1 - LUNAR_SCATTER_WEIGHT) + scatter * LUNAR_SCATTER_WEIGHT;
        light = lunarDisplayLight((diffuse + reflected) * photometry.irradiance);
      } else {
        light = 0.085 + 0.92 * Math.sqrt(incidence);
      }
    }
    pixels[output] = colors[i] * light;
    pixels[output + 1] = colors[i + 1] * light;
    pixels[output + 2] = colors[i + 2] * light;
    pixels[output + 3] = 255;
  }
  const ridgeColors = new Uint8ClampedArray(width * 4);
  const shadedRidges = new Uint8Array(width);
  const ridgeRgba = new Uint32Array(ridgeColors.buffer);
  return (pixels, region) => {
    // Keep padding byte-identical in the full raster and at region boundaries.
    const rgba = new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.length / 4);
    for (let x = region.x; x < region.x + region.width; x++) {
      if (region.y > ridgeRows[x] || shadedRidges[x]) continue;
      shadePixel(x, ridgeRows[x], ridgeColors, x * 4);
      shadedRidges[x] = 1;
    }
    let pixel = 0;
    for (let y = region.y; y < region.y + region.height; y++) {
      for (let x = region.x; x < region.x + region.width; x++, pixel++) {
        if (y <= ridgeRows[x]) rgba[pixel] = ridgeRgba[x];
        else shadePixel(x, y, pixels, pixel * 4);
      }
    }
  };
}

export function shadeLunarPanorama(
  panorama: LunarPanorama, sun: Vector | undefined, pixels: Uint8ClampedArray, photometry?: PanoramaPhotometry,
): void {
  createLunarPanoramaShading(panorama, sun, photometry)(pixels, {
    x: 0, y: 0, width: panorama.width, height: panorama.height,
  });
}
