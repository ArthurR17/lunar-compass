import { describe, expect, it } from 'vitest';
import { compareScenarios, createEngine, delayScenario } from '../../src/engine/engine';
import type { Ephemeris, SiteData } from '../../src/engine/types';

// ---------------------------------------------------------------------------------------
// A hand-made world where every answer can be worked out on paper.
//
// Site at 89 S on the prime meridian. Bodies are placed so far away that parallax vanishes.
//  * Sun: stays over the equator and circles the Moon once every 720 h, moving west.
//    Its sub-longitude is 180 - 0.5*t (t in hours), so from the site its elevation is
//    1 deg * cos(180 - 0.5 t): -1 deg at t=0, 0 rising at t=180 h, +1 deg at t=360 h (due north),
//    0 setting at t=540 h, rising again at t=900 h, setting at t=1260 h.
//  * Earth: stays on the prime meridian, its sub-latitude is 1 + 2*sin(2*pi*t/600), which makes
//    its elevation -2*sin(2*pi*t/600): hidden for 0-300 h, visible 300-600 h, hidden 600-900 h,
//    visible 900-1200 h.
// ---------------------------------------------------------------------------------------
const H = 3_600_000;
const HOURS = 1500;
const FAR = 1e12;

const ephemeris: Ephemeris = {
  t0Ms: 0,
  stepMs: H,
  count: HOURS + 1,
  sunLon: Array.from({ length: HOURS + 1 }, (_, t) => (((180 - 0.5 * t) % 360) + 360) % 360),
  sunLat: Array(HOURS + 1).fill(0),
  sunDistKm: Array(HOURS + 1).fill(FAR),
  earthLon: Array(HOURS + 1).fill(0),
  earthLat: Array.from({ length: HOURS + 1 }, (_, t) => 1 + 2 * Math.sin((2 * Math.PI * t) / 600)),
  earthDistKm: Array(HOURS + 1).fill(FAR),
};

function site(id: string, horizonAtAz: (azDeg: number) => number): SiteData {
  return {
    id,
    name: id,
    latDeg: -89,
    lonDeg: 0,
    elevationM: 0,
    horizon: {
      source: 'synthetic',
      approximate: false,
      azStepDeg: 1,
      elevDeg: Array.from({ length: 360 }, (_, az) => horizonAtAz(az)),
    },
  };
}

const engine = createEngine({
  ephemeris,
  observerHeightM: 0,
  sites: [
    site('flat', () => 0),
    site('raised', () => 0.5),
    site('north-wall', (az) => (az <= 45 || az >= 315 ? 2 : 0)),
    site('pit', () => 10),
  ],
});

const hours = (ms: number | null) => (ms === null ? null : ms / H);
const TWO_MINUTES = 2 / 60;

describe('skyAt', () => {
  it('reports the Sun 1 deg above a flat horizon, due north, at local noon (t = 360 h)', () => {
    const { sun } = engine.skyAt('flat', 360 * H);
    expect(sun.elDeg).toBeCloseTo(1, 4);
    expect(Math.min(sun.azDeg, 360 - sun.azDeg)).toBeCloseTo(0, 3);
    expect(sun.horizonDeg).toBeCloseTo(0, 9);
    expect(sun.marginDeg).toBeCloseTo(1, 4);
    expect(sun.visible).toBe(true);
    expect(sun.visibleFraction).toBe(1);
  });

  it('reports the Sun hidden when it is below the terrain at its own azimuth', () => {
    // same instant, but a 2 deg wall covers the northern directions
    const { sun } = engine.skyAt('north-wall', 360 * H);
    expect(sun.horizonDeg).toBeCloseTo(2, 9);
    expect(sun.marginDeg).toBeCloseTo(-1, 4);
    expect(sun.visible).toBe(false);
    expect(sun.visibleFraction).toBe(0);
  });

  it('looks up the terrain at the azimuth where the body actually is, not at a fixed direction', () => {
    // at t = 220 h the Sun is at azimuth ~70 (outside the wall), 0.34 deg up -> visible
    const { sun } = engine.skyAt('north-wall', 220 * H);
    expect(sun.azDeg).toBeGreaterThan(60);
    expect(sun.azDeg).toBeLessThan(80);
    expect(sun.horizonDeg).toBeCloseTo(0, 9);
    expect(sun.visible).toBe(true);
  });

  it('reports the Earth 2 deg below the horizon at t = 150 h', () => {
    const { earth } = engine.skyAt('flat', 150 * H);
    expect(earth.elDeg).toBeCloseTo(-2, 3);
    expect(earth.visible).toBe(false);
  });

  it('rejects an unknown site id', () => {
    expect(() => engine.skyAt('nowhere', 0)).toThrow(/nowhere/);
  });

  it('rejects a time outside the ephemeris', () => {
    expect(() => engine.skyAt('flat', -1)).toThrow(RangeError);
  });
});

