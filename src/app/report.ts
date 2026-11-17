import { version } from '../../package.json';
import type { Body, SiteData, SkyState } from '../engine/index';
import { formatDateTime } from './format';
import { getLanguage, t } from './i18n';
import type { SkyAim } from './projection';
import { missionDays, summarizeFromWindows, type MissionLength } from './scenarios';
import type { ReferenceTimeZone } from './timeZone';
import { countdownFromWindows, type SiteWindows } from './windowCache';

export type ReportFormat = 'html' | 'csv' | 'json';
export type ReportSection = 'sky' | 'events' | 'planning' | 'windows' | 'camera' | 'method';

export interface ReportSnapshot {
  scenarios: {
    key: 'A' | 'B';
    site: SiteData;
    sky: SkyState;
    requestedAtMs: number;
    aim: SkyAim;
    windows: SiteWindows;
    /** Coordinates as shown on screen (N/S, E/W). */
    coordinates?: string;
    /** What the coordinate stands for, e.g. "Geometric only: terrain not considered" for a custom point. */
    terrainNote?: string;
    /** Fixed landing of a comparison; mission totals count from here (otherwise from the time shown). */
    landingMs?: number;
  }[];
  coverage: { startMs: number; endMs: number };
  zone: ReferenceTimeZone;
  mission: MissionLength;
  horizontalFovDeg: number;
  verticalFovDeg: number;
  exaggeration: number;
}

export interface ReportOptions {
  title: string;
  mission: MissionLength;
  includeComparison: boolean;
  sections: ReportSection[];
}

type Cell = string | number | boolean | null;
type Column = [key: string, label: string, format?: 'time' | 'event'];
interface Table { key: string; title: string; columns: Column[]; rows: Cell[][] }
const bodies: Body[] = ['sun', 'earth'];
const iso = (ms: number) => new Date(ms).toISOString();
const hour = 3_600_000;
const minutes = (ms: number) => ms / 60_000;
const scenarioColumn: Column = ['scenario', 'Scenario'];

