import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createEngine, delayScenario } from '../../src/engine/engine';
import type { Ephemeris, SiteData } from '../../src/engine/types';

// The files the browser will load, exactly as shipped.
const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
const sites: SiteData[] = JSON.parse(readFileSync('public/data/sites.json', 'utf8')).sites;
const engine = createEngine({ ephemeris, sites });
const DAY = 86_400_000;
const { startMs, endMs } = engine.coverage;

function sunElevationRange(siteId: string) {
  let min = 90;
  let max = -90;
  for (let t = startMs; t <= endMs; t += 2 * 3_600_000) {
    const el = engine.skyAt(siteId, t).sun.elDeg;
    min = Math.min(min, el);
    max = Math.max(max, el);
  }
  return { min, max };
}

describe('shipped data', () => {
  it('covers at least 13 months from 14 Nov 2026', () => {
    expect(startMs).toBe(Date.UTC(2026, 10, 14));
    expect((endMs - startMs) / DAY).toBeGreaterThan(395);
  });

  it('has 6 to 8 sites, each with a verified coordinate source and a real-terrain horizon', () => {
    expect(sites.length).toBeGreaterThanOrEqual(6);
    expect(sites.length).toBeLessThanOrEqual(8);
    for (const s of sites) {
      expect(s.coordStatus, s.id).toBe('verified');
      expect(s.sourceUrl, s.id).toMatch(/^https:\/\//);
      expect(s.horizon.source, s.id).toBe('LOLA');
      expect(s.horizon.approximate, s.id).toBe(false);
      expect(s.horizon.elevDeg.length * s.horizon.azStepDeg, s.id).toBe(360);
      expect(s.horizon.elevDeg.every((v) => Number.isFinite(v) && v > -10 && v < 45), s.id).toBe(true);
    }
  });

  it('stays under the 10 MB budget for everything the browser downloads from public/data', () => {
    const total = readdirSync('public/data').reduce((sum, f) => sum + statSync(`public/data/${f}`).size, 0);
    expect(total).toBeLessThan(10 * 1024 * 1024);
  });
});

describe('physics sanity on the real sites', () => {
  it('never lifts the Sun more than "a few degrees" at 88.8 S (latitude gap 1.2 deg + lunar tilt 1.54 deg)', () => {
    const { max, min } = sunElevationRange('shackleton-peak');
    expect(max).toBeGreaterThan(2.5);
    expect(max).toBeLessThan(2.9);
    expect(min).toBeLessThan(-2.5);
  });

  it('lifts the Sun to about 11.4 deg at most at 80.13 S (9.87 + 1.54)', () => {
    const { max } = sunElevationRange('im1-malapert-a');
    expect(max).toBeGreaterThan(11.0);
    expect(max).toBeLessThan(11.7);
  });

  it('keeps the Earth hovering near north from a near-side site, wobbling with libration but never circling', () => {
    // IM-1 is at 80.13 S, 1.44 E: Earth's mean elevation is ~9.9 deg; libration moves it by up to ~8 deg
    let minEl = 90;
    let maxEl = -90;
    let maxOffNorth = 0;
    for (let t = startMs; t <= endMs; t += 6 * 3_600_000) {
      const { earth } = engine.skyAt('im1-malapert-a', t);
      minEl = Math.min(minEl, earth.elDeg);
      maxEl = Math.max(maxEl, earth.elDeg);
      maxOffNorth = Math.max(maxOffNorth, Math.min(earth.azDeg, 360 - earth.azDeg));
    }
    expect(minEl).toBeGreaterThan(1);
    expect(maxEl).toBeLessThan(19);
    expect(maxEl - minEl).toBeGreaterThan(8);
    expect(maxOffNorth).toBeLessThan(12);
  });

  it('gives the Earth a disc about 1.9 deg across and the Sun about 0.53 deg', () => {
    const sky = engine.skyAt('haworth', startMs + 100 * DAY);
    expect(sky.earth.angularRadiusDeg * 2).toBeGreaterThan(1.75);
    expect(sky.earth.angularRadiusDeg * 2).toBeLessThan(2.05);
    expect(sky.sun.angularRadiusDeg * 2).toBeGreaterThan(0.52);
    expect(sky.sun.angularRadiusDeg * 2).toBeLessThan(0.55);
  });
});

describe('events on the real sites', () => {
  it.each(sites.map((s) => s.id))('%s: at the reported sunset the Sun center is on the terrain line', (id) => {
    let t = startMs;
    let checked = 0;
    for (let i = 0; i < 3; i++) {
      const set = engine.nextEvent(id, 'sun', t, 'set');
      if (set === null) break;
      expect(Math.abs(engine.skyAt(id, set).sun.marginDeg)).toBeLessThan(0.02);
      expect(engine.skyAt(id, set - 60_000).sun.visible).toBe(true);
      expect(engine.skyAt(id, set + 60_000).sun.visible).toBe(false);
      checked++;
      t = set + 3_600_000;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('countdown and windows agree with each other', () => {
    const t = startMs + 40 * DAY;
    for (const s of sites) {
      const c = engine.countdown(s.id, 'earth', t);
      const ws = engine.windows(s.id, 'earth', t, Math.min(t + 60 * DAY, endMs));
      if (c.visible && c.msUntilSet !== null && c.msUntilSet < 60 * DAY) {
        expect(ws[0].startMs).toBe(t);
        expect(Math.abs(ws[0].endMs - (t + c.msUntilSet))).toBeLessThan(60_000);
      }
      if (!c.visible && c.msUntilRise !== null && c.msUntilRise < 60 * DAY) {
        expect(Math.abs(ws[0].startMs - (t + c.msUntilRise))).toBeLessThan(60_000);
      }
    }
  });
});

describe('delayScenario on real data', () => {
  it('one lunar cycle later the Sun is back in almost the same compass direction', () => {
    const a = { siteId: 'im1-malapert-a', startMs: startMs + 20 * DAY };
    const b = delayScenario(a, 'lunarCycle');
    expect((b.startMs - a.startMs) / DAY).toBeCloseTo(29.53, 2);
    const azA = engine.skyAt(a.siteId, a.startMs).sun.azDeg;
    const azB = engine.skyAt(b.siteId, b.startMs).sun.azDeg;
    expect(Math.abs(((azB - azA + 540) % 360) - 180)).toBeLessThan(6);
  });

  it('one week later the Sun has moved about a quarter turn', () => {
    const a = { siteId: 'im1-malapert-a', startMs: startMs + 20 * DAY };
    const b = delayScenario(a, 'week');
    const azA = engine.skyAt(a.siteId, a.startMs).sun.azDeg;
    const azB = engine.skyAt(b.siteId, b.startMs).sun.azDeg;
    const moved = Math.abs(((azB - azA + 540) % 360) - 180);
    expect(moved).toBeGreaterThan(75);
    expect(moved).toBeLessThan(100);
  });
});
