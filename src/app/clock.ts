// The animation clock. Cap frame delays and keep the simulation inside the data period.

export const REAL_TIME_SPEED = 1000;

/** Read wall time directly so throttled frames or a background tab cannot make the live sky lag. */
export function liveClock(nowMs: number, limits: { startMs: number; endMs: number }): { tMs: number; available: boolean } {
  return {
    tMs: Math.min(limits.endMs, Math.max(limits.startMs, nowMs)),
    available: nowMs >= limits.startMs && nowMs < limits.endMs,
  };
}

/** Real milliseconds to count for this frame: never negative, and at most 100 ms after a long pause. */
export function frameDelta(nowMs: number, lastFrameMs: number): number {
  return Math.min(100, Math.max(0, nowMs - lastFrameMs));
}

/** Move the simulated time forward, looping at the end of the data. */
export function advanceClock(
  tMs: number,
  dtMs: number,
  speedMsPerSecond: number,
  limits: { startMs: number; endMs: number },
): { tMs: number; wrapped: boolean } {
  const next = tMs + (Math.max(0, dtMs) / 1000) * speedMsPerSecond;
  if (next < limits.endMs) return { tMs: Math.max(limits.startMs, next), wrapped: false };
  const span = limits.endMs - limits.startMs;
  return { tMs: span > 0 ? limits.startMs + (next - limits.endMs) % span : limits.startMs, wrapped: true };
}
