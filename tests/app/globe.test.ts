import { describe, expect, it, vi } from 'vitest';
import {
  angularDistanceDeg,
  clampGlobeLabel,
  globeViewAt,
  nearestSite,
  polarLabelAnchors,
  projectGlobe,
  unprojectGlobe,
} from '../../src/app/globe';
import { applyTheme, theme } from '../../src/ui/theme';

const poleView = { centerLatDeg: -90, centerLonDeg: 0, radiusPx: 100, cx: 150, cy: 150 };

describe('projectGlobe (looking straight down at the south pole, longitude 0 up)', () => {
  it('puts the pole at the center', () => {
    const p = projectGlobe(-90, 0, poleView);
    expect(p.x).toBeCloseTo(150, 6);
    expect(p.y).toBeCloseTo(150, 6);
    expect(p.visible).toBe(true);
  });

  it('puts longitude 0 above the pole (80 S is 100 * sin 10 deg = 17.36 px up)', () => {
    const p = projectGlobe(-80, 0, poleView);
    expect(p.x).toBeCloseTo(150, 6);
    expect(p.y).toBeCloseTo(150 - 17.36, 1);
  });

  it('puts longitude 90 E to the right of the pole', () => {
    const p = projectGlobe(-80, 90, poleView);
    expect(p.x).toBeCloseTo(150 + 17.36, 1);
    expect(p.y).toBeCloseTo(150, 6);
  });

  it('marks the northern hemisphere as hidden behind the globe', () => {
    expect(projectGlobe(30, 0, poleView).visible).toBe(false);
  });
});

describe('projectGlobe (looking at the equator on the prime meridian)', () => {
  const view = { centerLatDeg: 0, centerLonDeg: 0, radiusPx: 100, cx: 0, cy: 0 };

  it('puts north up and east right', () => {
    expect(projectGlobe(30, 0, view).y).toBeCloseTo(-50, 6);
    expect(projectGlobe(0, 30, view).x).toBeCloseTo(50, 6);
  });
});

describe('unprojectGlobe (which lat/lon is under a click)', () => {
  it('returns the view center for a click at the center', () => {
    const p = unprojectGlobe(150, 150, poleView)!;
    expect(p.latDeg).toBeCloseTo(-90, 6);
  });

  it('is the inverse of projectGlobe', () => {
    for (const [lat, lon] of [[-84.78, 29.13], [-88.5, 293.3], [-80.13, 1.44]]) {
      const s = projectGlobe(lat, lon, poleView);
      const back = unprojectGlobe(s.x, s.y, poleView)!;
      expect(back.latDeg).toBeCloseTo(lat, 6);
      expect(back.lonDeg).toBeCloseTo(lon, 6);
    }
  });

  it('returns null for a click outside the globe', () => {
    expect(unprojectGlobe(150 + 101, 150, poleView)).toBeNull();
  });

  it('gives longitudes in 0..360', () => {
    const p = unprojectGlobe(140, 150, poleView)!; // left of the pole = 270 E
    expect(p.lonDeg).toBeCloseTo(270, 6);
  });
});

describe('angularDistanceDeg', () => {
  it('measures along the surface', () => {
    expect(angularDistanceDeg(-90, 0, -80, 123)).toBeCloseTo(10, 6);
    expect(angularDistanceDeg(0, 0, 0, 90)).toBeCloseTo(90, 6);
  });
});

describe('nearestSite', () => {
  const sites = [
    { id: 'a', latDeg: -84.78, lonDeg: 29.13 },
    { id: 'b', latDeg: -85.4, lonDeg: 35.3 },
  ];

  it('returns the closest site within the tolerance', () => {
    expect(nearestSite(sites, -84.8, 29.0, 0.5)?.id).toBe('a');
    expect(nearestSite(sites, -85.35, 35.0, 0.5)?.id).toBe('b');
  });

  it('returns nothing when the click is far from every site', () => {
    expect(nearestSite(sites, -88, 200, 0.5)).toBeUndefined();
  });
});

describe('globeViewAt (opening animation: turn to the pole, then zoom into the polar cap)', () => {
  it('starts on the near side with the whole globe in the panel', () => {
    const v = globeViewAt(0, 300);
    expect(v.centerLatDeg).toBeGreaterThan(-40);
    expect(v.radiusPx).toBeLessThanOrEqual(150);
    expect(v.cx).toBe(150);
  });

  it('ends centered on the south pole, zoomed so that 79 S reaches the edge of the panel', () => {
    const v = globeViewAt(1, 300);
    expect(v.centerLatDeg).toBe(-90);
    expect(v.centerLonDeg).toBe(0);
    const edge = projectGlobe(-79, 90, v);
    expect(edge.x - v.cx).toBeGreaterThan(135);
    expect(edge.x - v.cx).toBeLessThan(150);
  });

  it('clamps progress outside 0..1', () => {
    expect(globeViewAt(5, 300)).toEqual(globeViewAt(1, 300));
    expect(globeViewAt(-1, 300)).toEqual(globeViewAt(0, 300));
  });
});

