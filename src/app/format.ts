import { getLanguage, t } from './i18n';
import { BRASILIA_TIME_ZONE, UTC, type ReferenceTimeZone } from './timeZone';

const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  'pt-BR': ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
};
const pad2 = (n: number) => String(n).padStart(2, '0');

export const monthLabel = (month: number): string => MONTHS[getLanguage()][month];

export function timeZoneName(id: string): string {
  if (id === BRASILIA_TIME_ZONE) return t('Brasília time');
  const fixed = /^Etc\/GMT([+-])(\d+)$/.exec(id);
  return fixed ? `UTC${fixed[1] === '+' ? '−' : '+'}${fixed[2].padStart(2, '0')}:00` : id.replaceAll('_', ' ');
}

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

export function formatDate(tMs: number, zone = UTC): string {
  const d = zone.civilDate(tMs);
  return `${d.getUTCDate()} ${monthLabel(d.getUTCMonth())} ${d.getUTCFullYear()}`;
}

export function formatDateTime(tMs: number, includeSeconds = false, zone = UTC): string {
  const d = zone.civilDate(tMs);
  const seconds = includeSeconds ? `:${pad2(d.getUTCSeconds())}` : '';
  const offsetSeconds = (d.getTime() - Math.trunc(tMs)) / 1000;
  const offset = Math.abs(offsetSeconds);
  const remainder = offset % 60;
  const sign = offsetSeconds < 0 ? '−' : '+';
  const suffix = offset === 0 ? 'UTC' : `UTC${sign}${pad2(Math.floor(offset / 3600))}:${pad2(Math.floor(offset / 60) % 60)}${remainder ? `:${pad2(remainder)}` : ''}`;
  const date = `${d.getUTCDate()} ${monthLabel(d.getUTCMonth())} ${d.getUTCFullYear()}`;
  return `${date}, ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}${seconds} ${suffix}`;
}

export function formatUtc(tMs: number, includeSeconds = false): string {
  return formatDateTime(tMs, includeSeconds, UTC);
}

/** A datetime-local input holds civil fields in the selected time zone. */
export function toInputValue(tMs: number, includeSeconds = false, zone = UTC): string {
  return zone.civilDate(tMs).toISOString().slice(0, includeSeconds ? 19 : 16);
}

export function fromInputValue(value: string, zone: ReferenceTimeZone = UTC, preferredInstant?: number): number | null {
  if (!value) return null;
  const wall = Date.parse(`${value.length === 16 ? `${value}:00` : value}Z`);
  if (!Number.isFinite(wall)) return null;
  const { instants, compatible } = zone.resolveCivilTime(wall);
  if (instants.length > 1 && preferredInstant !== undefined) {
    const currentWall = zone.civilDate(preferredInstant).getTime();
    const hour = 3_600_000;
    if (Math.floor(currentWall / hour) !== Math.floor(wall / hour)) return compatible;
    const currentOffset = currentWall - Math.trunc(preferredInstant);
    const matchingOffset = wall - currentOffset;
    if (instants.includes(matchingOffset)) return matchingOffset;
  }
  return compatible;
}
