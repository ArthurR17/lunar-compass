import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { angularRadiusDeg, horizonAt, visibleFraction } from '../../src/engine/criteria';

describe('horizonAt (terrain height at a compass direction)', () => {
  const profile = { azStepDeg: 90, elevDeg: [0, 10, 20, 30] }; // N, E, S, W

  it('returns the stored value at a stored direction', () => {
    expect(horizonAt(profile, 90)).toBeCloseTo(10, 9);
  });

  it('interpolates between two stored directions', () => {
    expect(horizonAt(profile, 45)).toBeCloseTo(5, 9);
  });

  it('wraps from the last direction back to north', () => {
    expect(horizonAt(profile, 315)).toBeCloseTo(15, 9); // half-way between W (30) and N (0)
  });

  it('accepts azimuths outside 0-360', () => {
    expect(horizonAt(profile, -90)).toBeCloseTo(30, 9);
    expect(horizonAt(profile, 360)).toBeCloseTo(0, 9);
    expect(horizonAt(profile, 450)).toBeCloseTo(10, 9);
  });
});

describe('angularRadiusDeg (apparent size of the disc)', () => {
  it('gives the Sun a radius of about 0.266 deg at 1 AU', () => {
    expect(angularRadiusDeg('sun', 149_597_870.7)).toBeCloseTo(0.2665, 3);
  });

  it('gives the Earth a radius of about 0.95 deg at 384400 km', () => {
    expect(angularRadiusDeg('earth', 384_400)).toBeCloseTo(0.9507, 3);
  });

  it('matches the angular diameters published by JPL Horizons for the check set', () => {
    const fixture = JSON.parse(readFileSync('tests/fixtures/horizons-topocentric.json', 'utf8'));
    for (const c of fixture.cases) {
      for (const [, , , angDiamArcsec, rangeKm] of c.samples.slice(0, 20) as number[][]) {
        expect(angularRadiusDeg(c.body, rangeKm) * 2 * 3600).toBeCloseTo(angDiamArcsec, -1); // within ~5 arcsec
      }
    }
  });
});

describe('visibleFraction (share of the disc above a straight horizon)', () => {
  it('is 1 when the whole disc is above the horizon', () => {
    expect(visibleFraction(0.3, 0.266)).toBe(1);
  });

  it('is 0 when the whole disc is below the horizon', () => {
    expect(visibleFraction(-0.3, 0.266)).toBe(0);
  });

  it('is one half when the center sits exactly on the horizon', () => {
    expect(visibleFraction(0, 0.266)).toBeCloseTo(0.5, 9);
  });

  it('is 80.4 % when the center is half a radius above the horizon', () => {
    // circular segment: 1 - (acos(0.5) - 0.5*sqrt(0.75)) / pi = 0.8045
    expect(visibleFraction(0.5, 1)).toBeCloseTo(0.8045, 4);
  });

  it('is 19.6 % when the center is half a radius below the horizon', () => {
    expect(visibleFraction(-0.5, 1)).toBeCloseTo(0.1955, 4);
  });
});
