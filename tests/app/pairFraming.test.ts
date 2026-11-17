import { describe, expect, it } from 'vitest';
import { aimSkyViewport, frameSkyPair, skyToScreen } from '../../src/app/projection';

const sky = {
  sun: { azDeg: 350, elDeg: 4, angularRadiusDeg: 0.25 },
  earth: { azDeg: 25, elDeg: 14, angularRadiusDeg: 1 },
};
const frame = { width: 640, height: 340, exaggeration: 2 };

describe('automatic Sun and Earth framing', () => {
  it('leaves room around both discs across north', () => {
    const { aim, fovDeg } = frameSkyPair(sky, frame);
    const view = aimSkyViewport({ ...frame, hFovDeg: fovDeg }, aim);
    for (const body of Object.values(sky)) {
      const { x, y } = skyToScreen(body.azDeg, body.elDeg, view);
      const radius = body.angularRadiusDeg * frame.width / fovDeg * frame.exaggeration;
      expect(x - radius).toBeGreaterThan(frame.width * 0.1);
      expect(x + radius).toBeLessThan(frame.width * 0.9);
      expect(y - radius).toBeGreaterThan(frame.height * 0.1);
      expect(y + radius).toBeLessThan(frame.height * 0.9);
    }
  });

  it('widens for stacked skies and retains the paired aim at the zoom limit', () => {
    const regular = frameSkyPair(sky, frame);
    const stacked = frameSkyPair(sky, { ...frame, height: frame.height / 2 });
    const limited = frameSkyPair(sky, { ...frame, height: 50 });
    expect(stacked.fovDeg).toBeGreaterThan(regular.fovDeg);
    expect(limited.fovDeg).toBe(180);
    expect(limited.aim).toEqual(regular.aim);
  });

  it('opens the field of view again as the two bodies separate', () => {
    const close = frameSkyPair({ ...sky, earth: { ...sky.earth, azDeg: 352, elDeg: 5 } }, frame);
    const separated = frameSkyPair(sky, frame);
    expect(close.fovDeg).toBe(20);
    expect(separated.fovDeg).toBeGreaterThan(close.fovDeg);
    expect(separated.aim.azDeg).toBeCloseTo(8.25);
  });

  it('frames the drawn discs when the elevation scale is reduced independently', () => {
    const wide = { width: 720, height: 185, exaggeration: 1, discScale: 3 };
    const pair = {
      sun: { azDeg: 355, elDeg: 43, angularRadiusDeg: 0.25 },
      earth: { azDeg: 8, elDeg: 55, angularRadiusDeg: 1 },
    };
    const { aim, fovDeg } = frameSkyPair(pair, wide);
    const view = aimSkyViewport({ ...wide, hFovDeg: fovDeg }, aim);
    for (const body of Object.values(pair)) {
      const { x, y } = skyToScreen(body.azDeg, body.elDeg, view);
      const radius = body.angularRadiusDeg * wide.discScale * wide.width / fovDeg;
      expect(x - radius).toBeGreaterThanOrEqual(wide.width * 0.119);
      expect(x + radius).toBeLessThanOrEqual(wide.width * 0.881);
      expect(y - radius).toBeGreaterThanOrEqual(wide.height * 0.119);
      expect(y + radius).toBeLessThanOrEqual(wide.height * 0.881);
    }
  });
});
