import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
// @ts-expect-error plain JS module used by the data scripts
import * as hm from '../../scripts/lib/horizon-math.mjs';

const R = 1_737_400; // m

/** A synthetic south-polar grid with the same layout as the LOLA polar products. */
function makeGrid(size: number, scaleM: number, radiusAt: (xM: number, yM: number) => number) {
  const offset = (size - 1) / 2;
  const data = new Float64Array(size * size);
  for (let line = 0; line < size; line++) {
    for (let sample = 0; sample < size; sample++) {
      data[line * size + sample] = radiusAt((sample - offset) * scaleM, (offset - line) * scaleM);
    }
  }
  return { lines: size, samples: size, scaleM, lineOffset: offset, sampleOffset: offset, radiusAt: (i: number) => data[i] };
}

describe('polarStereoPixel (LOLA south polar layout)', () => {
  const grid = { lines: 7600, samples: 7600, scaleM: 80, lineOffset: 3799.5, sampleOffset: 3799.5 };

  it('puts the south pole at the projection center', () => {
    const p = hm.polarStereoPixel(-90, 0, grid);
    expect(p.line).toBeCloseTo(3799.5, 6);
    expect(p.sample).toBeCloseTo(3799.5, 6);
  });

  it('puts longitude 0 straight up from the pole (80 S is 3800.07 px above center)', () => {
    // r = 2 * 1737400 * tan(5 deg) = 304005.6 m = 3800.07 px
    const p = hm.polarStereoPixel(-80, 0, grid);
    expect(p.sample).toBeCloseTo(3799.5, 3);
    expect(p.line).toBeCloseTo(3799.5 - 3800.07, 1);
  });

  it('puts longitude 90 E to the right of the pole', () => {
    const p = hm.polarStereoPixel(-80, 90, grid);
    expect(p.line).toBeCloseTo(3799.5, 3);
    expect(p.sample).toBeCloseTo(3799.5 + 3800.07, 1);
  });
});

describe('destination (great-circle step from a site)', () => {
  it('travels east along the equator', () => {
    const p = hm.destination(0, 0, 90, Math.PI / 2);
    expect(p.latDeg).toBeCloseTo(0, 9);
    expect(p.lonDeg).toBeCloseTo(90, 9);
  });

  it('heading north from 89 S for 1 degree reaches 88 S on the same meridian', () => {
    const p = hm.destination(-89, 30, 0, Math.PI / 180);
    expect(p.latDeg).toBeCloseTo(-88, 9);
    expect(p.lonDeg).toBeCloseTo(30, 6);
  });

  it('heading south from 89 S for 2 degrees crosses the pole to the opposite meridian', () => {
    const p = hm.destination(-89, 30, 180, (2 * Math.PI) / 180);
    expect(p.latDeg).toBeCloseTo(-89, 9);
    expect(p.lonDeg).toBeCloseTo(210, 6);
  });
});

describe('elevationAngleDeg (terrain point seen from the observer, with lunar curvature)', () => {
  it('sees a point at the same radius 2 degrees away as 1 degree BELOW horizontal', () => {
    expect(hm.elevationAngleDeg(R, R, (2 * Math.PI) / 180)).toBeCloseTo(-1, 9);
  });

  it('sees a 5 km mountain 1 degree away (30 km) at about 8.85 degrees', () => {
    // vertical = 1742400*cos(1deg) - 1737400 = 4734.6 m ; horizontal = 1742400*sin(1deg) = 30409.1 m
    expect(hm.elevationAngleDeg(R, R + 5000, Math.PI / 180)).toBeCloseTo(8.85, 2);
  });
});

describe('sampleRadius (bilinear)', () => {
  const grid = makeGrid(5, 100, (x) => R + x); // radius grows 1 m per meter to the right

  it('returns the pixel value at a pixel center', () => {
    expect(hm.sampleRadius(grid, 2, 3)).toBeCloseTo(R + 100, 9);
  });

  it('interpolates between pixels', () => {
    expect(hm.sampleRadius(grid, 2, 2.25)).toBeCloseTo(R + 25, 9);
  });

  it('returns NaN outside the grid', () => {
    expect(hm.sampleRadius(grid, 2, 4.5)).toBeNaN();
    expect(hm.sampleRadius(grid, -0.5, 2)).toBeNaN();
  });
});

