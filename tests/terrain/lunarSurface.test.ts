import { describe, expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { decodeGlobalLunarHeights } from '../../src/terrain/lunarElevationData';
import { createLunarPanoramaShading, lunarDisplayLight, lunarTexturePixel, observerDirection, shadeLunarPanorama, terrainPanorama } from '../../src/terrain/lunarSurface';
import { viewAxes } from '../../src/app/globe';
import { MOON_RADIUS_M } from '../../scripts/lib/horizon-core.mjs';

describe('experimental lunar surface', () => {
  it('reads both the original gzip asset and bytes already decompressed by HTTP', async () => {
    const raw = new Int16Array([150, -320, 1800, 70]);
    const encoded = Uint8Array.from(gzipSync(new Uint8Array(raw.buffer))).buffer;
    expect(await decodeGlobalLunarHeights(raw.buffer, 4)).toEqual(raw);
    expect(await decodeGlobalLunarHeights(encoded, 4)).toEqual(raw);
    await expect(decodeGlobalLunarHeights(raw.buffer.slice(0, 6), 4)).rejects.toThrow();
  });

  it('aligns the map with east-positive longitude and wraps across the antimeridian', () => {
    expect(lunarTexturePixel(0, 0, 8, 4)).toEqual([4, 2]);
    expect(lunarTexturePixel(0, 90, 8, 4)).toEqual([6, 2]);
    expect(lunarTexturePixel(0, 180, 8, 4)).toEqual(lunarTexturePixel(0, -180, 8, 4));
    expect(lunarTexturePixel(-90, 0, 8, 4)).toEqual([4, 3]);
  });

  it('follows the selected longitude and compass heading at the exact south pole', () => {
    const north = observerDirection(-90, 35, 0, 10_000);
    const east = observerDirection(-90, 35, 90, 10_000);
    expect(north.lonDeg).toBeCloseTo(35);
    expect(east.lonDeg).toBeCloseTo(125);
    expect(north.latDeg).toBeCloseTo(east.latDeg);
  });

  it('fills the ground and leaves the sky clear on a spherical reference surface', () => {
    const panorama = terrainPanorama(-85, 0, () => MOON_RADIUS_M, () => [100, 110, 120], { columns: 8, rows: 180 });
    expect(Math.max(...panorama.horizon.elevDeg)).toBeLessThan(0);
    expect(panorama.colors[3]).toBe(0);
    expect(panorama.colors[(180 * 8 - 1) * 4 + 3]).toBe(255);
  });

  it('keeps the paint opaque at the ridge even if the reference silhouette lies higher', () => {
    const panorama = terrainPanorama(-85, 0, () => MOON_RADIUS_M, () => [100, 110, 120], { columns: 12, rows: 100 });
    const pixels = new Uint8ClampedArray(panorama.colors.length);
    shadeLunarPanorama(panorama, [0, 0, -1], pixels);
    for (let column = 0; column < panorama.width; column++) {
      const ridge = panorama.ridgeRows[column] * panorama.width + column;
      expect(pixels.slice(column * 4, column * 4 + 4)).toEqual(pixels.slice(ridge * 4, ridge * 4 + 4));
      expect(pixels[column * 4 + 3]).toBe(255);
      expect(panorama.ranges[column]).toBe(panorama.ranges[ridge]);
      expect(panorama.ranges[ridge]).toBeGreaterThan(panorama.ranges[(panorama.height - 1) * panorama.width + column]);
    }
    // Padding belongs to the paint, never to the geometry that decides the skyline.
    expect(panorama.colors[3]).toBe(0);
    expect(Math.max(...panorama.horizon.elevDeg)).toBeLessThan(0);
  });

  it('shows the terrain colors with neutral exposure when solar lighting is disabled', () => {
    const panorama = terrainPanorama(-85, 0, () => MOON_RADIUS_M, () => [100, 110, 120], { columns: 8, rows: 100 });
    const neutral = new Uint8ClampedArray(panorama.colors.length);
    const inShadow = new Uint8ClampedArray(panorama.colors.length);
    shadeLunarPanorama(panorama, undefined, neutral);
    shadeLunarPanorama(panorama, [0, 0, 1], inShadow);

    expect([...neutral.slice(0, 4)]).toEqual([56, 62, 67, 255]);
    expect(neutral.slice(-4)).toEqual(neutral.slice(0, 4));
    expect(inShadow[0]).toBeLessThan(neutral[0]);
  });

  it('compresses bright regolith highlights while retaining differences in low light', () => {
    const shaded = lunarDisplayLight(0);
    const weak = lunarDisplayLight(0.04);
    const medium = lunarDisplayLight(0.36);
    const bright = lunarDisplayLight(1);
    const brightest = lunarDisplayLight(2);
    expect(shaded).toBeLessThan(0.04);
    expect(weak).toBeGreaterThan(shaded);
    expect(medium).toBeGreaterThan(weak);
    expect(bright).toBeGreaterThan(medium);
    expect(brightest).toBeGreaterThan(bright);
    expect(brightest).toBeLessThan(0.9);
  });

  it('shades angular regions identically to the full panorama, including the ridge padding', () => {
    const panorama = terrainPanorama(-85, 0, () => MOON_RADIUS_M, (lat) => [112 + lat, 110, 120], { columns: 16, rows: 180 });
    const photometry = { axes: viewAxes({ centerLatDeg: -85, centerLonDeg: 0 }), irradiance: 0.97 };
    const sun: [number, number, number] = [0.9, 0.4, -0.1];
    const full = new Uint8ClampedArray(panorama.colors.length);
    shadeLunarPanorama(panorama, sun, full, photometry);
    const area = { x: 3, y: 35, width: 9, height: 110 };
    const tile = new Uint8ClampedArray(area.width * area.height * 4);
    createLunarPanoramaShading(panorama, sun, photometry)(tile, area);
    for (let row = 0; row < area.height; row++) {
      const start = ((row + area.y) * panorama.width + area.x) * 4;
      expect(tile.slice(row * area.width * 4, (row + 1) * area.width * 4)).toEqual(full.slice(start, start + area.width * 4));
    }
  });

  it('registers the visible texture to a higher reference skyline without stretching one ridge row', () => {
    const measuredSurface = () => MOON_RADIUS_M;
    const color = (latitude: number): [number, number, number] => [Math.round((latitude + 85) * 9000 + 90), 110, 120];
    const options = { columns: 12, rows: 300 };
    const measured = terrainPanorama(-85, 0, measuredSurface, color, options);
    const aligned = terrainPanorama(-85, 0, measuredSurface, color, {
      ...options, referenceHorizon: { source: 'catalog', approximate: false, azStepDeg: 90, elevDeg: [4, 4, 4, 4] },
    });
    expect(aligned.horizon).toEqual(measured.horizon);
    expect(aligned.ridgeRows[0]).toBeLessThan(measured.ridgeRows[0] - 10);
    const rowsAboveMeasuredRidge = Array.from({ length: 5 }, (_, row) => aligned.ranges[(aligned.ridgeRows[0] + row) * aligned.width]);
    expect(new Set(rowsAboveMeasuredRidge).size).toBeGreaterThan(2);
  });


  it('raises the visible skyline toward a hill in the real sampled direction', () => {
    const radius = (lat: number) => MOON_RADIUS_M + 120 * Math.max(0, 1 - Math.abs(lat + 84.99) / 0.004);
    const panorama = terrainPanorama(-85, 0, radius, () => [100, 110, 120], { columns: 8, rows: 180 });
    expect(panorama.horizon.elevDeg[0]).toBeGreaterThan(10);
    expect(panorama.horizon.elevDeg[4]).toBeLessThan(0);
  });
});
