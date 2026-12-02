import { describe, expect, it } from 'vitest';
import { buildLunarForeground } from '../../src/terrain/lunarForeground';
import { MOON_RADIUS_M } from '../../scripts/lib/horizon-core.mjs';

describe('lunar foreground mesh', () => {
  it('builds deterministic terrain and rock geometry in meters around the observer', () => {
    const flat = () => MOON_RADIUS_M;
    const first = buildLunarForeground(-88.8, 124.7, flat, { sectors: 48, rings: 20, radiusM: 16 });
    const second = buildLunarForeground(-88.8, 124.7, flat, { sectors: 48, rings: 20, radiusM: 16 });
    expect(Buffer.from(first.vertices.buffer).equals(Buffer.from(second.vertices.buffer))).toBe(true);
    expect(Buffer.from(first.indices.buffer).equals(Buffer.from(second.indices.buffer))).toBe(true);
    expect(first.ranges.reduce((count, range) => count + range.count, 0)).toBe(first.indices.length);
    expect(first.ranges.some(({ groundCount, count }) => groundCount > 0 && count > groundCount)).toBe(true);
    expect(first.vertices[2]).toBeCloseTo(-2, 1);
    const rock = first.vertices.findIndex((value, index) => index % 8 === 6 && value === 1);
    expect(rock).toBeGreaterThan(0);
    expect(Math.hypot(...first.vertices.slice(rock - 3, rock))).toBeCloseTo(1);
    expect(first.vertices.every(Number.isFinite)).toBe(true);
  });

  it('follows the measured slope instead of replacing it with a flat plane', () => {
    const options = { sectors: 48, rings: 20, radiusM: 16 };
    const flat = buildLunarForeground(-85, 0, () => MOON_RADIUS_M, options);
    const slope = buildLunarForeground(-85, 0, (lat) => MOON_RADIUS_M + (lat + 85) * 8000, options);
    const northEdge = 20 * options.sectors * 8;
    expect(slope.vertices[northEdge + 2] - flat.vertices[northEdge + 2]).toBeGreaterThan(3);
  });

  it('adds shallow depressions and varied stones in the detailed mesh without shifting the observer', () => {
    const options = { sectors: 144, rings: 55, radiusM: 35 };
    const radius = () => MOON_RADIUS_M;
    const standard = buildLunarForeground(-88.8, 124.7, radius, options);
    const detailed = buildLunarForeground(-88.8, 124.7, radius, { ...options, detailed: true });
    const groundVertexCount = (options.rings + 1) * options.sectors;
    let depressionCount = 0;
    for (let i = 0; i < groundVertexCount; i++) {
      if (detailed.vertices[i * 8 + 2] < -2.12) depressionCount++;
    }
    expect(depressionCount).toBeGreaterThan(8);
    expect(detailed.vertices[2]).toBeCloseTo(-2, 1);
    expect(detailed.indices.length).not.toBe(standard.indices.length);
    expect(detailed.vertices.every(Number.isFinite)).toBe(true);
  });

  it('extends Realistic geometry and scattered rocks into the middle distance', () => {
    const options = { sectors: 48, rings: 24 };
    const flat = () => MOON_RADIUS_M;
    const standard = buildLunarForeground(-88.8, 124.7, flat, options);
    const detailed = buildLunarForeground(-88.8, 124.7, flat, { ...options, detailed: true });
    const outerGround = detailed.vertices.findIndex((x, i, vertices) =>
      i % 8 === 0 && vertices[i + 6] === 0 && Math.hypot(x, vertices[i + 1]) > 1500);
    const farStone = detailed.vertices.findIndex((x, i, vertices) =>
      i % 8 === 0 && vertices[i + 6] === 1 && Math.hypot(x, vertices[i + 1]) > 350);

    expect(detailed.radiusM).toBeGreaterThan(1500);
    expect(outerGround).toBeGreaterThanOrEqual(0);
    expect(farStone).toBeGreaterThanOrEqual(0);
    expect(detailed.indices.length).toBeGreaterThan(standard.indices.length);
  });
});
