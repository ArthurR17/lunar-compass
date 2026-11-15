import { describe, expect, it } from 'vitest';
import { advanceClock, frameDelta } from '../../src/app/clock';

const DAY = 86_400_000;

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
    expect(advanceClock(10 * DAY, 500, DAY, limits)).toEqual({ tMs: 10.5 * DAY, ended: false });
  });

  it('stops exactly at the end of the data and reports it', () => {
    expect(advanceClock(99.9 * DAY, 500, DAY, limits)).toEqual({ tMs: 100 * DAY, ended: true });
  });

  it('never leaves the data period at the start, whatever it is given', () => {
    expect(advanceClock(-5 * DAY, 0, DAY, limits)).toEqual({ tMs: 0, ended: false });
    expect(advanceClock(1 * DAY, -9500, DAY, limits)).toEqual({ tMs: 1 * DAY, ended: false });
  });
});
