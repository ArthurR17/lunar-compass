import { describe, expect, it } from 'vitest';
import { formatDateTime, fromInputValue, toInputValue } from '../../src/app/format';
import { delayedStart, summarizeFromWindows } from '../../src/app/scenarios';
import { calendarTicks, createTimeZone, supportedTimeZones } from '../../src/app/timeZone';

const at = (iso: string) => Date.parse(iso);
const HOUR = 3_600_000;

describe('reference time zone', () => {
  it('includes UTC and Brasília in the browser’s geographic zones', () => {
    const ids = supportedTimeZones();
    expect(ids.slice(0, 2)).toEqual(['UTC', 'America/Sao_Paulo']);
    expect(ids).toContain('Asia/Kathmandu');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('round-trips an instant through a Brazilian civil date, including a day boundary', () => {
    const zone = createTimeZone('America/Sao_Paulo');
    const time = at('2027-03-14T01:15:30Z');
    expect(formatDateTime(time, true, zone)).toBe('13 Mar 2027, 22:15:30 UTC−03:00');
    expect(toInputValue(time, true, zone)).toBe('2027-03-13T22:15:30');
    expect(fromInputValue('2027-03-13T22:15:30', zone)).toBe(time);
  });

  it('preserves the wall time across short and long days', () => {
    const zone = createTimeZone('America/New_York');
    expect(zone.addDays(at('2027-03-13T17:00:00Z'), 1)).toBe(at('2027-03-14T16:00:00Z'));
    expect(zone.addDays(at('2027-11-06T16:00:00Z'), 1)).toBe(at('2027-11-07T17:00:00Z'));
    expect(zone.addDays(at('2027-11-07T17:00:00.456Z'), -1)).toBe(at('2027-11-06T16:00:00.456Z'));
  });

  it('advances a skipped time and preserves either occurrence of a repeated time when already selected', () => {
    const zone = createTimeZone('America/New_York');
    expect(fromInputValue('2027-03-14T02:30', zone)).toBe(at('2027-03-14T07:30:00Z'));
    const first = at('2027-11-07T05:30:00Z');
    const second = at('2027-11-07T06:30:00Z');
    expect(fromInputValue('2027-11-07T01:30', zone)).toBe(first);
    expect(fromInputValue('2027-11-07T01:30', zone, at('2027-01-15T06:30:00Z'))).toBe(first);
    expect(fromInputValue('2027-11-07T01:30', zone, second)).toBe(second);
  });

  it('uses the same civil boundaries for delay comparisons and mission totals', () => {
    const zone = createTimeZone('America/New_York');
    const startMs = at('2027-03-13T17:00:00Z');
    const endMs = at('2027-04-01T00:00:00Z');
    expect(delayedStart(startMs, 'day', endMs, zone).startMs).toBe(at('2027-03-14T16:00:00Z'));
    const sun = [{ startMs, endMs }];
    const summary = summarizeFromWindows({ sun, earth: [] }, startMs, 7, endMs, zone);
    expect(summary.windowHours).toBe(167);
    expect(summary.sunHours).toBe(167);
  });

  it('handles a half-hour DST gap and a skipped civil date', () => {
    expect(fromInputValue('2027-10-03T02:15', createTimeZone('Australia/Lord_Howe'))).toBe(at('2027-10-02T15:45:00Z'));
    expect(fromInputValue('2011-12-30T12:00', createTimeZone('Pacific/Apia'))).toBe(at('2011-12-30T22:00:00Z'));
  });

  it('anchors hourly ticks to local hours even when the UTC offset includes minutes', () => {
    const zone = createTimeZone('Asia/Kathmandu');
    const ticks = calendarTicks(at('2027-03-14T00:00:00Z'), at('2027-03-14T03:00:00Z'), HOUR, zone);
    expect(ticks.map(({ instant }) => instant)).toEqual([
      at('2027-03-14T00:15:00Z'), at('2027-03-14T01:15:00Z'), at('2027-03-14T02:15:00Z'),
    ]);
  });

  it('draws both repeated hours and no nonexistent hour on the time axis', () => {
    const zone = createTimeZone('America/New_York');
    const getHours = (from: string, to: string) =>
      calendarTicks(at(from), at(to), HOUR, zone).map(({ civil }) => civil.getUTCHours());
    expect(getHours('2027-03-14T05:00:00Z', '2027-03-14T09:00:00Z')).toEqual([0, 1, 3, 4, 5]);
    expect(getHours('2027-11-07T04:00:00Z', '2027-11-07T08:00:00Z')).toEqual([0, 1, 1, 2, 3]);
    expect(getHours('2027-11-07T05:30:00Z', '2027-11-07T07:00:00Z')).toEqual([1, 2]);
  });
});
