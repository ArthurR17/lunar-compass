import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEngine } from '../../src/engine/engine';
import type { Ephemeris, SiteData, TimeWindow } from '../../src/engine/types';
import { formatCoordinate, parseCoordinate } from '../../src/app/format';
import { setLanguage } from '../../src/app/i18n';
import { buildReport, serializeReport, type ReportSnapshot } from '../../src/app/report';
import { compassElevationMax, fitVerticalScale } from '../../src/app/projection';
import { coordinateLabel } from '../../src/app/siteLabels';
import { UTC } from '../../src/app/timeZone';
import {
  CUSTOM_POINT_STORAGE_KEY,
  CUSTOM_SITE_ID,
  clearCustomPoint,
  hasTerrainCoverage,
  makeCustomSite,
  readCustomPoint,
  writeCustomPoint,
} from '../../src/app/customSite';
import { createWindowCache } from '../../src/app/windowCache';
import {
  comparisonSummary,
  comparisonTimes,
  createSiteRegistry,
  formatElapsed,
  summarizeFromWindows,
} from '../../src/app/scenarios';

const H = 3_600_000;
const DAY = 24 * H;

describe('formatCoordinate (one place for N/S and E/W)', () => {
  it('writes southern latitudes with S and eastern longitudes with E', () => {
    expect(formatCoordinate(-84.78, 29.13)).toBe('84.78° S, 29.13° E');
  });

  it('writes northern latitudes with N', () => {
    expect(formatCoordinate(0.674, 23.473)).toBe('0.67° N, 23.47° E');
  });

  it('writes longitudes past 180 as west', () => {
    expect(formatCoordinate(-88.5, 293.3)).toBe('88.50° S, 66.70° W');
  });

  it('accepts negative longitudes as west', () => {
    expect(formatCoordinate(26.13, -3.63)).toBe('26.13° N, 3.63° W');
  });
});

describe('parseCoordinate (what the user types)', () => {
  it('reads signed numbers, longitude as 0-360 east', () => {
    expect(parseCoordinate('-85.2', '31.5')).toEqual({ latDeg: -85.2, lonDeg: 31.5 });
    expect(parseCoordinate('0.674', '-20')).toEqual({ latDeg: 0.674, lonDeg: 340 });
  });

  it('reads hemisphere letters, degree signs and decimal commas', () => {
    expect(parseCoordinate('85.2 S', '20 W')).toEqual({ latDeg: -85.2, lonDeg: 340 });
    expect(parseCoordinate('85,2° s', '293.3° E')).toEqual({ latDeg: -85.2, lonDeg: 293.3 });
    expect(parseCoordinate(' 10 N ', '0')).toEqual({ latDeg: 10, lonDeg: 0 });
  });

  it('rejects a latitude beyond the poles and says what is accepted', () => {
    expect(parseCoordinate('95', '10')).toEqual({ error: 'Enter a latitude between 90° S and 90° N, for example -85.2 or 85.2 S.', field: 'lat' });
  });

  it('rejects text that is not a number, and the wrong hemisphere letter', () => {
    expect(parseCoordinate('south pole', '10')).toHaveProperty('error');
    expect(parseCoordinate('85 E', '10')).toHaveProperty('error');
    expect(parseCoordinate('', '')).toHaveProperty('error');
  });

  it('rejects a longitude outside -180..360 and says what is accepted', () => {
    expect(parseCoordinate('-85', '400')).toEqual({ error: 'Enter a longitude between 180° W and 360° E, for example 31.5, -20 or 20 W.', field: 'lon' });
    expect(parseCoordinate('-85', '10 N')).toHaveProperty('error');
  });
});

