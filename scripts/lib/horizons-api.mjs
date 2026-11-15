// Minimal client for the public JPL Horizons API (https://ssd-api.jpl.nasa.gov/doc/horizons.html).
// Only used by data scripts, never by the browser app.

const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

/** Parse "2026-Nov-14 00:00" (UTC) into epoch milliseconds. */
export function parseHorizonsDate(text) {
  const m = /^(\d{4})-([A-Za-z]{3})-(\d{2}) (\d{2}):(\d{2})/.exec(text.trim());
  if (!m) throw new Error(`Unrecognized Horizons date: "${text}"`);
  return Date.UTC(Number(m[1]), MONTHS[m[2]], Number(m[3]), Number(m[4]), Number(m[5]));
}

/** Run an observer-table query and return the CSV rows between $$SOE and $$EOE as string arrays. */
export async function horizonsObserverTable(params) {
  const query = new URLSearchParams({
    format: 'text',
    OBJ_DATA: "'NO'",
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'OBSERVER'",
    CSV_FORMAT: "'YES'",
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, `'${v}'`])),
  });
  const res = await fetch(`${API}?${query}`);
  if (!res.ok) throw new Error(`Horizons HTTP ${res.status}`);
  const text = await res.text();
  const start = text.indexOf('$$SOE');
  const end = text.indexOf('$$EOE');
  if (start < 0 || end < 0) throw new Error(`Horizons returned no table:\n${text.slice(0, 1500)}`);
  return text
    .slice(start + 5, end)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(',').map((cell) => cell.trim()));
}
