import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import type { SiteData } from '../../src/engine/types';
import { computeTerrainHorizon, gridFromHeights, HORIZON_SETTINGS, type TerrainMeta } from '../../src/terrain/terrainGrid';

const haveModel = existsSync('public/terrain/south-240m.bin');

describe('gridFromHeights', () => {
  const meta: TerrainMeta = { lines: 2, samples: 2, scaleM: 240, lineOffset: 0.5, sampleOffset: 0.5, heightUnitM: 0.5, referenceRadiusM: 1_737_400, bytes: 8 };

  it('turns stored half-meter heights into radii', () => {
    const grid = gridFromHeights(meta, new Int16Array([0, 2, -2, 2000]));
    expect(grid.radiusAt(0)).toBe(1_737_400);
    expect(grid.radiusAt(1)).toBe(1_737_401);
    expect(grid.radiusAt(2)).toBe(1_737_399);
    expect(grid.radiusAt(3)).toBe(1_738_400);
  });

  it('refuses data whose size does not match the description', () => {
    expect(() => gridFromHeights(meta, new Int16Array(3))).toThrow(/size/);
  });
});

describe.skipIf(!haveModel)('reduced terrain model shipped to the browser (240 m)', () => {
  const meta: TerrainMeta = JSON.parse(readFileSync('public/terrain/south-240m.json', 'utf8'));
  const file = readFileSync('public/terrain/south-240m.bin');
  const grid = gridFromHeights(meta, new Int16Array(file.buffer, file.byteOffset, file.byteLength / 2));
  const sites: SiteData[] = JSON.parse(readFileSync('public/data/sites.json', 'utf8')).sites;

  it('uses the same observer height, direction step and reach as the catalog horizons', () => {
    expect(HORIZON_SETTINGS).toEqual({ observerHeightM: 2, azStepDeg: 0.5, maxDistanceM: 450_000 });
  });

  it('stays within the measured accuracy against the 80 m horizons of all 8 sites (mean 0.18 deg)', () => {
    let sum = 0;
    let n = 0;
    for (const site of sites) {
      const terrain = computeTerrainHorizon(grid, site.latDeg, site.lonDeg);
      expect(terrain.elevDeg).toHaveLength(720);
      terrain.elevDeg.forEach((v, i) => {
        sum += Math.abs(v - site.horizon.elevDeg[i]);
        n++;
      });
      expect(Math.abs(terrain.elevationM - site.elevationM), site.id).toBeLessThan(150);
    }
    expect(sum / n).toBeLessThan(0.25);
  });

  it('gives a gentle site (IM-2 target) nearly the same horizon as the full-resolution data', () => {
    const site = sites.find((s) => s.id === 'im2-mons-mouton')!;
    const terrain = computeTerrainHorizon(grid, site.latDeg, site.lonDeg);
    const mean = terrain.elevDeg.reduce((a, v, i) => a + Math.abs(v - site.horizon.elevDeg[i]), 0) / 720;
    expect(mean).toBeLessThan(0.15);
  });

  it('refuses a point outside the model', () => {
    expect(() => computeTerrainHorizon(grid, -60, 10)).toThrow(/outside/);
  });
});