describe('fitVerticalScale (keep a high Sun inside the window)', () => {
  it('keeps the wanted enlargement while everything fits', () => {
    expect(fitVerticalScale(3, 6, 300, 10)).toBe(3); // 6 deg * 10 px * 3 = 180 px of 300
  });

  it('reduces the enlargement just enough for the highest body to fit', () => {
    expect(fitVerticalScale(3, 30, 300, 10)).toBe(1);
  });

  it('compresses heights below true scale for a body near the zenith', () => {
    expect(fitVerticalScale(3, 80, 240, 10)).toBeCloseTo(0.3, 9);
  });

  it('ignores bodies below the level line', () => {
    expect(fitVerticalScale(3, -4, 300, 10)).toBe(3);
  });
});

describe('compassElevationMax', () => {
  it('keeps the narrow polar band while both bodies stay low', () => {
    expect(compassElevationMax(11.4)).toBe(18);
  });

  it('opens up to the zenith when a body climbs high', () => {
    expect(compassElevationMax(63)).toBe(90);
  });
});

describe('custom point', () => {
  it('is a site with a level horizon, marked approximate, named after its coordinates', () => {
    const site = makeCustomSite(0.674, 23.473);
    expect(site.id).toBe(CUSTOM_SITE_ID);
    expect(site.kind).toBe('custom');
    expect(site.name).toBe('Custom point 0.67° N, 23.47° E');
    expect(site.horizon.approximate).toBe(true);
    expect(site.horizon.source).toBe('geometric');
    expect(new Set(site.horizon.elevDeg)).toEqual(new Set([0]));
    expect(site.elevationM).toBe(0);
  });

  it('stores longitude as 0-360 east like the catalog', () => {
    expect(makeCustomSite(-80, -20).lonDeg).toBe(340);
  });

  it('carries a computed terrain horizon when one is given', () => {
    const site = makeCustomSite(-86.2, 12.4, { elevDeg: [1, 2, 3, 4], azStepDeg: 90, elevationM: 1234 });
    expect(site.horizon).toEqual({ source: 'reduced-terrain', approximate: true, azStepDeg: 90, elevDeg: [1, 2, 3, 4] });
    expect(site.elevationM).toBe(1234);
  });

  it('is labelled by how much it knows about the terrain', () => {
    expect(coordinateLabel(makeCustomSite(0.674, 23.473))).toBe('Geometric only: terrain not considered');
    expect(coordinateLabel(makeCustomSite(-86.2, 12.4, { elevDeg: [0], azStepDeg: 360, elevationM: 0 }))).toBe('Reduced terrain model (240 m)');
  });

  it('has terrain coverage only inside the south polar cap', () => {
    expect(hasTerrainCoverage(-86.2)).toBe(true);
    expect(hasTerrainCoverage(-75)).toBe(true);
    expect(hasTerrainCoverage(-74.9)).toBe(false);
    expect(hasTerrainCoverage(0.67)).toBe(false);
  });
});

describe('comparison with a fixed landing', () => {
  it('derives both landings and the elapsed time from the landing, the delay and the time shown', () => {
    expect(comparisonTimes(100 * H, 7 * DAY, 130 * H, 1000 * DAY)).toEqual({
      landingA: 100 * H,
      landingB: 100 * H + 7 * DAY,
      bPastEnd: false,
      elapsedMs: 30 * H,
      viewB: 130 * H + 7 * DAY,
    });
  });

  it('holds B at the end of the data when the delay runs past it', () => {
    const t = comparisonTimes(998 * DAY, 7 * DAY, 999 * DAY, 1000 * DAY);
    expect(t.landingB).toBe(1000 * DAY);
    expect(t.bPastEnd).toBe(true);
    expect(t.viewB).toBe(1000 * DAY);
  });

  it('writes the elapsed time as T plus or minus', () => {
    expect(formatElapsed(2 * DAY + 3 * H + 10 * 60_000)).toBe('T+2d 03h 10m');
    expect(formatElapsed(0)).toBe('T+0m');
    expect(formatElapsed(-5 * H)).toBe('T−5h 00m');
  });

  const sun: TimeWindow[] = [{ startMs: 10 * H, endMs: 100 * H }, { startMs: 200 * H, endMs: 400 * H }];
  const earth: TimeWindow[] = [{ startMs: 50 * H, endMs: 250 * H }];

  it('counts each scenario from its own landing', () => {
    const r = comparisonSummary({ sun, earth }, { sun, earth }, 0, 60 * H, '7', 1000 * DAY);
    expect(r.a).toEqual(summarizeFromWindows({ sun, earth }, 0, 7, 1000 * DAY));
    expect(r.b).toEqual(summarizeFromWindows({ sun, earth }, 60 * H, 7, 1000 * DAY));
    expect(r.rows[0].delta).toBe(r.b.sunHours - r.a.sunHours);
    expect(r.headline).toMatch(/sunlight/);
  });

  it('takes no clock at all: there is nothing for the animation to change', () => {
    // The table can only depend on landing, delay and mission length because those are its only inputs.
    expect(comparisonSummary.length).toBe(6);
  });
});

