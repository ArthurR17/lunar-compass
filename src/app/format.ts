const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n: number) => String(n).padStart(2, '0');

/** "5d 19h 02m", "7h 05m" or "42m". Rounds down, never negative. */
export function formatCountdown(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60_000));
  const d = Math.floor(totalMinutes / 1440);
  const h = Math.floor((totalMinutes % 1440) / 60);
  const m = totalMinutes % 60;
  if (d > 0) return `${d}d ${pad2(h)}h ${pad2(m)}m`;
  if (h > 0) return `${h}h ${pad2(m)}m`;
  return `${m}m`;
}

/** "15 Nov 2026" in UTC. */
export function formatUtcDate(tMs: number): string {
  const d = new Date(tMs);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "15 Nov 2026, 11:15 UTC". */
export function formatUtc(tMs: number): string {
  const d = new Date(tMs);
  return `${formatUtcDate(tMs)}, ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;
}

/** Value for <input type="datetime-local">, read and written as UTC. */
export function toInputValue(tMs: number): string {
  return new Date(tMs).toISOString().slice(0, 16);
}

export function fromInputValue(value: string): number | null {
  if (!value) return null;
  const tMs = Date.parse(`${value.length === 16 ? `${value}:00` : value}Z`);
  return Number.isFinite(tMs) ? tMs : null;
}
