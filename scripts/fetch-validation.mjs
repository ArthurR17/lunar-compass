// Downloads an INDEPENDENT check set from JPL Horizons: the azimuth/elevation of the Sun and
// the Earth as seen by an observer standing on the Moon at some of our sites (Horizons
// "topocentric" mode, CENTER=coord@301). The engine never uses these numbers to compute
// anything; the test suite compares the engine's answers against them.
//
// Output: tests/fixtures/horizons-topocentric.json
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { horizonsObserverTable, parseHorizonsDate } from './lib/horizons-api.mjs';

const AU_KM = 149597870.7;
const SITE_IDS = ['shackleton-peak', 'cabeus-b-peak', 'im1-malapert-a'];
const BODIES = { sun: '10', earth: '399' };
// Start off the hour and use an odd step so the samples fall between ephemeris rows
// and cover every phase of the month across ~13 months.
const START = '2026-11-14 00:30';
const STOP = '2027-12-14 00:00';
const STEP = '3187 m';

const { sites } = JSON.parse(await readFile('data/sites.json', 'utf8'));
const cases = [];
for (const id of SITE_IDS) {
  const site = sites.find((s) => s.id === id);
  for (const [body, command] of Object.entries(BODIES)) {
    const rows = await horizonsObserverTable({
      COMMAND: command,
      CENTER: 'coord@301',
      COORD_TYPE: 'GEODETIC',
      SITE_COORD: `${site.lonDeg},${site.latDeg},0`,
      START_TIME: START,
      STOP_TIME: STOP,
      STEP_SIZE: STEP,
      QUANTITIES: '4,13,20', // azimuth/elevation, angular diameter, range
    });
    // columns: date, solar flag, interferer flag, az, el, ang-diam(arcsec), delta(AU), deldot
    const samples = rows.map((r) => [
      parseHorizonsDate(r[0]),
      Number(r[3]),
      Number(r[4]),
      Number(r[5]),
      Number(r[6]) * AU_KM,
    ]);
    if (samples.some((s) => s.some((v) => !Number.isFinite(v)))) throw new Error(`Bad row for ${id}/${body}`);
    cases.push({ siteId: id, latDeg: site.latDeg, lonDeg: site.lonDeg, altKm: 0, body, samples });
    console.log(`${id} ${body}: ${samples.length} samples`);
  }
}

await mkdir('tests/fixtures', { recursive: true });
await writeFile(
  'tests/fixtures/horizons-topocentric.json',
  JSON.stringify({
    source: 'NASA/JPL Horizons API, observer on the lunar surface (CENTER=coord@301, GEODETIC), quantities 4,13,20, airless apparent az/el',
    columns: ['tMs', 'azDeg', 'elDeg', 'angDiamArcsec', 'rangeKm'],
    generatedAt: new Date().toISOString(),
    cases,
  }),
);
