// Visibility windows are expensive to find (the engine scans the data in 10-minute steps),
// so the interface computes them once per site for the whole data period and answers every
// per-frame question ("how long until sunset?") by looking them up here.
import type { Body, Countdown, Engine, TimeWindow } from '../engine/index';

export interface SiteWindows {
  sun: TimeWindow[];
  earth: TimeWindow[];
}

/** Index of the first window that ends after tMs, or windows.length. Windows are sorted and do not overlap. */
function firstEndingAfter(windows: TimeWindow[], tMs: number): number {
  let lo = 0;
  let hi = windows.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (windows[mid].endMs > tMs) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Same answer as engine.countdown, from precomputed windows that span the data up to dataEndMs. */
export function countdownFromWindows(windows: TimeWindow[], tMs: number, dataEndMs: number): Countdown {
  const w = windows[firstEndingAfter(windows, tMs)];
  if (w && w.startMs <= tMs) {
    // A window that touches the end of the data is "still visible", not a real set.
    return { visible: true, msUntilSet: w.endMs >= dataEndMs ? null : w.endMs - tMs, msUntilRise: null };
  }
  return { visible: false, msUntilSet: null, msUntilRise: w ? w.startMs - tMs : null };
}

/** Start of the next window that begins strictly after tMs (the next rise). */
export function nextStart(windows: TimeWindow[], tMs: number): number | null {
  for (let i = firstEndingAfter(windows, tMs); i < windows.length; i++) {
    if (windows[i].startMs > tMs) return windows[i].startMs;
  }
  return null;
}

const DAY_MS = 86_400_000;

/**
 * The curated opening: the first sunrise after fromMs at which the Earth is already in the
 * sky and stays there for at least a day, so both bodies are on screen together.
 */
export function findFeaturedMoment(site: SiteWindows, fromMs: number): number | null {
  for (const sunWindow of site.sun) {
    if (sunWindow.startMs <= fromMs) continue;
    const earth = site.earth[firstEndingAfter(site.earth, sunWindow.startMs)];
    if (earth && earth.startMs <= sunWindow.startMs && earth.endMs - sunWindow.startMs >= DAY_MS) {
      return sunWindow.startMs;
    }
  }
  return null;
}

export interface WindowCache {
  /** Windows for the whole data period; computed on first use, then remembered. */
  get(siteId: string): SiteWindows;
  has(siteId: string): boolean;
  countdown(siteId: string, body: Body, tMs: number): Countdown;
}

export function createWindowCache(engine: Engine): WindowCache {
  const cache = new Map<string, SiteWindows>();
  const { startMs, endMs } = engine.coverage;

  function get(siteId: string): SiteWindows {
    let entry = cache.get(siteId);
    if (!entry) {
      entry = {
        sun: engine.windows(siteId, 'sun', startMs, endMs),
        earth: engine.windows(siteId, 'earth', startMs, endMs),
      };
      cache.set(siteId, entry);
    }
    return entry;
  }

  return {
    get,
    has: (siteId) => cache.has(siteId),
    countdown: (siteId, body, tMs) => countdownFromWindows(get(siteId)[body], tMs, endMs),
  };
}
