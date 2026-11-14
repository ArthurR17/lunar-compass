import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { compareScenarios, createEngine } from '../../src/engine/engine';
import type { Ephemeris, SiteData, TimeWindow } from '../../src/engine/types';
import { createWindowCache } from '../../src/app/windowCache';
import {
  createSiteRegistry,
  decodeLink,
  delayedStart,
  diffRows,
  encodeLink,
  headline,
  missionDays,
  summarizeFromWindows,
} from '../../src/app/scenarios';

const H = 3_600_000;
const DAY = 24 * H;

const fakeSite = (id: string): SiteData => ({
  id,
  name: id.toUpperCase(),
  latDeg: -85,
  lonDeg: 10,
  elevationM: 0,
  horizon: { source: 'flat', approximate: true, azStepDeg: 90, elevDeg: [0, 0, 0, 0] },
});

describe('site registry (the one place the interface looks sites up)', () => {
  it('resolves a catalog site by id', () => {
    const registry = createSiteRegistry([fakeSite('a'), fakeSite('b')]);
    expect(registry.resolve('b')?.name).toBe('B');
  });

  it('returns undefined for an id it does not know', () => {
    expect(createSiteRegistry([fakeSite('a')]).resolve('zzz')).toBeUndefined();
  });

  it('accepts a site added later (a custom point) and lists it after the catalog', () => {
    const registry = createSiteRegistry([fakeSite('a')]);
    registry.add(fakeSite('custom-1'));
    expect(registry.resolve('custom-1')?.id).toBe('custom-1');
    expect(registry.all().map((s) => s.id)).toEqual(['a', 'custom-1']);
  });

  it('replaces a site added again with the same id instead of duplicating it', () => {
    const registry = createSiteRegistry([fakeSite('a')]);
    registry.add(fakeSite('custom-1'));
    registry.add({ ...fakeSite('custom-1'), name: 'Moved' });
    expect(registry.all()).toHaveLength(2);
    expect(registry.resolve('custom-1')?.name).toBe('Moved');
  });
});

describe('missionDays', () => {
  it('maps the three choices to days', () => {
    expect(missionDays('7')).toBe(7);
    expect(missionDays('14')).toBe(14);
    expect(missionDays('cycle')).toBeCloseTo(29.53, 2);
  });
});

describe('summarizeFromWindows (hand-made windows, hours)', () => {
  const sun: TimeWindow[] = [
    { startMs: 10 * H, endMs: 100 * H },
    { startMs: 200 * H, endMs: 400 * H },
  ];
  const earth: TimeWindow[] = [{ startMs: 50 * H, endMs: 250 * H }];

  it('adds up light, Earth time and their overlap inside a 10-day window', () => {
    const s = summarizeFromWindows({ sun, earth }, 0, 10, 1000 * H);
    expect(s.windowHours).toBe(240);
    expect(s.truncated).toBe(false);
    expect(s.sunHours).toBe(130); // 10-100 and 200-240
    expect(s.earthHours).toBe(190); // 50-240
    expect(s.bothHours).toBe(90); // 50-100 and 200-240
    expect(s.longestDarkHours).toBe(100); // 100-200
    expect(s.longestEarthOutageHours).toBe(50); // 0-50
  });

  it('counts only the part of a window that falls after the landing', () => {
    const s = summarizeFromWindows({ sun, earth }, 60 * H, 1, 1000 * H);
    expect(s.sunHours).toBe(24);
    expect(s.earthHours).toBe(24);
    expect(s.longestDarkHours).toBe(0);
  });

  it('shortens the window and says so when the data ends first', () => {
    const s = summarizeFromWindows({ sun, earth }, 900 * H, 10, 1000 * H);
    expect(s.truncated).toBe(true);
    expect(s.windowHours).toBe(100);
    expect(s.sunHours).toBe(0);
    expect(s.longestDarkHours).toBe(100);
  });
});

describe('diffRows', () => {
  const base = { windowHours: 336, truncated: false, sunHours: 336, earthHours: 336, bothHours: 336, longestDarkHours: 0, longestEarthOutageHours: 0 };
  const worse = { ...base, sunHours: 116, earthHours: 327, bothHours: 116, longestDarkHours: 158, longestEarthOutageHours: 9 };

  it('reports B minus A for each row', () => {
    const rows = diffRows(base, worse);
    expect(rows.map((r) => r.key)).toEqual(['sun', 'earth', 'both', 'dark']);
    expect(rows[0]).toMatchObject({ a: 336, b: 116, delta: -220 });
  });

  it('prefers more hours of light, of Earth and of both', () => {
    const rows = diffRows(base, worse);
    expect(rows.slice(0, 3).map((r) => r.better)).toEqual(['a', 'a', 'a']);
    expect(diffRows(worse, base)[0].better).toBe('b');
  });

  it('prefers the shorter longest darkness', () => {
    expect(diffRows(base, worse)[3].better).toBe('a');
    expect(diffRows(worse, base)[3].better).toBe('b');
  });

  it('calls it a tie when the difference is under half an hour', () => {
    expect(diffRows(base, { ...base, sunHours: 336.3 })[0].better).toBe('tie');
  });
});

