import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { earthSurface, earthTextureUv, earthView, interpolateEarthAttitude, readEarthAttitudes, type EarthAttitude } from '../../src/app/earthPortrait';
import type { Ephemeris } from '../../src/engine/index';

const identity: EarthAttitude = { rotation: [1, 0, 0, 0], sun: [0, 0, -1] };

describe('experimental Earth portrait', () => {
  it('uses the lunar site and the local sky orientation to place the disc', () => {
    const site = { latDeg: 0, lonDeg: 0 };
    const view = earthView(identity, site, { azDeg: 0, elDeg: 0 });
    expect(view.towardObserver).toEqual([0, 0, -1]);
    expect(view.right).toEqual([0, 1, 0]);
    expect(view.up).toEqual([1, 0, 0]);
    const otherSite = earthView(identity, { ...site, lonDeg: 90 }, { azDeg: 0, elDeg: 0 });
    expect(otherSite.right[0]).toBeCloseTo(-1);
    expect(otherSite.up[1]).toBeCloseTo(1);
  });

  it('interpolates terrestrial rotation and illumination across sampled instants', () => {
    const half = interpolateEarthAttitude(identity, { rotation: [0, 0, 0, -1], sun: [0, 1, 0] }, 0.5);
    const view = earthView(half, { latDeg: 0, lonDeg: 0 }, { azDeg: 0, elDeg: 0 });
    expect(view.up[0]).toBeCloseTo(0);
    expect(view.up[1]).toBeCloseTo(-1);
    expect(view.sun[1]).toBeCloseTo(Math.SQRT1_2);
    expect(view.sun[2]).toBeCloseTo(-Math.SQRT1_2);
  });

  it('maps Greenwich and the antimeridian to the correct texture coordinates', () => {
    expect(earthTextureUv([1, 0, 0])).toEqual([0.5, 0.5]);
    expect(earthTextureUv([0, 1, 0])).toEqual([0.75, 0.5]);
    expect(earthTextureUv([-1, 0, 0])).toEqual([0, 0.5]);
    expect(earthTextureUv([0, 0, 1])[1]).toBe(0);
  });

  it('projects the perspective limb and leaves pixels outside the disc transparent', () => {
    expect(earthSurface(0, 0, 0.018)).toEqual([0, 0, 1]);
    expect(earthSurface(0, 1.01, 0.018)).toBeNull();
    const limb = earthSurface(1, 0, 0.018)!;
    expect(limb[2]).toBeCloseTo(0.018, 5);
    expect(Math.hypot(...limb)).toBeCloseTo(1);
  });

  it('ships valid orientation and lighting data across the same interval as the simulation', () => {
    const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
    const bytes = readFileSync('public/earth-portrait/attitude.bin');
    const attitudeAt = readEarthAttitudes(Uint8Array.from(bytes).buffer);
    const { t0Ms, stepMs, count } = ephemeris;
    const end = t0Ms + (count - 1) * stepMs;
    for (const time of [t0Ms, t0Ms + 0.5 * stepMs, (t0Ms + end) / 2, end]) {
      const attitude = attitudeAt(time)!;
      expect(Math.hypot(...attitude.rotation)).toBeCloseTo(1);
      expect(Math.hypot(...attitude.sun)).toBeCloseTo(1);
    }
    expect(attitudeAt(t0Ms - 1)).toBeNull();
    expect(attitudeAt(end + 1)).toBeNull();
  });
});