describe('nextEvent', () => {
  it('finds the next sunset (t = 540 h) when asked during the day', () => {
    expect(hours(engine.nextEvent('flat', 'sun', 200 * H, 'set'))).toBeCloseTo(540, 1);
  });

  it('finds the next sunrise (t = 180 h) when asked during the night', () => {
    expect(hours(engine.nextEvent('flat', 'sun', 0, 'rise'))).toBeCloseTo(180, 1);
  });

  it('skips to the following sunrise (t = 900 h) when asked during the day', () => {
    expect(hours(engine.nextEvent('flat', 'sun', 200 * H, 'rise'))).toBeCloseTo(900, 1);
  });

  it('is accurate to within two minutes', () => {
    const t = hours(engine.nextEvent('flat', 'sun', 200 * H, 'set'))!;
    expect(Math.abs(t - 540)).toBeLessThan(TWO_MINUTES);
  });

  it('accounts for terrain: a 0.5 deg horizon delays sunrise to 240 h and advances sunset to 480 h', () => {
    // 1 deg * cos(x) = 0.5 deg  ->  x = 60 deg  ->  120 h either side of noon (360 h)
    expect(hours(engine.nextEvent('raised', 'sun', 0, 'rise'))).toBeCloseTo(240, 1);
    expect(hours(engine.nextEvent('raised', 'sun', 300 * H, 'set'))).toBeCloseTo(480, 1);
  });

  it('finds Earthrise (300 h) and Earthset (600 h)', () => {
    expect(hours(engine.nextEvent('flat', 'earth', 0, 'rise'))).toBeCloseTo(300, 1);
    expect(hours(engine.nextEvent('flat', 'earth', 350 * H, 'set'))).toBeCloseTo(600, 1);
  });

  it('returns null when the event does not happen before the data ends', () => {
    expect(engine.nextEvent('pit', 'sun', 0, 'rise')).toBeNull();
    expect(engine.nextEvent('flat', 'sun', 1300 * H, 'set')).toBeNull();
  });
});

describe('countdown', () => {
  it('while the Sun is up, counts down to sunset', () => {
    const c = engine.countdown('flat', 'sun', 300 * H);
    expect(c.visible).toBe(true);
    expect(hours(c.msUntilSet)).toBeCloseTo(240, 1);
    expect(c.msUntilRise).toBeNull();
  });

  it('while the Sun is down, counts down to sunrise', () => {
    const c = engine.countdown('flat', 'sun', 100 * H);
    expect(c.visible).toBe(false);
    expect(c.msUntilSet).toBeNull();
    expect(hours(c.msUntilRise)).toBeCloseTo(80, 1);
  });

  it('counts down to Earthset while the Earth is visible', () => {
    const c = engine.countdown('flat', 'earth', 450 * H);
    expect(c.visible).toBe(true);
    expect(hours(c.msUntilSet)).toBeCloseTo(150, 1);
  });

  it('gives no countdown for a site that never sees the Sun within the data', () => {
    const c = engine.countdown('pit', 'sun', 100 * H);
    expect(c).toEqual({ visible: false, msUntilSet: null, msUntilRise: null });
  });
});

describe('windows', () => {
  const asHours = (ws: { startMs: number; endMs: number }[]) => ws.map((w) => [w.startMs / H, w.endMs / H]);

  it('lists every sunlit interval in a range', () => {
    const ws = asHours(engine.windows('flat', 'sun', 0, 1440 * H));
    expect(ws).toHaveLength(2);
    expect(ws[0][0]).toBeCloseTo(180, 1);
    expect(ws[0][1]).toBeCloseTo(540, 1);
    expect(ws[1][0]).toBeCloseTo(900, 1);
    expect(ws[1][1]).toBeCloseTo(1260, 1);
  });

  it('clips intervals to the requested range', () => {
    const ws = asHours(engine.windows('flat', 'sun', 300 * H, 1000 * H));
    expect(ws).toHaveLength(2);
    expect(ws[0][0]).toBe(300);
    expect(ws[0][1]).toBeCloseTo(540, 1);
    expect(ws[1][0]).toBeCloseTo(900, 1);
    expect(ws[1][1]).toBe(1000);
  });

  it('lists Earth visibility intervals', () => {
    const ws = asHours(engine.windows('flat', 'earth', 0, 1400 * H));
    expect(ws).toHaveLength(2);
    expect(ws[0][0]).toBeCloseTo(300, 1);
    expect(ws[0][1]).toBeCloseTo(600, 1);
    expect(ws[1][0]).toBeCloseTo(900, 1);
    expect(ws[1][1]).toBeCloseTo(1200, 1);
  });

  it('returns nothing for a body that never clears the terrain', () => {
    expect(engine.windows('pit', 'sun', 0, 1440 * H)).toEqual([]);
  });

  it('splits the day in two where a wall hides the Sun around noon', () => {
    // The wall is 2 deg high for azimuths 315..45 and ramps down to 0 one degree further out.
    // The Sun (0.70 deg up there) is covered where the ramp is above it: azimuth 45.65,
    // i.e. t = (180 - 45.65) / 0.5 = 268.7 h, and symmetrically uncovered at 451.3 h.
    const ws = asHours(engine.windows('north-wall', 'sun', 0, 720 * H));
    expect(ws).toHaveLength(2);
    expect(ws[0][0]).toBeCloseTo(180, 1);
    expect(ws[0][1]).toBeCloseTo(268.7, 0);
    expect(ws[1][0]).toBeCloseTo(451.3, 0);
    expect(ws[1][1]).toBeCloseTo(540, 1);
  });
});