describe('polar globe labels on small and large globes', () => {
  it('keeps every corner of a label box inside the globe rim even near the edge', () => {
    const sizePx = 136;
    const panelRadius = sizePx / 2 - 2;
    const pos = clampGlobeLabel(72, 131, 28, 10, sizePx, 'left');
    const center = sizePx / 2;
    for (const cx of [pos.left, pos.left + 28]) {
      for (const cy of [pos.y - 5, pos.y + 5]) {
        expect(Math.hypot(cx - center, cy - center)).toBeLessThanOrEqual(panelRadius - 4 + 1e-6);
      }
    }
  });

  it('places South pole clear of the Shackleton pin and inside the 85 S ring on a 136 px globe', () => {
    for (const sizePx of [136, 276]) {
      const view = globeViewAt(1, sizePx);
      const shackleton = projectGlobe(-88.8, 124.7, view);
      const lat85 = projectGlobe(-85, 180, view);
      const fontHeight = 10;
      const anchors = polarLabelAnchors(view, fontHeight);
      const pos = clampGlobeLabel(anchors.pole.x, anchors.pole.y, 58, fontHeight, sizePx, anchors.pole.align);
      const labelTop = pos.y - fontHeight / 2;
      const labelBottom = pos.y + fontHeight / 2;
      // Shackleton pin is 14x14 px centered at shackleton.(x, y)
      expect(labelTop).toBeGreaterThan(shackleton.y + 7);
      expect(labelBottom).toBeLessThan(lat85.y);
      // Horizontal bounds fit cleanly inside the circle
      const center = sizePx / 2;
      const panelRadius = sizePx / 2 - 2;
      for (const cx of [pos.left, pos.left + 58]) {
        for (const cy of [labelTop, labelBottom]) {
          expect(Math.hypot(cx - center, cy - center)).toBeLessThanOrEqual(panelRadius - 4 + 1e-6);
        }
      }
    }
  });

  it('keeps 80 S and 85 S labels inside the rim and separated from each other on a 136 px globe', () => {
    const sizePx = 136;
    const view = globeViewAt(1, sizePx);
    const fontHeight = 10;
    const anchors = polarLabelAnchors(view, fontHeight);
    const p85 = clampGlobeLabel(anchors.lat85.x, anchors.lat85.y, 28, fontHeight, sizePx, anchors.lat85.align);
    const p80 = clampGlobeLabel(anchors.lat80.x, anchors.lat80.y, 28, fontHeight, sizePx, anchors.lat80.align);
    expect(p80.y - fontHeight / 2).toBeGreaterThan(p85.y + fontHeight / 2);
    const center = sizePx / 2;
    const panelRadius = sizePx / 2 - 2;
    for (const pos of [p85, p80]) {
      for (const cx of [pos.left, pos.left + 28]) {
        for (const cy of [pos.y - fontHeight / 2, pos.y + fontHeight / 2]) {
          expect(Math.hypot(cx - center, cy - center)).toBeLessThanOrEqual(panelRadius - 4 + 1e-6);
        }
      }
    }
  });
});

describe('globe palette across dark and light themes', () => {
  it('switches the globe shading, grid and label colors to a lighter palette in light mode', () => {
    const root = { dataset: {} as Record<string, string> };
    vi.stubGlobal('document', { documentElement: root, querySelector: () => null });
    try {
      applyTheme('dark');
      const darkUnlit = [...theme.globeDark];
      const darkLit = [...theme.globeLit];
      const darkLabel = theme.globeLabelFill;

      applyTheme('light');
      const avg = (rgb: readonly number[]) => (rgb[0] + rgb[1] + rgb[2]) / 3;
      expect(avg(theme.globeDark)).toBeGreaterThan(120);
      expect(avg(theme.globeLit)).toBeGreaterThan(avg(theme.globeDark) + 40);
      expect(avg(theme.globeDark)).toBeGreaterThan(avg(darkUnlit) + 80);
      expect(avg(theme.globeLit)).toBeGreaterThan(avg(darkLit));
      expect(theme.globeLabelFill).not.toBe(darkLabel);
      expect(theme.globeGridRgb).not.toEqual([233, 237, 245]);
    } finally {
      applyTheme('dark');
      vi.unstubAllGlobals();
    }
  });
});