export function buildReport(snapshot: ReportSnapshot, options: ReportOptions) {
  const { coverage, zone } = snapshot;
  const scenarios = options.includeComparison ? snapshot.scenarios : snapshot.scenarios.slice(0, 1);
  const tables: Table[] = [];
  const add = (key: string, title: string, columns: Column[], rows: Cell[][]) => {
    tables.push({ key, title: t(title), columns, rows });
  };
  const has = (section: ReportSection) => options.sections.includes(section);
  const times: Column[] = [
    ['evaluatedAtUtc', 'Observation time', 'time'], ['requestedAtUtc', 'Requested time', 'time'],
    ['landingAtUtc', 'Fixed landing time', 'time'],
  ];

  add('context', 'Scenario and landing site', [
    scenarioColumn, ['site', 'Landing site'], ['siteId', 'Site ID'], ['coordinates', 'Coordinates'], ['latitudeDeg', 'Latitude (°)'],
    ['eastLongitudeDeg', 'East longitude (°)'], ['coordinateMeaning', 'What the coordinate stands for'], ['elevationM', 'Site elevation (m)'], ...times,
  ], scenarios.map(({ key, site, sky, requestedAtMs, coordinates, terrainNote, landingMs }) =>
    [key, site.name, site.id, coordinates ?? null, site.latDeg, site.lonDeg, terrainNote ?? null, site.elevationM,
      iso(sky.tMs), iso(requestedAtMs), landingMs === undefined ? null : iso(landingMs)]));

  if (has('sky')) {
    add('sky', 'Sun and Earth readings', [
      scenarioColumn, ['body', 'Body'], ['azimuthDeg', 'Azimuth (°)'], ['elevationDeg', 'Elevation (°)'],
      ['horizonDeg', 'Terrain horizon (°)'], ['clearanceDeg', 'Terrain clearance (°)'],
      ['angularDiameterDeg', 'Angular diameter (°)'], ['discVisiblePct', 'Disc visible (%)'], ['distanceKm', 'Distance (km)'],
    ], scenarios.flatMap(({ key, sky }) => bodies.map((body) => {
      const b = sky[body];
      return [key, body, b.azDeg, b.elDeg, b.horizonDeg, b.marginDeg, b.angularRadiusDeg * 2, b.visibleFraction * 100, b.rangeKm];
    })));
  }
  if (has('events')) {
    add('events', 'Next horizon events', [
      scenarioColumn, ['body', 'Body'], ['centerVisible', 'Center above terrain'],
      ['event', 'Next event', 'event'], ['eventAtUtc', 'Event time', 'time'], ['waitMinutes', 'Minutes until event'],
    ], scenarios.flatMap(({ key, sky, windows }) => bodies.map((body) => {
      const countdown = countdownFromWindows(windows[body], sky.tMs, coverage.endMs);
      const wait = countdown.visible ? countdown.msUntilSet : countdown.msUntilRise;
      return [key, body, countdown.visible, wait === null ? null : countdown.visible ? 'set' : 'rise',
        wait === null ? null : iso(sky.tMs + wait), wait === null ? null : minutes(wait)];
    })));
  }

  if (has('planning') || has('windows')) {
    const duration = missionDays(options.mission);
    // With a comparison open the window starts at the fixed landing, as on screen.
    const missionStart = (scenario: (typeof scenarios)[number]) => scenario.landingMs ?? scenario.sky.tMs;
    const summaries = scenarios.map((scenario) => summarizeFromWindows(scenario.windows, missionStart(scenario), duration, coverage.endMs, zone));
    const hourColumns: Column[] = [
      ['sunlightHours', 'Sunlight (h)'], ['earthVisibleHours', 'Earth in view (h)'],
      ['bothVisibleHours', 'Both in view (h)'], ['longestDarkHours', 'Longest darkness (h)'],
      ['longestEarthOutageHours', 'Longest Earth outage (h)'],
    ];
    const metrics = ({ sunHours, earthHours, bothHours, longestDarkHours, longestEarthOutageHours }: (typeof summaries)[number]) =>
      [sunHours, earthHours, bothHours, longestDarkHours, longestEarthOutageHours];
    const ends = summaries.map((summary, index) => missionStart(scenarios[index]) + Math.round(summary.windowHours * hour));
    if (has('planning')) {
      add('planning', 'Mission planning summary', [
        scenarioColumn, ['startUtc', 'Window start', 'time'], ['endUtc', 'Window end', 'time'], ['availableHours', 'Evaluated hours'],
        ...hourColumns, ['truncated', 'Limited by coverage'],
      ], summaries.map((s, index) => [scenarios[index].key, iso(missionStart(scenarios[index])), iso(ends[index]), s.windowHours, ...metrics(s), s.truncated]));
      if (summaries.length > 1) {
        const a = metrics(summaries[0]);
        add('comparison', 'Difference between scenarios (B − A)', hourColumns, [metrics(summaries[1]).map((b, i) => b - a[i])]);
      }
    }
    if (has('windows')) {
      add('windows', 'Visibility windows during the mission', [
        scenarioColumn, ['body', 'Body'], ['startUtc', 'Window start', 'time'], ['endUtc', 'Window end', 'time'],
        ['hours', 'Duration (h)'], ['clipped', 'Clipped at window boundary'],
      ], scenarios.flatMap((scenario, index) => bodies.flatMap((body) => scenario.windows[body].flatMap((window) => {
        const { key } = scenario;
        const start = Math.max(missionStart(scenario), window.startMs);
        const end = Math.min(ends[index], window.endMs);
        if (start >= end) return [];
        return [[key, body, iso(start), iso(end), (end - start) / hour, start !== window.startMs || end !== window.endMs]];
      }))));
    }
  }
  if (has('camera')) {
    add('camera', 'Camera and field of view', [
      scenarioColumn, ['azimuthDeg', 'Azimuth (°)'], ['elevationDeg', 'Elevation (°)'],
      ['horizontalFovDeg', 'Horizontal field of view (°)'], ['verticalFovDeg', 'Vertical field of view (°)'],
      ['verticalScale', 'Vertical scale (×)'],
    ], scenarios.map(({ key, aim }) => [
      key, aim.azDeg, aim.elDeg, snapshot.horizontalFovDeg, snapshot.verticalFovDeg, snapshot.exaggeration,
    ]));
  }
  if (has('method')) {
    add('method', 'Sources and interpretation', [['item', 'Item'], ['detail', 'Description']], [
      ['Ephemeris', 'NASA/JPL Horizons (DE441)'],
      [t('Terrain'), t('LRO LOLA elevation maps and the terrain profile for each landing site.')],
      ...scenarios.map(({ key, site, terrainNote }) => [
        key, [site.sourceName, site.horizon.source, terrainNote, t(site.horizon.approximate ? 'Approximate terrain profile' : 'Recorded terrain profile')].filter(Boolean).join(' · '),
      ]),
      [t('Visibility model'), t('Visibility uses the center of the disc above the terrain from a 2 m observer. The model covers terrain geometry. Eclipses, power output and radio-link budgets are outside its scope.')],
      [t('Data coverage'), `${iso(coverage.startMs)} — ${iso(coverage.endMs)}`],
    ]);
  }
  return {
    title: options.title.trim() || t('Lunar simulation report'),
    simulationTime: iso(scenarios[0].sky.tMs),
    site: scenarios[0].site.name,
    generatedAt: iso(Date.now()),
    language: getLanguage(),
    zone,
    mission: has('planning') || has('windows') ? options.mission : null,
    tables,
  };
}

