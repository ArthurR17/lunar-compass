// Prints, for every site, the year-long numbers the product claims depend on.
// Run with: npm run report
import { readFileSync } from 'node:fs';
import { createEngine } from '../src/engine/engine';
import { interpolateEphemeris, topocentric } from '../src/engine/geometry';
import type { Ephemeris, SiteData, TimeWindow } from '../src/engine/types';

const ephemeris: Ephemeris = JSON.parse(readFileSync('public/data/ephemeris.json', 'utf8'));
const sites: SiteData[] = JSON.parse(readFileSync('public/data/sites.json', 'utf8')).sites;
const engine = createEngine({ ephemeris, sites });
const { startMs, endMs } = engine.coverage;
const DAY = 86_400_000;
const totalDays = (endMs - startMs) / DAY;

const days = (ms: number) => ms / DAY;
const longest = (ws: TimeWindow[]) => ws.reduce((m, w) => Math.max(m, w.endMs - w.startMs), 0);
function longestGap(ws: TimeWindow[]) {
  let m = 0;
  let cursor = startMs;
  for (const w of ws) {
    m = Math.max(m, w.startMs - cursor);
    cursor = w.endMs;
  }
  return Math.max(m, endMs - cursor);
}
const pad = (v: string | number, n: number) => String(v).padStart(n);

console.log(`Coverage: ${new Date(startMs).toISOString().slice(0, 10)} to ${new Date(endMs).toISOString().slice(0, 10)} (${totalDays.toFixed(0)} days)`);
console.log('Criterion: center of disc above LOLA terrain horizon, observer 2 m above ground\n');
console.log('site               |  lat   | Sun %  maxEl  longest light  longest dark | Earth %  longest outage');
for (const s of sites) {
  const sun = engine.windows(s.id, 'sun', startMs, endMs);
  const earth = engine.windows(s.id, 'earth', startMs, endMs);
  const sunPct = (sun.reduce((a, w) => a + w.endMs - w.startMs, 0) / (endMs - startMs)) * 100;
  const earthPct = (earth.reduce((a, w) => a + w.endMs - w.startMs, 0) / (endMs - startMs)) * 100;
  let maxEl = -90;
  for (let t = startMs; t <= endMs; t += 3_600_000) maxEl = Math.max(maxEl, engine.skyAt(s.id, t).sun.elDeg);
  console.log(
    `${s.id.padEnd(18)} | ${pad(s.latDeg.toFixed(2), 6)} | ${pad(sunPct.toFixed(1), 5)}  ${pad(maxEl.toFixed(2), 5)}  ${pad(days(longest(sun)).toFixed(1), 9)} d  ${pad(days(longestGap(sun)).toFixed(1), 10)} d | ${pad(earthPct.toFixed(1), 6)}  ${pad(days(longestGap(earth)).toFixed(1), 11)} d`,
  );
}

// Accuracy against the independent Horizons check set.
const fixture = JSON.parse(readFileSync('tests/fixtures/horizons-topocentric.json', 'utf8'));
let worstEl = 0;
let worstAz = 0;
let n = 0;
for (const c of fixture.cases) {
  for (const [tMs, azDeg, elDeg] of c.samples as number[][]) {
    const sub = interpolateEphemeris(ephemeris, tMs)[c.body as 'sun' | 'earth'];
    const got = topocentric({ latDeg: c.latDeg, lonDeg: c.lonDeg, altKm: c.altKm }, sub);
    worstEl = Math.max(worstEl, Math.abs(got.elDeg - elDeg));
    worstAz = Math.max(worstAz, Math.abs(((got.azDeg - azDeg + 540) % 360) - 180) * Math.cos((elDeg * Math.PI) / 180));
    n++;
  }
}
console.log(`\nAgreement with JPL Horizons (topocentric, ${n} samples, 3 sites, Sun and Earth):`);
console.log(`  largest elevation difference: ${worstEl.toFixed(4)} deg | largest azimuth difference (on the sky): ${worstAz.toFixed(4)} deg`);
