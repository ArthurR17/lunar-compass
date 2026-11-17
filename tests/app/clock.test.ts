import { describe, expect, it } from 'vitest';
import { advanceClock, frameDelta, liveClock } from '../../src/app/clock';

const DAY = 86_400_000;

describe('live clock', () => {
  const limits = { startMs: Date.UTC(2026, 10, 14), endMs: Date.UTC(2027, 11, 15) };

  it('uses the current wall time exactly, including seconds after a background pause', () => {
    const now = Date.UTC(2026, 10, 15, 12, 34, 56, 789);
    expect(liveClock(now, limits)).toEqual({ tMs: now, available: true });
    expect(liveClock(now + 90_000, limits)).toEqual({ tMs: now + 90_000, available: true });
  });

  it('holds the closest valid instant when live data is unavailable', () => {
    expect(liveClock(limits.startMs - 1000, limits)).toEqual({ tMs: limits.startMs, available: false });
    expect(liveClock(limits.endMs + 1000, limits)).toEqual({ tMs: limits.endMs, available: false });
  });
});

describe('frameDelta (real milliseconds since the previous frame)', () => {
  it('passes a normal frame through', () => {
    expect(frameDelta(1016, 1000)).toBe(16);
  });

  it('caps a long pause (hidden tab, breakpoint) at 100 ms', () => {
    expect(frameDelta(10_000, 1000)).toBe(100);
  });

  it('never goes negative when the browser hands over an older timestamp', () => {
    expect(frameDelta(900, 10_500)).toBe(0);
  });
});

describe('advanceClock (animation time inside the data period)', () => {
  const limits = { startMs: 0, endMs: 100 * DAY };

  it('advances by the speed times the real time elapsed', () => {
    expect(advanceClock(10 * DAY, 500, DAY, limits)).toEqual({ tMs: 10.5 * DAY, wrapped: false });
  });

  it('continues from the start of coverage with the elapsed time left over', () => {
    const coverage = { startMs: DAY, endMs: 101 * DAY };
    expect(advanceClock(100.75 * DAY, 500, DAY, coverage)).toEqual({ tMs: 1.25 * DAY, wrapped: true });
  });

  it('never leaves the data period at the start, whatever it is given', () => {
    expect(advanceClock(-5 * DAY, 0, DAY, limits)).toEqual({ tMs: 0, wrapped: false });
    expect(advanceClock(1 * DAY, -9500, DAY, limits)).toEqual({ tMs: 1 * DAY, wrapped: false });
  });
});