type Report = ReturnType<typeof buildReport>;

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function csvValue(value: Cell): string {
  const text = typeof value === 'string' && /^\s*[=+@\-]/.test(value) ? `'${value}` : String(value ?? '');
  return `"${text.replaceAll('"', '""')}"`;
}

function printableReport(report: Report): string {
  const number = new Intl.NumberFormat(report.language, { maximumFractionDigits: 3 });
  const format = (cell: Cell, [key, , type]: Column): string => {
    if (cell === null) return '—';
    if (typeof cell === 'number') return number.format(cell);
    if (typeof cell === 'boolean') return t(cell ? 'Yes' : 'No');
    if (type === 'time') return formatDateTime(Date.parse(cell), true, report.zone);
    if (type === 'event') return t(cell === 'set' ? 'Set' : 'Rise');
    if (key === 'body') return t(cell === 'sun' ? 'Sun' : 'Earth');
    return cell;
  };
  const context = report.tables.find(({ key }) => key === 'context')!;
  const scenarios = context.rows.map((row) => `
    <div class="scenario"><h3>${escapeHtml(String(row[0]))} · ${escapeHtml(String(row[1]))}</h3><dl>
      ${context.columns.map((column, index) => {
        const cell = row[index];
        return index < 2 || cell === null ? '' : `<div><dt>${escapeHtml(t(column[1]))}</dt><dd>${escapeHtml(format(cell, column))}</dd></div>`;
      }).join('')}
    </dl></div>`).join('');
  const cards = report.tables.filter(({ key }) => key !== 'context').map((table) => `
    <section><h2>${escapeHtml(table.title)}</h2>${table.rows.length ? `
      <div class="table-wrap"><table><thead><tr>${table.columns.map(([, label]) => `<th scope="col">${escapeHtml(t(label))}</th>`).join('')}</tr></thead>
      <tbody>${table.rows.map((row) => `<tr>${row.map((cell, i) => `<td>${escapeHtml(format(cell, table.columns[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ` : `<p>${escapeHtml(t('No records within the selected window.'))}</p>`}</section>
  `).join('');
  return `<!doctype html>
<html lang="${report.language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(report.title)}</title><style>
@page{size:A4 landscape;margin:13mm}
*{box-sizing:border-box}
body{margin:0;background:#eaf0f5;color:#182f42;font:15px/1.5 system-ui,sans-serif}
main{max-width:1160px;margin:0 auto;background:#fff;padding:clamp(18px,4vw,48px)}
header{border-top:6px solid #214e70;border-bottom:1px solid #b8cad8;padding:18px 0 22px}
header p{margin:4px 0;color:#37556a}
.brand{font-size:.85em;font-weight:700;letter-spacing:.07em}
h1{font-size:clamp(25px,4vw,42px);line-height:1.1;margin:8px 0 12px;overflow-wrap:anywhere}
h2{font-size:18px;margin:24px 0 8px;break-after:avoid}
.scenarios{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px}
.scenario{min-width:0;padding:10px;border:1px solid #b8cad8;break-inside:avoid}
.scenario h3{margin:0 0 6px;color:#214e70;font-size:1.05em;overflow-wrap:anywhere}
dl{display:grid;gap:4px;margin:0}
dl div{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:8px;overflow-wrap:anywhere}
dt{color:#37556a}dd{margin:0}
.table-wrap{overflow:auto}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
th,td{padding:8px 9px;text-align:start;vertical-align:top;border-bottom:1px solid #dce5eb;overflow-wrap:anywhere}
th{background:#eff4f8;color:#214e70;font-weight:650}
tr:nth-child(even) td{background:#f7fafc}
footer{margin-top:26px;border-top:1px solid #b8cad8;padding-top:10px;color:#37556a;font-size:.85em}
@media print{body{background:#fff;font-size:9pt}main{padding:0;max-width:none}h1{font-size:24pt}.table-wrap{overflow:visible}thead{display:table-header-group}tr{break-inside:avoid}th,td{padding:4pt 5pt}}
</style><main>
<header><p class="brand">LUNAR COMPASS · ${version}</p><h1>${escapeHtml(report.title)}</h1>
<p>${escapeHtml(report.site)} · ${escapeHtml(formatDateTime(Date.parse(report.simulationTime), true, report.zone))}</p>
<p>${escapeHtml(t('Reference time zone'))} · ${escapeHtml(report.zone.id)}${report.mission ? ` · ${escapeHtml(t(report.mission === 'cycle' ? '1 lunar cycle' : report.mission === '7' ? '7 days' : '14 days'))}` : ''}</p></header>
<section><h2>${escapeHtml(context.title)}</h2><div class="scenarios">${scenarios}</div></section>
${cards}<footer>${escapeHtml(t('Exported at {time}', { time: formatDateTime(Date.parse(report.generatedAt), true, report.zone) }))}</footer>
</main></html>`;
}

export function serializeReport(report: Report, format: ReportFormat): { content: string; type: string; filename: string } {
  const filename = `lunar-compass-${report.simulationTime.slice(0, 10)}.${format}`;
  if (format === 'html') return { filename, type: 'text/html;charset=utf-8', content: printableReport(report) };
  const metadata = {
    schemaVersion: 1, appVersion: version, title: report.title, language: report.language, timeZone: report.zone.id,
    simulatedAtUtc: report.simulationTime, exportedAtUtc: report.generatedAt, missionLength: report.mission,
  };
  if (format === 'json') {
    const sections = Object.fromEntries(report.tables.map(({ key, columns, rows }) => [
      key, rows.map((row) => Object.fromEntries(columns.map(([field], i) => [field, row[i]]))),
    ]));
    return { filename, type: 'application/json;charset=utf-8', content: JSON.stringify({ ...metadata, sections }, null, 2) };
  }
  const metadataRows = Object.entries(metadata).map(([key, value]) => ['metadata', 1, key, value]);
  const dataRows = report.tables.flatMap(({ key, columns, rows }) =>
    rows.flatMap((row, index) => columns.map(([field], i) => [key, index + 1, field, row[i]])));
  const content = '\uFEFF' + [['section', 'record', 'field', 'value'], ...metadataRows, ...dataRows]
    .map((row) => row.map(csvValue).join(',')).join('\r\n') + '\r\n';
  return { filename, type: 'text/csv;charset=utf-8', content };
}
