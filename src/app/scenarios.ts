// Scenarios: "land at this site at this instant". Comparison and delay are built on them.
// A scenario carries the whole site (not just an id), so a custom point can be used later
// exactly like a catalog site.
import type { SiteData, TimeWindow } from '../engine/index';
import { LUNAR_CYCLE_MS } from '../engine/index';
import type { SiteWindows } from './windowCache';
import { formatCountdown } from './format';
import { t } from './i18n';
import { UTC } from './timeZone';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface Scenario {
  site: SiteData;
  startMs: number;
}

// ---------- sites ----------

export interface SiteRegistry {
  /** Catalog sites first, then any added later. */
  all(): readonly SiteData[];
  resolve(id: string): SiteData | undefined;
  /** Register a site that is not in the catalog (for example a custom point). Same id replaces. */
  add(site: SiteData): void;
}

export function createSiteRegistry(catalog: readonly SiteData[]): SiteRegistry {
  const sites = [...catalog];
  return {
    all: () => sites,
    resolve: (id) => sites.find((s) => s.id === id),
    add: (site) => {
      const index = sites.findIndex((s) => s.id === site.id);
      if (index >= 0) sites[index] = site;
      else sites.push(site);
    },
  };
}

// ---------- mission window ----------

export type MissionLength = '7' | '14' | 'cycle';

export function missionDays(length: MissionLength): number {
  return length === 'cycle' ? LUNAR_CYCLE_MS / DAY : Number(length);
}

export interface ScenarioSummary {
  windowHours: number;
  /** True when the mission window ran past the end of the data and was shortened. */
  truncated: boolean;
  sunHours: number;
  earthHours: number;
  bothHours: number;
  longestDarkHours: number;
  longestEarthOutageHours: number;
}

function clip(windows: TimeWindow[], startMs: number, endMs: number): TimeWindow[] {
  const out: TimeWindow[] = [];
  for (const w of windows) {
    if (w.endMs <= startMs) continue;
    if (w.startMs >= endMs) break;
    out.push({ startMs: Math.max(w.startMs, startMs), endMs: Math.min(w.endMs, endMs) });
  }
  return out;
}

const total = (ws: TimeWindow[]) => ws.reduce((sum, w) => sum + (w.endMs - w.startMs), 0);

function overlap(a: TimeWindow[], b: TimeWindow[]): number {
  let sum = 0;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    sum += Math.max(0, Math.min(a[i].endMs, b[j].endMs) - Math.max(a[i].startMs, b[j].startMs));
    if (a[i].endMs < b[j].endMs) i++;
    else j++;
  }
  return sum;
}

function longestGap(ws: TimeWindow[], startMs: number, endMs: number): number {
  let longest = 0;
  let cursor = startMs;
  for (const w of ws) {
    longest = Math.max(longest, w.startMs - cursor);
    cursor = w.endMs;
  }
  return Math.max(longest, endMs - cursor);
}

/**
 * Totals for the mission window that starts at the landing instant. Pure interval arithmetic on
 * the cached visibility windows, so it is cheap enough to refresh while the time is scrubbed.
 * Gives the same hours as engine.summarize.
 */
export function summarizeFromWindows(windows: SiteWindows, startMs: number, days: number, dataEndMs: number, zone = UTC): ScenarioSummary {
  const requestedEnd = Number.isInteger(days) ? zone.addDays(startMs, days) : startMs + days * DAY;
  const endMs = Math.max(startMs, Math.min(requestedEnd, dataEndMs));
  const sun = clip(windows.sun, startMs, endMs);
  const earth = clip(windows.earth, startMs, endMs);
  return {
    windowHours: (endMs - startMs) / HOUR,
    truncated: requestedEnd > dataEndMs,
    sunHours: total(sun) / HOUR,
    earthHours: total(earth) / HOUR,
    bothHours: overlap(sun, earth) / HOUR,
    longestDarkHours: longestGap(sun, startMs, endMs) / HOUR,
    longestEarthOutageHours: longestGap(earth, startMs, endMs) / HOUR,
  };
}

// ---------- differences ----------

export interface DiffRow {
  key: 'sun' | 'earth' | 'both' | 'dark';
  label: string;
  a: number;
  b: number;
  /** B minus A, in hours. */
  delta: number;
  better: 'a' | 'b' | 'tie';
}

const TIE_HOURS = 0.5;

