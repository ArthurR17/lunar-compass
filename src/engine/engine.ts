import { angularRadiusDeg, DEFAULT_OBSERVER_HEIGHT_M, horizonAt, visibleFraction } from './criteria';
import { ephemerisEndMs, interpolateEphemeris, topocentric } from './geometry';
import type {
  Body,
  BodyState,
  Comparison,
  Countdown,
  Delay,
  Ephemeris,
  Scenario,
  SiteData,
  SitePosition,
  SkyState,
  SubPoint,
  Summary,
  Timeline,
  TimeWindow,
} from './types';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Mean synodic month (new Moon to new Moon): 29.530588853 days. */
export const LUNAR_CYCLE_MS = Math.round(29.530588853 * DAY_MS);

/** How finely rise/set events are searched. The Sun moves 0.08 deg in 10 minutes. */
const SCAN_STEP_MS = 10 * 60_000;
/** Events are refined to this precision. */
const EVENT_PRECISION_MS = 15_000;

export interface Engine {
  /** Sites known to the engine, in catalog order. */
  readonly sites: readonly SiteData[];
  /** First and last instant for which answers exist. */
  readonly coverage: { startMs: number; endMs: number };
  /** Where the Sun and the Earth are in the site's sky, and whether terrain hides them. */
  skyAt(siteId: string, tMs: number): SkyState;
  /** Next sunrise/sunset/Earthrise/Earthset after `fromMs`. Null if it does not happen before the data ends. */
  nextEvent(siteId: string, body: Body, fromMs: number, kind: 'rise' | 'set'): number | null;
  /** "Time until sunset / Earthset" (or until rise, when the body is hidden). */
  countdown(siteId: string, body: Body, tMs: number): Countdown;
  /** Every interval in [startMs, endMs] during which the body is visible. */
  windows(siteId: string, body: Body, startMs: number, endMs: number): TimeWindow[];
  /** Evenly spaced samples for drawing the timeline strips. */
  timeline(siteId: string, startMs: number, endMs: number, stepMs: number): Timeline;
  /** Totals for a mission window starting at `startMs` and lasting `days`. */
  summarize(siteId: string, startMs: number, days: number): Summary;
}

export function createEngine(options: { ephemeris: Ephemeris; sites: SiteData[]; observerHeightM?: number }): Engine {
  const { ephemeris } = options;
  const observerHeightM = options.observerHeightM ?? DEFAULT_OBSERVER_HEIGHT_M;
  const byId = new Map(options.sites.map((s) => [s.id, s]));
  const coverage = { startMs: ephemeris.t0Ms, endMs: ephemerisEndMs(ephemeris) };

  function site(siteId: string): SiteData {
    const s = byId.get(siteId);
    if (!s) throw new Error(`Unknown site "${siteId}"`);
    return s;
  }

  const observer = (s: SiteData): SitePosition => ({
    latDeg: s.latDeg,
    lonDeg: s.lonDeg,
    altKm: (s.elevationM + observerHeightM) / 1000,
  });

  function bodyState(s: SiteData, body: Body, sub: SubPoint): BodyState {
    const topo = topocentric(observer(s), sub);
    const horizonDeg = horizonAt(s.horizon, topo.azDeg);
    const marginDeg = topo.elDeg - horizonDeg;
    const radius = angularRadiusDeg(body, topo.rangeKm);
    return {
      ...topo,
      horizonDeg,
      marginDeg,
      visible: marginDeg > 0,
      visibleFraction: visibleFraction(marginDeg, radius),
      angularRadiusDeg: radius,
    };
  }

  function skyAt(siteId: string, tMs: number): SkyState {
    const s = site(siteId);
    const sub = interpolateEphemeris(ephemeris, tMs);
    return { tMs, sun: bodyState(s, 'sun', sub.sun), earth: bodyState(s, 'earth', sub.earth) };
  }

  function isVisible(s: SiteData, body: Body, tMs: number): boolean {
    const sub = interpolateEphemeris(ephemeris, tMs)[body];
    const topo = topocentric(observer(s), sub);
    return topo.elDeg - horizonAt(s.horizon, topo.azDeg) > 0;
  }

  /** Narrow down the instant of a change known to lie between two times. */
  function refine(s: SiteData, body: Body, beforeMs: number, afterMs: number, visibleAfter: boolean): number {
    let lo = beforeMs;
    let hi = afterMs;
    while (hi - lo > EVENT_PRECISION_MS) {
      const mid = (lo + hi) / 2;
      if (isVisible(s, body, mid) === visibleAfter) hi = mid;
      else lo = mid;
    }
    return (lo + hi) / 2;
  }

  /** Walk [startMs, endMs] and report every change of visibility, in time order. */
  function* transitions(s: SiteData, body: Body, startMs: number, endMs: number) {
    let prevT = startMs;
    let prev = isVisible(s, body, startMs);
    while (prevT < endMs) {
      const t = Math.min(prevT + SCAN_STEP_MS, endMs);
      const now = isVisible(s, body, t);
      if (now !== prev) yield { tMs: refine(s, body, prevT, t, now), toVisible: now };
      prevT = t;
      prev = now;
    }
  }

  function nextEvent(siteId: string, body: Body, fromMs: number, kind: 'rise' | 'set'): number | null {
    const wantVisible = kind === 'rise';
    for (const change of transitions(site(siteId), body, fromMs, coverage.endMs)) {
      if (change.toVisible === wantVisible) return change.tMs;
    }
    return null;
  }

  function countdown(siteId: string, body: Body, tMs: number): Countdown {
    const visible = isVisible(site(siteId), body, tMs);
    const event = nextEvent(siteId, body, tMs, visible ? 'set' : 'rise');
    const remaining = event === null ? null : event - tMs;
    return { visible, msUntilSet: visible ? remaining : null, msUntilRise: visible ? null : remaining };
  }

  function windows(siteId: string, body: Body, startMs: number, endMs: number): TimeWindow[] {
    const s = site(siteId);
    const result: TimeWindow[] = [];
    let openedAt: number | null = isVisible(s, body, startMs) ? startMs : null;
    for (const change of transitions(s, body, startMs, endMs)) {
      if (change.toVisible) openedAt = change.tMs;
      else if (openedAt !== null) {
        result.push({ startMs: openedAt, endMs: change.tMs });
        openedAt = null;
      }
    }
    if (openedAt !== null) result.push({ startMs: openedAt, endMs });
    return result;
  }

  function timeline(siteId: string, startMs: number, endMs: number, stepMs: number): Timeline {
    const out: Timeline = { tMs: [], sunMarginDeg: [], earthMarginDeg: [], sunElDeg: [], earthElDeg: [] };
    for (let t = startMs; t <= endMs; t += stepMs) {
      const sky = skyAt(siteId, t);
      out.tMs.push(t);
      out.sunMarginDeg.push(sky.sun.marginDeg);
      out.earthMarginDeg.push(sky.earth.marginDeg);
      out.sunElDeg.push(sky.sun.elDeg);
      out.earthElDeg.push(sky.earth.elDeg);
    }
    return out;
  }

  function summarize(siteId: string, startMs: number, days: number): Summary {
    const s = site(siteId);
    const requestedEnd = startMs + days * DAY_MS;
    const endMs = Math.min(requestedEnd, coverage.endMs);
    const sun = windows(siteId, 'sun', startMs, endMs);
    const earth = windows(siteId, 'earth', startMs, endMs);

    let maxSunElevationDeg = -90;
    for (let t = startMs; t <= endMs; t += SCAN_STEP_MS * 3) {
      const sub = interpolateEphemeris(ephemeris, t).sun;
      maxSunElevationDeg = Math.max(maxSunElevationDeg, topocentric(observer(s), sub).elDeg);
    }

    return {
      siteId,
      startMs,
      endMs,
      windowHours: (endMs - startMs) / HOUR_MS,
      truncated: requestedEnd > coverage.endMs,
      sunHours: totalHours(sun),
      earthHours: totalHours(earth),
      bothHours: totalHours(intersect(sun, earth)),
      longestDarkHours: longestGapHours(sun, startMs, endMs),
      longestEarthOutageHours: longestGapHours(earth, startMs, endMs),
      maxSunElevationDeg,
    };
  }

  return { sites: options.sites, coverage, skyAt, nextEvent, countdown, windows, timeline, summarize };
}

