import { describe, expect, it } from 'vitest';
import { chooseLookAz, easeAngle, screenToAz, skyToScreen, wrapDeg180 } from '../../src/app/projection';
import { formatCountdown, formatUtc, fromInputValue, toInputValue } from '../../src/app/format';
import { coordinateLabel } from '../../src/app/siteLabels';

describe('wrapDeg180', () => {
  it('maps any angle difference into -180..180', () => {
    expect(wrapDeg180(190)).toBe(-170);
    expect(wrapDeg180(-190)).toBe(170);
    expect(wrapDeg180(540)).toBe(-180);
    expect(wrapDeg180(45)).toBe(45);
  });
});

describe('skyToScreen', () => {
  // 1200 px wide window showing 120 deg -> 10 px per degree horizontally
  const view = { width: 1200, height: 800, lookAzDeg: 350, hFovDeg: 120, horizonY: 500, exaggeration: 3 };

  it('puts the look direction on the horizon at the center of the window', () => {
    expect(skyToScreen(350, 0, view)).toEqual({ x: 600, y: 500 });
  });

  it('puts azimuths clockwise of the look direction to the right, across the 360/0 wrap', () => {
    expect(skyToScreen(10, 0, view).x).toBe(800); // 20 deg to the right
    expect(skyToScreen(330, 0, view).x).toBe(400);
  });

  it('raises elevations by the exaggeration factor', () => {
    expect(skyToScreen(350, 2, view).y).toBe(500 - 2 * 10 * 3);
    expect(skyToScreen(350, -1, view).y).toBe(530);
  });

  it('draws true scale when the exaggeration is 1', () => {
    expect(skyToScreen(350, 2, { ...view, exaggeration: 1 }).y).toBe(480);
  });
});

describe('screenToAz', () => {
  const view = { width: 1200, height: 800, lookAzDeg: 350, hFovDeg: 120, horizonY: 500, exaggeration: 3 };

  it('is the inverse of the horizontal projection', () => {
    expect(screenToAz(800, view)).toBe(10);
    expect(screenToAz(600, view)).toBe(350);
  });
});

describe('chooseLookAz', () => {
  it('centers between the Sun and the Earth when both fit in the window', () => {
    expect(chooseLookAz(80, 330, 130, 15)).toBe(25); // 110 deg apart, midpoint across north
  });

  it('follows the Sun when the two are too far apart to fit', () => {
    expect(chooseLookAz(200, 330, 130, 15)).toBe(200);
  });
});

describe('easeAngle', () => {
  it('moves a fraction of the way along the shortest arc', () => {
    expect(easeAngle(350, 10, 0.5)).toBe(0);
    expect(easeAngle(10, 350, 0.5)).toBe(0);
  });

  it('keeps the result within 0..360', () => {
    expect(easeAngle(5, 345, 1)).toBe(345);
  });
});

describe('formatCountdown', () => {
  const M = 60_000;
  const H = 60 * M;
  const D = 24 * H;

  it('shows days, hours and minutes for long waits', () => {
    expect(formatCountdown(5 * D + 19 * H + 2 * M)).toBe('5d 19h 02m');
  });

  it('drops the days under one day', () => {
    expect(formatCountdown(7 * H + 5 * M)).toBe('7h 05m');
  });

  it('shows only minutes under one hour', () => {
    expect(formatCountdown(42 * M + 20_000)).toBe('42m');
  });

  it('never shows 60 minutes or a negative value', () => {
    expect(formatCountdown(2 * H - 1)).toBe('1h 59m');
    expect(formatCountdown(-500)).toBe('0m');
  });
});

describe('UTC date helpers', () => {
  const t = Date.UTC(2026, 10, 15, 11, 15);

  it('writes a date for people, always in UTC', () => {
    expect(formatUtc(t)).toBe('15 Nov 2026, 11:15 UTC');
  });

  it('round-trips through the value of a datetime-local input as UTC', () => {
    expect(toInputValue(t)).toBe('2026-11-15T11:15');
    expect(fromInputValue('2026-11-15T11:15')).toBe(t);
  });

  it('rejects an empty input value', () => {
    expect(fromInputValue('')).toBeNull();
  });
});

describe('coordinateLabel', () => {
  it('labels Artemis candidate regions as the center of the LROC mosaic', () => {
    expect(coordinateLabel({ id: 'haworth', kind: 'candidate-region' })).toBe('Region center point (LROC mosaic)');
  });

  it('labels the IM-2 site as intended', () => {
    expect(coordinateLabel({ id: 'im2-mons-mouton', kind: 'mission-site' })).toBe('Intended landing site');
  });

  it('labels the IM-1 site as actual', () => {
    expect(coordinateLabel({ id: 'im1-malapert-a', kind: 'mission-site' })).toBe('Actual landing site');
  });

  it('does not claim anything for a site it does not know', () => {
    expect(coordinateLabel({ id: 'somewhere', kind: 'custom' })).toBe('Coordinates as given');
  });
});
