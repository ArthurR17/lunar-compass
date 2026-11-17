import { IANA_TIME_ZONES } from './ianaTimeZones';

export const DEFAULT_TIME_ZONE = 'UTC';
export const BRASILIA_TIME_ZONE = 'America/Sao_Paulo';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function supportedTimeZones(): string[] {
  const browser = Intl.supportedValuesOf?.('timeZone') ?? [];
  const geographic = new Set(browser);
  for (const id of IANA_TIME_ZONES) {
    if (!geographic.has(id) && readTimeZone(id) === id) geographic.add(id);
  }
  const fixed = Array.from({ length: 27 }, (_, index) => index - 12)
    .filter((hours) => hours !== 0)
    .map((hours) => `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}`);
  return [...new Set([
    DEFAULT_TIME_ZONE, BRASILIA_TIME_ZONE,
    ...[...geographic].sort(),
    ...fixed,
  ])];
}

export function readTimeZone(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

interface CivilTimeResolution {
  instants: number[];
  compatible: number;
}

export interface ReferenceTimeZone {
  id: string;
  /** Local calendar fields encoded as a Date whose fields are read with getUTC*. */
  civilDate(instant: number): Date;
  resolveCivilTime(civilMs: number): CivilTimeResolution;
  addDays(instant: number, days: number): number;
}

export function createTimeZone(id: string): ReferenceTimeZone {
  const parts = id === DEFAULT_TIME_ZONE ? null : new Intl.DateTimeFormat('en', {
    timeZone: id, calendar: 'iso8601', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });

  function civilDate(instant: number): Date {
    const date = new Date(instant);
    if (!parts) return date;
    const fields = Object.fromEntries(parts.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
    const civil = new Date(0);
    civil.setUTCFullYear(fields.year, fields.month - 1, fields.day);
    civil.setUTCHours(fields.hour, fields.minute, fields.second, date.getUTCMilliseconds());
    return civil;
  }

  function resolveCivilTime(civilMs: number): CivilTimeResolution {
    if (!parts) return { instants: [civilMs], compatible: civilMs };
    // Sample either side of the possible UTC instants to capture both offsets at a change.
    const offsets = new Set([-36 * HOUR, 0, 36 * HOUR].map((delta) => {
      const sample = civilMs + delta;
      return civilDate(sample).getTime() - sample;
    }));
    if (offsets.size === 1) {
      const instant = civilMs - offsets.values().next().value!;
      return { instants: [instant], compatible: instant };
    }
    const candidates = [...offsets].map((offset) => {
      const instant = civilMs - offset;
      return { instant, civil: civilDate(instant).getTime() };
    }).sort((a, b) => a.instant - b.instant);
    const instants = candidates.filter((candidate) => candidate.civil === civilMs).map((candidate) => candidate.instant);
    // On a fold use the earlier instant. On a gap advance by the offset change.
    const after = candidates.find((candidate) => candidate.civil > civilMs);
    return { instants, compatible: instants[0] ?? after?.instant ?? candidates[0].instant };
  }

  function addDays(instant: number, days: number): number {
    if (!parts || days === 0) return instant + days * DAY;
    return resolveCivilTime(civilDate(instant).getTime() + days * DAY).compatible;
  }

  return { id, civilDate, resolveCivilTime, addDays };
}

export const UTC = createTimeZone(DEFAULT_TIME_ZONE);

export function calendarTicks(start: number, end: number, interval: number, zone: ReferenceTimeZone) {
  const padding = zone.id === DEFAULT_TIME_ZONE ? 0 : DAY;
  const first = Math.ceil((zone.civilDate(start).getTime() - padding) / interval) * interval;
  const last = zone.civilDate(end).getTime() + padding;
  const result: Array<{ instant: number; civil: Date }> = [];
  for (let wall = first; wall <= last; wall += interval) {
    const { instants, compatible } = zone.resolveCivilTime(wall);
    // A date whose midnight jumps forward still has a first valid time on that date.
    if (!instants.length && interval === DAY &&
        Math.floor(zone.civilDate(compatible).getTime() / DAY) === Math.floor(wall / DAY)) {
      instants.push(compatible);
    }
    for (const instant of instants) {
      if (instant >= start && instant <= end) result.push({ instant, civil: new Date(wall) });
    }
  }
  return result.sort((a, b) => a.instant - b.instant);
}