function totalHours(ws: TimeWindow[]): number {
  return ws.reduce((sum, w) => sum + (w.endMs - w.startMs), 0) / HOUR_MS;
}

/** Overlap of two sorted, non-overlapping lists of intervals. */
function intersect(a: TimeWindow[], b: TimeWindow[]): TimeWindow[] {
  const out: TimeWindow[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const startMs = Math.max(a[i].startMs, b[j].startMs);
    const endMs = Math.min(a[i].endMs, b[j].endMs);
    if (endMs > startMs) out.push({ startMs, endMs });
    if (a[i].endMs < b[j].endMs) i++;
    else j++;
  }
  return out;
}

/** Longest stretch inside [startMs, endMs] not covered by any window. */
function longestGapHours(ws: TimeWindow[], startMs: number, endMs: number): number {
  let longest = 0;
  let cursor = startMs;
  for (const w of ws) {
    longest = Math.max(longest, w.startMs - cursor);
    cursor = w.endMs;
  }
  return Math.max(longest, endMs - cursor) / HOUR_MS;
}

/** Compare two site+date scenarios over mission windows of the same length. Deltas are B minus A. */
export function compareScenarios(engine: Engine, a: Scenario, b: Scenario, days: number): Comparison {
  const sa = engine.summarize(a.siteId, a.startMs, days);
  const sb = engine.summarize(b.siteId, b.startMs, days);
  return {
    a: sa,
    b: sb,
    delta: {
      sunHours: sb.sunHours - sa.sunHours,
      earthHours: sb.earthHours - sa.earthHours,
      bothHours: sb.bothHours - sa.bothHours,
      longestDarkHours: sb.longestDarkHours - sa.longestDarkHours,
      longestEarthOutageHours: sb.longestEarthOutageHours - sa.longestEarthOutageHours,
      maxSunElevationDeg: sb.maxSunElevationDeg - sa.maxSunElevationDeg,
    },
  };
}

const DELAY_MS: Record<Delay, number> = { day: DAY_MS, week: 7 * DAY_MS, lunarCycle: LUNAR_CYCLE_MS };

/** "What if the mission slips?" — same site, later date. */
export function delayScenario(scenario: Scenario, delay: Delay): Scenario {
  return { ...scenario, startMs: scenario.startMs + DELAY_MS[delay] };
}
