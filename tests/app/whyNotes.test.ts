import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEngine } from '../../src/engine/engine';
import type { Ephemeris, SiteData, TimeWindow } from '../../src/engine/types';
import { createWindowCache, findFeaturedMoment } from '../../src/app/windowCache';
import { comparisonSummary, delayOffset } from '../../src/app/scenarios';
import { angularDistanceDeg } from '../../src/app/globe';
import { readWhyNotes, WHY_NOTES, writeWhyNotes } from '../../src/app/whyNotes';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
    data,
  };
}

describe('Why? notes preference', () => {
  it('starts off (Planner) when nothing is saved', () => {
    expect(readWhyNotes(memoryStorage())).toBe(false);
  });

  it('remembers the choice', () => {
    const storage = memoryStorage();
    writeWhyNotes(storage, true);
    expect(readWhyNotes(storage)).toBe(true);
    writeWhyNotes(storage, false);
    expect(readWhyNotes(storage)).toBe(false);
  });

  it('falls back to off when storage is unavailable or holds something else', () => {
    expect(readWhyNotes(null)).toBe(false);
    expect(readWhyNotes(memoryStorage({ 'lunar-compass.why-notes': 'maybe' }))).toBe(false);
    expect(() => writeWhyNotes(null, true)).not.toThrow();
  });
});

describe('Why? notes say what the engine says', () => {
  const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
  const sites: SiteData[] = JSON.parse(readFileSync('public/data/sites.json', 'utf8')).sites;
  const engine = createEngine({ ephemeris, sites });
  const cache = createWindowCache(engine);
  const { startMs, endMs } = engine.coverage;
  const text = WHY_NOTES.map((note) => note.text).join(' ');

  it('has three notes', () => {
    expect(WHY_NOTES.map((n) => n.key)).toEqual(['low-sun', 'lunar-day', 'small-changes']);
  });

  it('gives the highest Sun of the 7 sites south of 83 S as 2.8 to 7.9 degrees', () => {
    const polar = sites.filter((s) => s.latDeg < -83);
    expect(polar).toHaveLength(7);
    const highest = polar.map((s) => {
      let max = -90;
      for (let t = startMs; t <= endMs; t += 3_600_000) max = Math.max(max, engine.skyAt(s.id, t).sun.elDeg);
      return max;
    });
    expect(Math.min(...highest).toFixed(1)).toBe('2.8');
    expect(Math.max(...highest).toFixed(1)).toBe('7.9');
    expect(text).toContain('2.8°–7.9°');
  });

  it('gives the longest darkness of the 8 sites as 16.7 to 27.5 days', () => {
    const longestGapDays = (ws: TimeWindow[]) => {
      let longest = 0;
      let cursor = startMs;
      for (const w of ws) {
        longest = Math.max(longest, w.startMs - cursor);
        cursor = w.endMs;
      }
      return Math.max(longest, endMs - cursor) / 86_400_000;
    };
    const gaps = sites.map((s) => longestGapDays(cache.get(s.id).sun));
    expect(Math.min(...gaps).toFixed(1)).toBe('16.7');
    expect(Math.max(...gaps).toFixed(1)).toBe('27.5');
    expect(text).toContain('16.7 to 27.5 days');
  });

  it('gives 25 km, 336 h against 116 h, and 336 h to 198 h after a week, from the IM-2 sunrise of 15 Nov 2026', () => {
    const im2 = sites.find((s) => s.id === 'im2-mons-mouton')!;
    const nobile = sites.find((s) => s.id === 'nobile-rim-1')!;
    expect(Math.round((angularDistanceDeg(im2.latDeg, im2.lonDeg, nobile.latDeg, nobile.lonDeg) * Math.PI) / 180 * 1737.4)).toBe(25);
    const landing = findFeaturedMoment(cache.get('im2-mons-mouton'), startMs)!;
    expect(new Date(landing).toISOString().slice(0, 10)).toBe('2026-11-15');
    const pair = comparisonSummary(cache.get(im2.id), cache.get(nobile.id), landing, 0, '14', endMs);
    expect(Math.round(pair.a.sunHours)).toBe(336);
    expect(Math.round(pair.b.sunHours)).toBe(116);
    const delayed = comparisonSummary(cache.get(im2.id), cache.get(im2.id), landing, delayOffset(landing, 'week'), '14', endMs);
    expect(Math.round(delayed.b.sunHours)).toBe(198);
    expect(text).toContain('25 km');
    expect(text).toContain('336 h of sunlight and the other 116 h');
    expect(text).toContain('from 336 h to 198 h');
  });
});