describe('coordinates in Portuguese', () => {
  it('uses decimal commas and L/O for east and west', () => {
    // The language switch also sets <html lang>; give it a minimal page in the test runner.
    vi.stubGlobal('document', { documentElement: {} });
    setLanguage('pt-BR');
    try {
      expect(formatCoordinate(-88.5, 293.3)).toBe('88,50° S, 66,70° O');
      expect(formatCoordinate(-84.78, 29.13)).toBe('84,78° S, 29,13° L');
    } finally {
      setLanguage('en');
      vi.unstubAllGlobals();
    }
  });

  it('accepts L and O typed for east and west', () => {
    expect(parseCoordinate('85.2 S', '20 O')).toEqual({ latDeg: -85.2, lonDeg: 340 });
    expect(parseCoordinate('85.2 S', '20 L')).toEqual({ latDeg: -85.2, lonDeg: 20 });
  });
});

describe('report with a custom point and a fixed landing', () => {
  const H = 3_600_000;
  const landing = Date.UTC(2026, 10, 15, 11, 15);
  const shown = landing + 30 * H;
  const body = { azDeg: 43, elDeg: 3, rangeKm: 400_000, horizonDeg: 0, marginDeg: 3, visible: true, visibleFraction: 1, angularRadiusDeg: 0.9 };
  const custom = makeCustomSite(0.67416, 23.47314);
  const windows = { sun: [{ startMs: landing - 10 * H, endMs: landing + 20 * H }], earth: [{ startMs: landing, endMs: landing + 400 * H }] };
  const scene = (key: 'A' | 'B'): ReportSnapshot['scenarios'][number] => ({
    key, site: custom, sky: { tMs: shown, sun: body, earth: body }, requestedAtMs: shown, aim: { azDeg: 0, elDeg: 0 }, windows,
    coordinates: formatCoordinate(custom.latDeg, custom.lonDeg), terrainNote: coordinateLabel(custom), landingMs: landing,
  });
  const snapshot: ReportSnapshot = {
    scenarios: [scene('A'), scene('B')], coverage: { startMs: landing - 100 * H, endMs: landing + 1000 * H },
    zone: UTC, mission: '7', horizontalFovDeg: 120, verticalFovDeg: 40, exaggeration: 3,
  };

  it('lists the coordinates with N/S and E/W and says the point is geometric only', () => {
    const data = JSON.parse(serializeReport(buildReport(snapshot, { title: '', includeComparison: false, mission: '7', sections: [] }), 'json').content);
    expect(data.sections.context[0]).toMatchObject({
      coordinates: '0.67° N, 23.47° E',
      coordinateMeaning: 'Geometric only: terrain not considered',
    });
  });

  it('counts the mission from the fixed landing, not from the time shown', () => {
    const data = JSON.parse(serializeReport(buildReport(snapshot, { title: '', includeComparison: true, mission: '7', sections: ['planning'] }), 'json').content);
    expect(data.sections.planning[0]).toMatchObject({ startUtc: new Date(landing).toISOString(), sunlightHours: 20, earthVisibleHours: 168 });
  });

  it('exports observation and fixed landing separately even without the planning section', () => {
    const data = JSON.parse(serializeReport(buildReport(snapshot, { title: '', includeComparison: true, mission: '7', sections: [] }), 'json').content);
    expect(data.sections.context).toHaveLength(2);
    expect(data.sections.context[0]).toMatchObject({
      evaluatedAtUtc: new Date(shown).toISOString(),
      landingAtUtc: new Date(landing).toISOString(),
    });
  });
});