describe('timeline', () => {
  it('samples both bodies at a fixed step, including both ends', () => {
    const tl = engine.timeline('flat', 0, 720 * H, 180 * H);
    expect(tl.tMs.map((t) => t / H)).toEqual([0, 180, 360, 540, 720]);
    expect(tl.sunMarginDeg[0]).toBeCloseTo(-1, 4);
    expect(tl.sunMarginDeg[2]).toBeCloseTo(1, 4);
    expect(tl.earthMarginDeg[1]).toBeCloseTo(-2 * Math.sin((2 * Math.PI * 180) / 600), 3);
    expect(tl.earthMarginDeg).toHaveLength(5);
  });
});

describe('summarize', () => {
  it('adds up light, Earth visibility and their overlap over a 30-day window', () => {
    const s = engine.summarize('flat', 0, 30);
    expect(s.windowHours).toBe(720);
    expect(s.truncated).toBe(false);
    expect(s.sunHours).toBeCloseTo(360, 0); // 180 h - 540 h
    expect(s.earthHours).toBeCloseTo(300, 0); // 300 h - 600 h
    expect(s.bothHours).toBeCloseTo(240, 0); // 300 h - 540 h
    expect(s.longestDarkHours).toBeCloseTo(180, 0); // 0-180 h or 540-720 h
    expect(s.longestEarthOutageHours).toBeCloseTo(300, 0); // 0-300 h
    expect(s.maxSunElevationDeg).toBeCloseTo(1, 2);
  });

  it('reports zero light and a window-long night for a site that never sees the Sun', () => {
    const s = engine.summarize('pit', 0, 30);
    expect(s.sunHours).toBe(0);
    expect(s.bothHours).toBe(0);
    expect(s.longestDarkHours).toBe(720);
  });

  it('shortens the window and says so when the data ends first', () => {
    const s = engine.summarize('flat', 1200 * H, 30);
    expect(s.truncated).toBe(true);
    expect(s.windowHours).toBe(300);
    expect(s.sunHours).toBeCloseTo(60, 0); // 1200 h - 1260 h
  });
});

describe('compareScenarios', () => {
  it('reports B minus A for two dates at the same site', () => {
    // 15-day windows: A = 0-360 h (light 180-360 = 180 h), B = 180-540 h (light all 360 h)
    const r = compareScenarios(engine, { siteId: 'flat', startMs: 0 }, { siteId: 'flat', startMs: 180 * H }, 15);
    expect(r.a.sunHours).toBeCloseTo(180, 0);
    expect(r.b.sunHours).toBeCloseTo(360, 0);
    expect(r.delta.sunHours).toBeCloseTo(180, 0);
    // Earth: A sees it 300-360 h (60 h); B sees it 300-540 h (240 h)
    expect(r.delta.earthHours).toBeCloseTo(180, 0);
  });

  it('reports B minus A for two sites on the same date', () => {
    const r = compareScenarios(engine, { siteId: 'flat', startMs: 0 }, { siteId: 'raised', startMs: 0 }, 30);
    expect(r.delta.sunHours).toBeCloseTo(-120, 0); // 240 h of light instead of 360 h
    expect(r.delta.longestDarkHours).toBeCloseTo(60, 0); // 240 h instead of 180 h
  });
});

describe('delayScenario', () => {
  const start = { siteId: 'flat', startMs: 100 * H };

  it('moves the date one day later and keeps the site', () => {
    expect(delayScenario(start, 'day')).toEqual({ siteId: 'flat', startMs: 124 * H });
  });

  it('moves the date one week later', () => {
    expect(delayScenario(start, 'week').startMs).toBe(268 * H);
  });

  it('does not modify the original scenario', () => {
    delayScenario(start, 'week');
    expect(start.startMs).toBe(100 * H);
  });
});
