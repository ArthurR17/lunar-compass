import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEngine } from '../../src/engine/engine';
import type { Ephemeris, SiteData, TimeWindow } from '../../src/engine/types';
import { countdownFromWindows, createWindowCache, findFeaturedMoment, nextStart } from '../../src/app/windowCache';

const H = 3_600_000;
const DAY = 24 * H;

describe('countdownFromWindows (hand-made windows, data ends at 1000)', () => {
  const windows: TimeWindow[] = [
    { startMs: 100, endMs: 200 },
    { startMs: 400, endMs: 1000 }, // still visible when the data ends
  ];

  it('counts down to the set while inside a window', () => {
    expect(countdownFromWindows(windows, 150, 1000)).toEqual({ visible: true, msUntilSet: 50, msUntilRise: null });
  });

  it('counts down to the next rise while between windows', () => {
    expect(countdownFromWindows(windows, 250, 1000)).toEqual({ visible: false, msUntilSet: null, msUntilRise: 150 });
  });

  it('counts down to the first rise before any window', () => {
    expect(countdownFromWindows(windows, 0, 1000)).toEqual({ visible: false, msUntilSet: null, msUntilRise: 100 });
  });

  it('gives no set time when the body is still visible at the end of the data', () => {
    expect(countdownFromWindows(windows, 500, 1000)).toEqual({ visible: true, msUntilSet: null, msUntilRise: null });
  });

  it('gives no rise time when the body never comes back before the data ends', () => {
    const early: TimeWindow[] = [{ startMs: 100, endMs: 200 }];
    expect(countdownFromWindows(early, 300, 1000)).toEqual({ visible: false, msUntilSet: null, msUntilRise: null });
  });

  it('treats the set instant itself as already hidden', () => {
    expect(countdownFromWindows(windows, 200, 1000).visible).toBe(false);
  });

  it('handles a body that is never visible', () => {
    expect(countdownFromWindows([], 300, 1000)).toEqual({ visible: false, msUntilSet: null, msUntilRise: null });
  });
});

describe('nextStart', () => {
  const windows: TimeWindow[] = [
    { startMs: 100, endMs: 200 },
    { startMs: 400, endMs: 600 },
  ];

  it('returns the start of the next window strictly after the given time', () => {
    expect(nextStart(windows, 0)).toBe(100);
    expect(nextStart(windows, 100)).toBe(400);
    expect(nextStart(windows, 150)).toBe(400);
  });

  it('returns null after the last window has started', () => {
    expect(nextStart(windows, 450)).toBeNull();
  });
});

describe('findFeaturedMoment', () => {
  it('picks the first sunrise at which the Earth is already up and stays up for a day', () => {
    const sun: TimeWindow[] = [
      { startMs: 10 * H, endMs: 100 * H }, // Earth hidden at this sunrise
      { startMs: 300 * H, endMs: 500 * H }, // Earth up, but sets 2 h later
      { startMs: 700 * H, endMs: 900 * H }, // Earth up for days
    ];
    const earth: TimeWindow[] = [
      { startMs: 250 * H, endMs: 302 * H },
      { startMs: 650 * H, endMs: 1000 * H },
    ];
    expect(findFeaturedMoment({ sun, earth }, 0)).toBe(700 * H);
  });

  it('ignores sunrises before the requested start', () => {
    const sun: TimeWindow[] = [
      { startMs: 10 * H, endMs: 100 * H },
      { startMs: 700 * H, endMs: 900 * H },
    ];
    const earth: TimeWindow[] = [{ startMs: 0, endMs: 1000 * H }];
    expect(findFeaturedMoment({ sun, earth }, 50 * H)).toBe(700 * H);
  });

  it('returns null when no sunrise qualifies', () => {
    expect(findFeaturedMoment({ sun: [{ startMs: 10 * H, endMs: 20 * H }], earth: [] }, 0)).toBeNull();
  });
});

describe('window cache against the engine (real data)', () => {
  const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
  const sites: SiteData[] = JSON.parse(readFileSync('public/data/sites.json', 'utf8')).sites;
  const engine = createEngine({ ephemeris, sites });
  const cache = createWindowCache(engine);
  const { startMs } = engine.coverage;
  // Engine events are refined to 15 s, and the cache and the engine start their scans at
  // different instants, so two correct answers can differ by up to two refinements.
  const TOLERANCE_MS = 30_000;

  const siteIds = ['im2-mons-mouton', 'shackleton-peak', 'haworth', 'im1-malapert-a'];
  const dates = [startMs + 1.4 * DAY, startMs + 97.3 * DAY, startMs + 301.8 * DAY];

  for (const siteId of siteIds) {
    for (const tMs of dates) {
      for (const body of ['sun', 'earth'] as const) {
        it(`${siteId} ${body} at day ${((tMs - startMs) / DAY).toFixed(1)}: same answer as engine.countdown`, () => {
          const want = engine.countdown(siteId, body, tMs);
          const got = cache.countdown(siteId, body, tMs);
          expect(got.visible).toBe(want.visible);
          for (const key of ['msUntilSet', 'msUntilRise'] as const) {
            if (want[key] === null) expect(got[key]).toBeNull();
            else expect(Math.abs((got[key] as number) - want[key])).toBeLessThan(TOLERANCE_MS);
          }
        });
      }
    }
  }

  it('answers "the Earth never sets" at IM-1 without a set time, like the engine', () => {
    expect(cache.countdown('im1-malapert-a', 'earth', dates[0])).toEqual({ visible: true, msUntilSet: null, msUntilRise: null });
  });

  it('can be warmed one body at a time and then returns the very same windows', () => {
    const warmed = createWindowCache(engine);
    warmed.prepare('cabeus-b-peak', 'sun');
    expect(warmed.has('cabeus-b-peak')).toBe(false);
    warmed.prepare('cabeus-b-peak', 'earth');
    expect(warmed.has('cabeus-b-peak')).toBe(true);
    expect(warmed.get('cabeus-b-peak')).toEqual(cache.get('cabeus-b-peak'));
  });

  it('computes each site only once', () => {
    expect(cache.get('haworth')).toBe(cache.get('haworth'));
  });

  it('finds the featured opening at the IM-2 site: sunrise of 15 Nov 2026 with the Earth in the sky', () => {
    const featured = findFeaturedMoment(cache.get('im2-mons-mouton'), startMs)!;
    expect(new Date(featured).toISOString().slice(0, 13)).toBe('2026-11-15T11');
    const later = engine.skyAt('im2-mons-mouton', featured + 2 * H);
    expect(later.sun.visible).toBe(true);
    expect(later.earth.visible).toBe(true);
  });
});
