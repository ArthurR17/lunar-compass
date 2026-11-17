import { describe, expect, it } from 'vitest';
import { buildReport, serializeReport, type ReportSnapshot } from '../../src/app/report';
import { UTC } from '../../src/app/timeZone';

const hour = 3_600_000;
const start = Date.UTC(2026, 10, 1);
const body = { azDeg: 43, elDeg: 3, rangeKm: 400_000, horizonDeg: 1, marginDeg: 2,
  visible: true, visibleFraction: 1, angularRadiusDeg: 0.9 };
const scene: ReportSnapshot['scenarios'][number] = {
  key: 'A',
  site: { id: 'alpha', name: 'Alpha & Beta', latDeg: -89, lonDeg: 12, elevationM: 100,
    horizon: { source: 'LOLA', approximate: false, azStepDeg: 360, elevDeg: [1] } },
  sky: { tMs: start, sun: body, earth: body }, requestedAtMs: start,
  aim: { azDeg: 0, elDeg: 0 },
  windows: { sun: [{ startMs: start - hour, endMs: start + 3 * hour }], earth: [] },
};
const snapshot: ReportSnapshot = {
  scenarios: [scene], coverage: { startMs: start - hour, endMs: start + 2 * hour },
  zone: UTC, mission: '7', horizontalFovDeg: 180, verticalFovDeg: 60, exaggeration: 3,
};

describe('simulation report', () => {
  it('uses selected sections and clips the planning window to data coverage', () => {
    const report = buildReport(snapshot, { title: '', includeComparison: false, mission: '7', sections: ['planning', 'windows'] });
    const data = JSON.parse(serializeReport(report, 'json').content);
    expect(Object.keys(data.sections)).toEqual(['context', 'planning', 'windows']);
    expect(data.sections.planning[0]).toMatchObject({ availableHours: 2, sunlightHours: 2, truncated: true });
    expect(data.sections.windows[0]).toMatchObject({ startUtc: new Date(start).toISOString(), hours: 2, clipped: true });
  });

  it('keeps custom text safe in printable HTML and spreadsheet CSV', () => {
    const report = buildReport(snapshot, { title: '=2+2 <script>', includeComparison: false, mission: '7', sections: [] });
    const html = serializeReport(report, 'html');
    expect(html.content).toContain('&lt;script&gt;');
    expect(html.content).toContain('Alpha &amp; Beta');
    expect(html.content).not.toContain('<script>');
    expect(serializeReport(report, 'csv').content).toContain("'=2+2 <script>");
  });
});
