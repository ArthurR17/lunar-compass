import { describe, expect, it } from 'vitest';
import { terrainResolution, visibleShadowRegion, overlapsShadowRegion } from '../../src/terrain/lunarVisibility';

describe('lunar shadow and frame budgets', () => {
  it('clips the shadow pass to visible receivers and retains upstream offscreen casters', () => {
    const receivers = [{ min: [-12, -4, -10], max: [4, 6, 3] }] satisfies Parameters<typeof visibleShadowRegion>[0];
    const identity = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const region = visibleShadowRegion(receivers, identity, [116, 128], 1024, 0.0047);
    expect(region).toBeDefined();
    expect(region!.width * region!.height).toBeLessThan(1024 * 1024 * 0.25);
    expect(overlapsShadowRegion({ min: [-2, 0, 50], max: [2, 2, 64] }, identity, region!)).toBe(true);
    expect(overlapsShadowRegion({ min: [80, 0, 40], max: [89, 5, 50] }, identity, region!)).toBe(false);
    expect(overlapsShadowRegion({ min: [0, 0, -70], max: [2, 2, -65] }, identity, region!)).toBe(false);
    expect(visibleShadowRegion([], identity, [116, 128], 1024, 0.0047)).toBeUndefined();
  });

  it('uses a lower terrain resolution for sustained load and returns to native at rest', () => {
    const budget = terrainResolution();
    expect(budget.update(0, true, 'normal')).toBe(1);
    for (let t = 32; t <= 320; t += 32) budget.update(t, true, 'normal');
    expect(budget.update(352, true, 'normal')).toBeLessThan(1);
    expect(budget.update(700, false, 'normal')).toBe(1);
  });
});
