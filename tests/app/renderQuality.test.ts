import { describe, expect, it } from 'vitest';
import { readRenderQuality, relativeSolarIrradiance, SHADOW_QUALITY, solarDiscSlope } from '../../src/app/renderQuality';

describe('experimental rendering quality', () => {
  it('preserves the existing rendering as Normal for missing and unknown saved settings', () => {
    expect(readRenderQuality(undefined)).toBe('normal');
    expect(readRenderQuality('ultra')).toBe('normal');
    expect(readRenderQuality('light')).toBe('light');
    expect(readRenderQuality('realistic')).toBe('realistic');
    expect(SHADOW_QUALITY.normal.size).toBe(2048);
    expect(SHADOW_QUALITY.light.size).toBeLessThan(SHADOW_QUALITY.normal.size);
    expect(SHADOW_QUALITY.realistic.size).toBeGreaterThan(SHADOW_QUALITY.normal.size);
  });

  it('scales the penumbra with the apparent solar radius and the blocker distance', () => {
    expect(solarDiscSlope(0)).toBe(0);
    expect(solarDiscSlope(0.2666) * 100).toBeCloseTo(0.4653, 4);
    expect(solarDiscSlope(0.271)).toBeGreaterThan(solarDiscSlope(0.262));
  });

  it('follows inverse-square irradiance at the lunar observer', () => {
    expect(relativeSolarIrradiance(149_597_870.7)).toBe(1);
    expect(relativeSolarIrradiance(2 * 149_597_870.7)).toBe(0.25);
  });
});
