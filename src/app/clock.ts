// The animation clock. Kept apart from the drawing loop so its two guarantees can be tested:
// time never runs backwards because of an odd browser timestamp, and it never leaves the data period.

/** Real milliseconds to count for this frame: never negative, and at most 100 ms after a long pause. */
export function frameDelta(nowMs: number, lastFrameMs: number): number {
  return Math.min(100, Math.max(0, nowMs - lastFrameMs));
}

/** Move the simulated time forward and hold it inside [startMs, endMs]. */
export function advanceClock(
  tMs: number,
  dtMs: number,
  speedMsPerSecond: number,
  limits: { startMs: number; endMs: number },
): { tMs: number; ended: boolean } {
  const next = tMs + (Math.max(0, dtMs) / 1000) * speedMsPerSecond;
  if (next >= limits.endMs) return { tMs: limits.endMs, ended: true };
  return { tMs: Math.max(limits.startMs, next), ended: false };
}
