import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { interpolateEphemeris, topocentric } from '../../src/engine/geometry';
import type { Ephemeris } from '../../src/engine/types';

const FAR = 1e12; // km — far enough that the observer's position on the Moon does not matter

describe('topocentric', () => {
  it('puts a body straight overhead when the site is its sub-point', () => {
    const r = topocentric({ latDeg: 0, lonDeg: 0, altKm: 0 }, { latDeg: 0, lonDeg: 0, distKm: 384400 });
    expect(r.elDeg).toBeCloseTo(90, 6);
    expect(r.rangeKm).toBeCloseTo(384400 - 1737.4, 3);
  });

  it('shows the Earth slightly below the horizon, due east, from a site 90 degrees away (parallax)', () => {
    // Hand calculation: elevation = -atan(1737.4 / 384400) = -0.25897 deg
    const r = topocentric({ latDeg: 0, lonDeg: 0, altKm: 0 }, { latDeg: 0, lonDeg: 90, distKm: 384400 });
    expect(r.azDeg).toBeCloseTo(90, 6);
    expect(r.elDeg).toBeCloseTo(-0.25897, 4);
  });

  it('gives +1 degree, due north, for an equatorial body seen from 89 S on the same meridian', () => {
    const r = topocentric({ latDeg: -89, lonDeg: 0, altKm: 0 }, { latDeg: 0, lonDeg: 0, distKm: FAR });
    expect(r.elDeg).toBeCloseTo(1, 5);
    expect(Math.min(r.azDeg, 360 - r.azDeg)).toBeCloseTo(0, 5);
  });

  it('measures azimuth clockwise from north (a body 90 degrees east in longitude is at azimuth 90)', () => {
    const r = topocentric({ latDeg: -89, lonDeg: 0, altKm: 0 }, { latDeg: 0, lonDeg: 90, distKm: FAR });
    expect(r.azDeg).toBeCloseTo(90, 5);
    expect(r.elDeg).toBeCloseTo(0, 5);
  });

  it('measures a body 90 degrees west in longitude at azimuth 270', () => {
    const r = topocentric({ latDeg: -89, lonDeg: 0, altKm: 0 }, { latDeg: 0, lonDeg: 270, distKm: FAR });
    expect(r.azDeg).toBeCloseTo(270, 5);
  });
});

const tinyEphemeris: Ephemeris = {
  t0Ms: 1_000_000,
  stepMs: 3_600_000,
  count: 3,
  earthLon: [359, 1, 3],
  earthLat: [4, 5, 6],
  earthDistKm: [400000, 402000, 404000],
  sunLon: [10, 9.5, 9],
  sunLat: [-1.5, -1.5, -1.5],
  sunDistKm: [150e6, 150e6, 150e6],
};

describe('interpolateEphemeris', () => {
  it('returns the stored row exactly at a sample time', () => {
    const r = interpolateEphemeris(tinyEphemeris, 1_000_000 + 3_600_000);
    expect(r.earth).toEqual({ latDeg: 5, lonDeg: 1, distKm: 402000 });
    expect(r.sun).toEqual({ latDeg: -1.5, lonDeg: 9.5, distKm: 150e6 });
  });

  it('interpolates linearly half-way between two rows', () => {
    const r = interpolateEphemeris(tinyEphemeris, 1_000_000 + 1.5 * 3_600_000);
    expect(r.earth.latDeg).toBeCloseTo(5.5, 9);
    expect(r.earth.lonDeg).toBeCloseTo(2, 9);
    expect(r.earth.distKm).toBeCloseTo(403000, 6);
    expect(r.sun.lonDeg).toBeCloseTo(9.25, 9);
  });

  it('interpolates longitude across the 360/0 wrap the short way round', () => {
    const r = interpolateEphemeris(tinyEphemeris, 1_000_000 + 0.5 * 3_600_000);
    expect(r.earth.lonDeg).toBeCloseTo(0, 9); // half-way between 359 and 1, not 180
  });

  it('refuses times before the data starts', () => {
    expect(() => interpolateEphemeris(tinyEphemeris, 999_999)).toThrow(RangeError);
  });

  it('refuses times after the data ends', () => {
    expect(() => interpolateEphemeris(tinyEphemeris, 1_000_000 + 2 * 3_600_000 + 1)).toThrow(RangeError);
  });
});

describe('agreement with JPL Horizons (independent topocentric check set)', () => {
  const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
  const fixture = JSON.parse(readFileSync('tests/fixtures/horizons-topocentric.json', 'utf8'));

  for (const c of fixture.cases) {
    it(`${c.body} from ${c.siteId}: elevation and azimuth within 0.05 deg of Horizons at every sample`, () => {
      let worstEl = 0;
      let worstAz = 0;
      for (const [tMs, azDeg, elDeg] of c.samples as number[][]) {
        const sub = interpolateEphemeris(ephemeris, tMs)[c.body as 'sun' | 'earth'];
        const got = topocentric({ latDeg: c.latDeg, lonDeg: c.lonDeg, altKm: c.altKm }, sub);
        worstEl = Math.max(worstEl, Math.abs(got.elDeg - elDeg));
        const dAz = ((got.azDeg - azDeg + 540) % 360) - 180;
        worstAz = Math.max(worstAz, Math.abs(dAz) * Math.cos((elDeg * Math.PI) / 180));
      }
      expect(c.samples.length).toBeGreaterThan(150);
      expect(worstEl).toBeLessThan(0.05);
      expect(worstAz).toBeLessThan(0.05);
    });
  }
});