describe('window cache with changing sites', () => {
  const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
  const sites: SiteData[] = JSON.parse(readFileSync('public/data/sites.json', 'utf8')).sites;

  it('forgets a site so that it is computed again after its horizon changes', () => {
    let engine = createEngine({ ephemeris, sites: [...sites, makeCustomSite(-86.7, 336.3)] });
    const cache = createWindowCache({ coverage: engine.coverage, windows: (...args) => engine.windows(...args) });
    const flat = cache.get(CUSTOM_SITE_ID);
    // Same spot as Haworth, now with Haworth's real horizon: the windows must change.
    const haworth = sites.find((s) => s.id === 'haworth')!;
    engine = createEngine({ ephemeris, sites: [...sites, makeCustomSite(-86.7, 336.3, { elevDeg: haworth.horizon.elevDeg, azStepDeg: haworth.horizon.azStepDeg, elevationM: haworth.elevationM })] });
    expect(cache.get(CUSTOM_SITE_ID)).toBe(flat); // still remembered
    cache.forget(CUSTOM_SITE_ID);
    expect(cache.has(CUSTOM_SITE_ID)).toBe(false);
    const real = cache.get(CUSTOM_SITE_ID);
    expect(real).not.toBe(flat);
    const hours = (ws: TimeWindow[]) => ws.reduce((a, w) => a + w.endMs - w.startMs, 0) / H;
    expect(hours(flat.sun)).toBeGreaterThan(hours(real.sun) + 500); // terrain hides the Sun a lot at Haworth
    expect(real.sun).toEqual(createWindowCache(createEngine({ ephemeris, sites })).get('haworth').sun);
  });
});

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe('custom point persistence', () => {
  it('returns null when storage is empty, disabled, malformed or out of bounds', () => {
    expect(readCustomPoint(null)).toBeNull();
    expect(readCustomPoint(memoryStorage())).toBeNull();
    expect(readCustomPoint(memoryStorage({ [CUSTOM_POINT_STORAGE_KEY]: 'not-json' }))).toBeNull();
    expect(readCustomPoint(memoryStorage({ [CUSTOM_POINT_STORAGE_KEY]: JSON.stringify({ latDeg: -95, lonDeg: 10, selected: true }) }))).toBeNull();
    expect(readCustomPoint(memoryStorage({ [CUSTOM_POINT_STORAGE_KEY]: JSON.stringify({ latDeg: -86.7, lonDeg: Number.NaN, selected: true }) }))).toBeNull();
    const throwing = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
      removeItem: () => { throw new Error('blocked'); },
    };
    expect(readCustomPoint(throwing)).toBeNull();
    expect(() => writeCustomPoint(throwing, { latDeg: -86.7, lonDeg: 336.3, selected: true })).not.toThrow();
    expect(() => clearCustomPoint(throwing)).not.toThrow();
  });

  it('round-trips a saved custom point, normalizes west longitudes and clears cleanly', () => {
    const store = memoryStorage();
    writeCustomPoint(store, { latDeg: -86.7, lonDeg: -23.7, selected: true });
    expect(readCustomPoint(store)).toEqual({ latDeg: -86.7, lonDeg: 336.3, selected: true });

    writeCustomPoint(store, { latDeg: 0.674, lonDeg: 23.473, selected: false });
    expect(readCustomPoint(store)).toEqual({ latDeg: 0.674, lonDeg: 23.473, selected: false });

    clearCustomPoint(store);
    expect(readCustomPoint(store)).toBeNull();
  });
});