describe('headline', () => {
  const base = { windowHours: 336, truncated: false, sunHours: 336, earthHours: 336, bothHours: 336, longestDarkHours: 0, longestEarthOutageHours: 0 };

  it('says how much less sunlight B gets', () => {
    expect(headline(diffRows(base, { ...base, sunHours: 116 }), '14')).toBe('B gets 220 h less sunlight than A in the 14 days after landing.');
  });

  it('says how much more sunlight B gets', () => {
    expect(headline(diffRows({ ...base, sunHours: 116 }, base), '7')).toBe('B gets 220 h more sunlight than A in the 7 days after landing.');
  });

  it('falls back to Earth time when sunlight is the same', () => {
    expect(headline(diffRows(base, { ...base, earthHours: 286 }), 'cycle')).toBe(
      'Same sunlight, but B sees the Earth for 50 h less than A in the lunar cycle after landing.',
    );
  });

  it('says so when nothing differs', () => {
    expect(headline(diffRows(base, base), '14')).toBe('A and B get the same sunlight and Earth time in the 14 days after landing.');
  });
});

describe('delayedStart', () => {
  it('adds one day, one week or one lunar cycle', () => {
    expect(delayedStart(0, 'day', 1000 * DAY)).toEqual({ startMs: DAY, pastEnd: false });
    expect(delayedStart(0, 'week', 1000 * DAY)).toEqual({ startMs: 7 * DAY, pastEnd: false });
    expect(delayedStart(0, 'lunarCycle', 1000 * DAY).startMs / DAY).toBeCloseTo(29.53, 2);
  });

  it('stops at the end of the data and reports it', () => {
    expect(delayedStart(998 * DAY, 'week', 1000 * DAY)).toEqual({ startMs: 1000 * DAY, pastEnd: true });
  });
});

describe('scenario links', () => {
  const registry = createSiteRegistry([fakeSite('a'), fakeSite('b')]);
  const t = Date.UTC(2026, 10, 15, 11, 15);

  it('writes a single scenario as site and time', () => {
    expect(encodeLink({ site: fakeSite('a'), tMs: t, compare: null, mission: '14' })).toBe('site=a&t=2026-11-15T11%3A15');
  });

  it('round-trips a comparison with a second site, a delay and a mission length', () => {
    const query = encodeLink({ site: fakeSite('a'), tMs: t, compare: { site: fakeSite('b'), offsetMs: 7 * DAY }, mission: '7' });
    expect(decodeLink(query, registry)).toEqual({ site: registry.resolve('a'), tMs: t, compare: { site: registry.resolve('b'), offsetMs: 7 * DAY }, mission: '7' });
  });

  it('ignores an unknown site and a malformed time', () => {
    expect(decodeLink('site=nope&t=garbage', registry)).toEqual({ site: undefined, tMs: null, compare: null, mission: '14' });
  });

  it('drops the comparison when its site is unknown', () => {
    expect(decodeLink('site=a&vs=nope&dt=60', registry).compare).toBeNull();
  });
});

describe('agreement with the engine on real data', () => {
  const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
  const sites: SiteData[] = JSON.parse(readFileSync('public/data/sites.json', 'utf8')).sites;
  const engine = createEngine({ ephemeris, sites });
  const cache = createWindowCache(engine);
  const t = Date.UTC(2026, 10, 15, 11, 15);
  const pairs: Array<[string, number, string, number, number]> = [
    ['im2-mons-mouton', t, 'nobile-rim-1', t, 14],
    ['im2-mons-mouton', t, 'im2-mons-mouton', t + 7 * DAY, 14],
    ['shackleton-peak', t + 120 * DAY, 'de-gerlache-rim', t + 120 * DAY, 7],
    ['haworth', t + 380 * DAY, 'malapert-massif', t + 380 * DAY, 29.530588853], // runs past the end of the data
  ];

  it.each(pairs)('%s vs %s: same hours as compareScenarios', (idA, tA, idB, tB, days) => {
    const want = compareScenarios(engine, { siteId: idA, startMs: tA }, { siteId: idB, startMs: tB }, days);
    const a = summarizeFromWindows(cache.get(idA), tA, days, engine.coverage.endMs);
    const b = summarizeFromWindows(cache.get(idB), tB, days, engine.coverage.endMs);
    for (const [got, ref] of [[a, want.a], [b, want.b]] as const) {
      expect(got.truncated).toBe(ref.truncated);
      expect(got.windowHours).toBeCloseTo(ref.windowHours, 6);
      for (const key of ['sunHours', 'earthHours', 'bothHours', 'longestDarkHours', 'longestEarthOutageHours'] as const) {
        expect(Math.abs(got[key] - ref[key]), key).toBeLessThan(0.05); // 3 minutes
      }
    }
  });
});
