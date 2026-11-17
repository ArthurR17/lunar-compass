import { describe, expect, it } from 'vitest';
import { aimSkyViewport, dragSkyAim, easeSkyAim, focusDurationMs, moveSkyAim, parseSkyFov, screenToAz, skyToScreen, stepSkyFov, wrapDeg180 } from '../../src/app/projection';
import { formatCountdown, formatUtc, fromInputValue, toInputValue } from '../../src/app/format';
import { coordinateLabel } from '../../src/app/siteLabels';
import { skyRulerAt } from '../../src/ui/skyCanvas';
import { azimuthRulerLabel, skyPointerReading } from '../../src/ui/skyGuides';

describe('optional sky instruments', () => {
  it('shows intermediate compass points and can replace compass labels with bearings', () => {
    expect(azimuthRulerLabel(22.5)).toBe('');
    expect(azimuthRulerLabel(45)).toBe('NE');
    expect(azimuthRulerLabel(22.5, { intermediateCardinals: true, azimuthDegrees: false })).toBe('NNE');
    expect(azimuthRulerLabel(-22.5, { intermediateCardinals: true, azimuthDegrees: true })).toBe('337.5°');
    expect(azimuthRulerLabel(360, { intermediateCardinals: false, azimuthDegrees: true })).toBe('0°');
  });

  it('maps the pointer to the local lunar horizon at either display scale', () => {
    const horizon = { azStepDeg: 90, elevDeg: [0, 8, 0, -4] };
    for (const exaggeration of [1, 3]) {
      const view = aimSkyViewport({ width: 360, height: 180, hFovDeg: 180, exaggeration }, { azDeg: 350, elDeg: 1 });
      const point = skyToScreen(45, 2, view);
      expect(skyPointerReading(point, view, horizon)).toEqual({ azDeg: 45, elDeg: 2, horizonDeg: 4, marginDeg: -2 });
    }
  });

  it('omits direction measurements outside the projected elevation range', () => {
    const view = aimSkyViewport({ width: 360, height: 180, hFovDeg: 180, exaggeration: 1 }, { azDeg: 0, elDeg: 90 });
    expect(skyPointerReading({ x: 180, y: 0 }, view, { azStepDeg: 360, elevDeg: [0] })).toBeNull();
  });
});

describe('interactive sky rulers', () => {
  const insets = { left: 0, right: 0, top: 46, bottom: 0 };

  it('keeps the corner exclusive to the horizontal ruler', () => {
    expect(skyRulerAt(34, 230, 800, 280, insets)).toBe('elevation');
    expect(skyRulerAt(34, 250, 800, 280, insets)).toBe('azimuth');
    expect(skyRulerAt(200, 230, 800, 280, insets)).toBeNull();
  });
});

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

describe('free sky camera', () => {
  it('keeps the same direction at the center of the view when zooming', () => {
    const aim = { azDeg: 354, elDeg: 24 };
    const frame = { width: 900, height: 600, hFovDeg: 90, exaggeration: 3 };
    expect(skyToScreen(354, 24, aimSkyViewport(frame, aim))).toEqual({ x: 450, y: 300 });
    expect(skyToScreen(354, 24, aimSkyViewport({ ...frame, hFovDeg: 30 }, aim))).toEqual({ x: 450, y: 300 });
  });

  it('moves the sky with a diagonal drag at the current zoom and vertical scale', () => {
    const frame = { width: 900, height: 600, hFovDeg: 30, exaggeration: 3 };
    const aim = { azDeg: 90, elDeg: 8 };
    const dragged = dragSkyAim(aim, 60, -90, frame);
    expect(dragged).toEqual({ azDeg: 88, elDeg: 7 });
    expect(skyToScreen(90, 8, aimSkyViewport(frame, dragged))).toEqual({ x: 510, y: 210 });
  });

  it('wraps azimuth and limits elevation to -90 and +90 degrees', () => {
    expect(moveSkyAim({ azDeg: 350, elDeg: 80 }, 20, 25)).toEqual({ azDeg: 10, elDeg: 90 });
    expect(moveSkyAim({ azDeg: 5, elDeg: -85 }, -20, -25)).toEqual({ azDeg: 345, elDeg: -90 });
  });
});

describe('sky zoom', () => {
  it('changes the horizontal field in steps of ten degrees', () => {
    expect(stepSkyFov(180, 'in')).toBe(170);
    expect(stepSkyFov(170, 'out')).toBe(180);
  });

  it('stops at the widest and narrowest views', () => {
    expect(stepSkyFov(180, 'out')).toBe(180);
    expect(stepSkyFov(10, 'in')).toBe(10);
    expect(stepSkyFov(178, 'out')).toBe(180);
    expect(stepSkyFov(12, 'in')).toBe(10);
  });

  it('accepts exact degrees and corrects pasted values to a valid angle', () => {
    expect(parseSkyFov('178', 90)).toBe(178);
    expect(parseSkyFov('118,6°', 90)).toBe(119);
    expect(parseSkyFov('999', 90)).toBe(180);
    expect(parseSkyFov('-2', 90)).toBe(10);
    expect(parseSkyFov('', 90)).toBe(90);
    expect(parseSkyFov('unknown', 90)).toBe(90);
  });

  it('magnifies azimuth and elevation equally at the selected scale', () => {
    const view = { width: 900, height: 600, lookAzDeg: 90, hFovDeg: 20, horizonY: 400, exaggeration: 3 };
    const point = skyToScreen(91, 1, view);
    const zoomed = skyToScreen(91, 1, { ...view, hFovDeg: stepSkyFov(view.hFovDeg, 'in') });
    expect(point).toEqual({ x: 495, y: 265 });
    expect(zoomed).toEqual({ x: 540, y: 130 });
  });
});

describe('camera transition', () => {
  const from = { azDeg: 350, elDeg: -10 };
  const to = { azDeg: 10, elDeg: 22 };

  it('eases both angles without taking the long way around north', () => {
    const start = easeSkyAim(from, to, 0.25);
    const end = easeSkyAim(from, to, 0.75);
    expect(start).toEqual({ azDeg: 352.0703125, elDeg: -6.6875 });
    expect(end).toEqual({ azDeg: 7.9296875, elDeg: 18.6875 });
    expect(easeSkyAim(from, to, 0.5)).toEqual({ azDeg: 0, elDeg: 6 });
  });

  it('starts at the current aim and lands exactly on the target', () => {
    expect(easeSkyAim(from, to, -0.1)).toEqual(from);
    expect(easeSkyAim(from, to, 1)).toEqual(to);
    expect(easeSkyAim(from, to, 1.1)).toEqual(to);
  });

  it('completes a short turn across north sooner than a long sweep', () => {
    const initial = { azDeg: 350, elDeg: 10 };
    const short = focusDurationMs(initial, { azDeg: 10, elDeg: 10 });
    const long = focusDurationMs(initial, { azDeg: 190, elDeg: 10 });
    expect(short).toBe(focusDurationMs(initial, { azDeg: 330, elDeg: 10 }));
    expect(short).toBeLessThan(long);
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
  it('preserves seconds in the live clock and date input when requested', () => {
    const instant = Date.UTC(2026, 10, 15, 11, 15, 37);
    expect(formatUtc(instant, true)).toBe('15 Nov 2026, 11:15:37 UTC');
    expect(toInputValue(instant, true)).toBe('2026-11-15T11:15:37');
    expect(fromInputValue('2026-11-15T11:15:37')).toBe(instant);
  });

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
