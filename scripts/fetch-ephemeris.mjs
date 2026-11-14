// Downloads from JPL Horizons, once, everything the app needs to know about where the Sun
// and the Earth are relative to the Moon: the sub-solar point and the sub-Earth point in the
// Moon's body-fixed frame (MOON_ME), plus distances. From these the engine computes the sky
// of ANY lunar site (no per-site download needed).
//
// Output: public/data/ephemeris.json (hourly, ~13 months).
import { writeFile, mkdir } from 'node:fs/promises';
import { horizonsObserverTable, parseHorizonsDate } from './lib/horizons-api.mjs';

const AU_KM = 149597870.7;
const START = '2026-11-14 00:00';
const STOP = '2027-12-15 00:00';
const STEP_MIN = 60;

const rows = await horizonsObserverTable({
  COMMAND: '301', // target: Moon
  CENTER: '500@399', // observer: Earth geocenter
  START_TIME: START,
  STOP_TIME: STOP,
  STEP_SIZE: `${STEP_MIN} m`,
  QUANTITIES: '14,15,19,20', // sub-observer lon/lat, sub-solar lon/lat, Sun range, observer range
});

const round = (v, d) => Number(v.toFixed(d));
const out = {
  source: 'NASA/JPL Horizons API (DE441), target Moon (301), observer geocenter (500@399), quantities 14,15,19,20',
  frame: 'MOON_ME, east-positive longitude in degrees',
  generatedAt: new Date().toISOString(),
  t0Ms: parseHorizonsDate(rows[0][0]),
  stepMs: STEP_MIN * 60_000,
  count: rows.length,
  earthLon: [],
  earthLat: [],
  earthDistKm: [],
  sunLon: [],
  sunLat: [],
  sunDistKm: [],
};

rows.forEach((r, i) => {
  // columns: date, flag, flag, ObsSub-LON, ObsSub-LAT, SunSub-LON, SunSub-LAT, r, rdot, delta, deldot
  const t = parseHorizonsDate(r[0]);
  if (t !== out.t0Ms + i * out.stepMs) throw new Error(`Unexpected time step at row ${i}: ${r[0]}`);
  const values = [r[3], r[4], r[5], r[6], r[7], r[9]].map(Number);
  if (values.some((v) => !Number.isFinite(v))) throw new Error(`Bad numbers at row ${i}: ${r.join(',')}`);
  out.earthLon.push(round(values[0], 5));
  out.earthLat.push(round(values[1], 5));
  out.sunLon.push(round(values[2], 5));
  out.sunLat.push(round(values[3], 5));
  out.sunDistKm.push(Math.round(values[4] * AU_KM));
  out.earthDistKm.push(round(values[5] * AU_KM, 1));
});

await mkdir('public/data', { recursive: true });
const json = JSON.stringify(out);
await writeFile('public/data/ephemeris.json', json);
console.log(`ephemeris.json: ${rows.length} rows, ${(json.length / 1024).toFixed(0)} KB, ${rows[0][0]} -> ${rows.at(-1)[0]}`);