describe('horizonProfile', () => {
  it('on a perfectly smooth Moon, a 2 m high observer sees the horizon 0.087 deg below horizontal all around', () => {
    // dip = acos(R / (R + 2)) = 0.0869 deg
    const grid = makeGrid(801, 50, () => R);
    const out = hm.horizonProfile({ latDeg: -90, lonDeg: 0, observerHeightM: 2, grids: [grid], azStepDeg: 45, maxDistanceM: 15_000 });
    expect(out.siteRadiusM).toBeCloseTo(R, 6);
    expect(out.elevDeg).toHaveLength(8);
    for (const el of out.elevDeg) expect(el).toBeCloseTo(-0.087, 2);
  });

  it('a 1 km plateau starting 10 km to the north raises the northern horizon to ~5.5 deg and leaves the south untouched', () => {
    // north = toward longitude 0 = +y. vertical = 1000 - 2 - 28.8 (curvature drop at 10 km) = 969 m over 10 km -> 5.53 deg
    const grid = makeGrid(801, 50, (_x, y) => (y >= 10_000 ? R + 1000 : R));
    const out = hm.horizonProfile({ latDeg: -90, lonDeg: 0, observerHeightM: 2, grids: [grid], azStepDeg: 90, maxDistanceM: 15_000 });
    expect(out.elevDeg[0]).toBeCloseTo(5.53, 1); // azimuth 0 = north
    expect(out.elevDeg[2]).toBeCloseTo(-0.087, 2); // azimuth 180 = south
  });

  it('reports progress from just above 0 up to exactly 1, once per direction', () => {
    const grid = makeGrid(201, 50, () => R);
    const seen: number[] = [];
    hm.horizonProfile({ latDeg: -90, lonDeg: 0, observerHeightM: 2, grids: [grid], azStepDeg: 90, maxDistanceM: 4000, onProgress: (f: number) => seen.push(f) });
    expect(seen).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('uses the first grid that covers a point and falls back to the next one outside it', () => {
    // fine grid covers only +-5 km and is flat; coarse grid has a plateau 10 km north
    const fine = makeGrid(201, 50, () => R);
    const coarse = makeGrid(401, 100, (_x, y) => (y >= 10_000 ? R + 1000 : R));
    const out = hm.horizonProfile({ latDeg: -90, lonDeg: 0, observerHeightM: 2, grids: [fine, coarse], azStepDeg: 180, maxDistanceM: 15_000 });
    expect(out.elevDeg[0]).toBeCloseTo(5.53, 1);
  });
});

describe('real LOLA data (only when data-raw/ is present)', () => {
  const haveData = existsSync('data-raw/lola/ldem_75s_120m.img') && existsSync('data-raw/lola/ldem_80s_80m.img');

  it.skipIf(!haveData)('reads 2579 m at the IM-1 lander position, as published by LROC', async () => {
    const grid = await hm.loadLolaGrid('data-raw/lola/ldem_75s_120m');
    const p = hm.polarStereoPixel(-80.13, 1.44, grid);
    const heightM = hm.sampleRadius(grid, p.line, p.sample) - R;
    expect(Math.abs(heightM - 2579)).toBeLessThan(60);
  });

  it.skipIf(!haveData)('finds the floor of Shackleton crater kilometers below its surroundings', async () => {
    const grid = await hm.loadLolaGrid('data-raw/lola/ldem_80s_80m');
    const center = hm.polarStereoPixel(-89.67, 129.78, grid);
    const floorM = hm.sampleRadius(grid, center.line, center.sample) - R;
    expect(floorM).toBeLessThan(-2000);
    expect(floorM).toBeGreaterThan(-5000);
    // the pole itself sits on the rim, far above the floor
    const pole = hm.polarStereoPixel(-90, 0, grid);
    expect(hm.sampleRadius(grid, pole.line, pole.sample) - R - floorM).toBeGreaterThan(1500);
  });
});