export function diffRows(a: ScenarioSummary, b: ScenarioSummary): DiffRow[] {
  const row = (key: DiffRow['key'], label: string, va: number, vb: number, moreIsBetter: boolean): DiffRow => {
    const delta = vb - va;
    const better = Math.abs(delta) < TIE_HOURS ? 'tie' : delta > 0 === moreIsBetter ? 'b' : 'a';
    return { key, label: t(label), a: va, b: vb, delta, better };
  };
  return [
    row('sun', 'Sunlight', a.sunHours, b.sunHours, true),
    row('earth', 'Earth in view', a.earthHours, b.earthHours, true),
    row('both', 'Sun and Earth together', a.bothHours, b.bothHours, true),
    row('dark', 'Longest darkness', a.longestDarkHours, b.longestDarkHours, false),
  ];
}

const MISSION_PHRASE: Record<MissionLength, string> = {
  '7': 'in the 7 days after landing',
  '14': 'in the 14 days after landing',
  cycle: 'in the lunar cycle after landing',
};

/** One plain sentence that sums up the comparison. */
export function headline(rows: DiffRow[], mission: MissionLength): string {
  const when = t(MISSION_PHRASE[mission]);
  const sun = rows.find((r) => r.key === 'sun')!;
  const earth = rows.find((r) => r.key === 'earth')!;
  const hours = (r: DiffRow) => t(r.delta < 0 ? '{hours} h less' : '{hours} h more', { hours: Math.round(Math.abs(r.delta)) });
  if (sun.better !== 'tie') return t('B gets {hours} sunlight than A {when}.', { hours: hours(sun), when });
  if (earth.better !== 'tie') return t('Same sunlight, but B sees the Earth for {hours} than A {when}.', { hours: hours(earth), when });
  return t('A and B get the same sunlight and Earth time {when}.', { when });
}

// ---------- delay ----------

export type Delay = 'day' | 'week' | 'lunarCycle';
export const DELAY_MS: Record<Delay, number> = { day: DAY, week: 7 * DAY, lunarCycle: LUNAR_CYCLE_MS };

export function delayOffset(startMs: number, delay: Delay, zone = UTC): number {
  return delay === 'lunarCycle' ? DELAY_MS.lunarCycle : zone.addDays(startMs, DELAY_MS[delay] / DAY) - startMs;
}

/** The landing instant after a slip, held at the end of the data if it would go past it. */
export function delayedStart(startMs: number, delay: Delay, dataEndMs: number, zone = UTC): { startMs: number; pastEnd: boolean } {
  const wanted = startMs + delayOffset(startMs, delay, zone);
  return { startMs: Math.min(wanted, dataEndMs), pastEnd: wanted > dataEndMs };
}

// ---------- comparison with a fixed landing ----------

/**
 * The instants of a comparison. The landing is fixed when the comparison is opened; the time
 * shown on screen only says how far into the mission both skies are (the same T+ for A and B).
 */
export function comparisonTimes(landingMs: number, offsetMs: number, viewMs: number, dataEndMs: number) {
  const wantedB = landingMs + offsetMs;
  return {
    landingA: landingMs,
    landingB: Math.min(wantedB, dataEndMs),
    bPastEnd: wantedB > dataEndMs,
    elapsedMs: viewMs - landingMs,
    viewB: Math.min(viewMs + offsetMs, dataEndMs),
  };
}

/** "T+2d 03h 10m" (or "T−5h 00m" before the landing). */
export function formatElapsed(ms: number): string {
  return `T${ms < 0 ? '−' : '+'}${formatCountdown(Math.abs(ms))}`;
}

/**
 * The comparison table. Its only inputs are the landing, the delay and the mission length,
 * so nothing the animation does can change it.
 */
export function comparisonSummary(
  windowsA: SiteWindows,
  windowsB: SiteWindows,
  landingMs: number,
  offsetMs: number,
  mission: MissionLength,
  dataEndMs: number,
  zone = UTC,
) {
  const days = missionDays(mission);
  const a = summarizeFromWindows(windowsA, landingMs, days, dataEndMs, zone);
  const b = summarizeFromWindows(windowsB, Math.min(landingMs + offsetMs, dataEndMs), days, dataEndMs, zone);
  const rows = diffRows(a, b);
  return { a, b, rows, headline: headline(rows, mission) };
}
