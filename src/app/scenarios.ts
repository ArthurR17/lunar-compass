// Scenarios: "land at this site at this instant". Comparison, delay and links are built on them.
// A scenario carries the whole site (not just an id), so a custom point can be used later
// exactly like a catalog site.
import type { SiteData, TimeWindow } from '../engine/index';
import { LUNAR_CYCLE_MS } from '../engine/index';
import type { SiteWindows } from './windowCache';
import { fromInputValue, toInputValue } from './format';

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
export function summarizeFromWindows(windows: SiteWindows, startMs: number, days: number, dataEndMs: number): ScenarioSummary {
  const requestedEnd = startMs + days * DAY;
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
    return { key, label, a: va, b: vb, delta, better };
  };
  return [
    row('sun', 'Sunlight', a.sunHours, b.sunHours, true),
    row('earth', 'Earth in view', a.earthHours, b.earthHours, true),
    row('both', 'Sun and Earth together', a.bothHours, b.bothHours, true),
    row('dark', 'Longest darkness', a.longestDarkHours, b.longestDarkHours, false),
  ];
}

const MISSION_PHRASE: Record<MissionLength, string> = {
  '7': 'the 7 days',
  '14': 'the 14 days',
  cycle: 'the lunar cycle',
};

/** One plain sentence that sums up the comparison. */
export function headline(rows: DiffRow[], mission: MissionLength): string {
  const when = `in ${MISSION_PHRASE[mission]} after landing`;
  const sun = rows.find((r) => r.key === 'sun')!;
  const earth = rows.find((r) => r.key === 'earth')!;
  const hours = (r: DiffRow) => `${Math.round(Math.abs(r.delta))} h ${r.delta < 0 ? 'less' : 'more'}`;
  if (sun.better !== 'tie') return `B gets ${hours(sun)} sunlight than A ${when}.`;
  if (earth.better !== 'tie') return `Same sunlight, but B sees the Earth for ${hours(earth)} than A ${when}.`;
  return `A and B get the same sunlight and Earth time ${when}.`;
}

// ---------- delay ----------

export type Delay = 'day' | 'week' | 'lunarCycle';
export const DELAY_MS: Record<Delay, number> = { day: DAY, week: 7 * DAY, lunarCycle: LUNAR_CYCLE_MS };

/** The landing instant after a slip, held at the end of the data if it would go past it. */
export function delayedStart(startMs: number, delay: Delay, dataEndMs: number): { startMs: number; pastEnd: boolean } {
  const wanted = startMs + DELAY_MS[delay];
  return { startMs: Math.min(wanted, dataEndMs), pastEnd: wanted > dataEndMs };
}

// ---------- links ----------

export interface LinkState {
  site: SiteData | undefined;
  tMs: number | null;
  /** Second scenario: another site and/or the same mission shifted in time. */
  compare: { site: SiteData; offsetMs: number } | null;
  mission: MissionLength;
}

export function encodeLink(state: { site: SiteData; tMs: number; compare: LinkState['compare']; mission: MissionLength }): string {
  const query = new URLSearchParams({ site: state.site.id, t: toInputValue(state.tMs) });
  if (state.compare) {
    query.set('vs', state.compare.site.id);
    query.set('dt', String(Math.round(state.compare.offsetMs / 60_000)));
    query.set('days', state.mission);
  }
  return query.toString();
}

export function decodeLink(search: string, registry: SiteRegistry): LinkState {
  const query = new URLSearchParams(search);
  const days = query.get('days');
  const vs = registry.resolve(query.get('vs') ?? '');
  const offsetMinutes = Number(query.get('dt') ?? '0');
  return {
    site: registry.resolve(query.get('site') ?? ''),
    tMs: fromInputValue(query.get('t') ?? ''),
    compare: vs ? { site: vs, offsetMs: Number.isFinite(offsetMinutes) ? offsetMinutes * 60_000 : 0 } : null,
    mission: days === '7' || days === 'cycle' ? days : '14',
  };
}
