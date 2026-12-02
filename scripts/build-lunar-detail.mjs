// Crop the original NASA LOLA 80 m product around curated sites for the optional view.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { loadLolaGrid, MOON_RADIUS_M, polarStereoPixel } from './lib/horizon-math.mjs';

const grid = await loadLolaGrid('data-raw/lola/ldem_80s_80m');
const { sites } = JSON.parse(await readFile('data/sites.json', 'utf8'));
const output = 'public/lunar-surface/elevation';
const margin = Math.ceil(32_000 / grid.scaleM);
await mkdir(output, { recursive: true });
const manifest = [];

for (const { id, latDeg, lonDeg } of sites) {
  const center = polarStereoPixel(latDeg, lonDeg, grid);
  const left = Math.max(0, Math.floor(center.sample) - margin);
  const top = Math.max(0, Math.floor(center.line) - margin);
  const samples = Math.min(grid.samples, Math.ceil(center.sample) + margin + 1) - left;
  const lines = Math.min(grid.lines, Math.ceil(center.line) + margin + 1) - top;
  const name = `${id}.bin.gz`;
  const bytes = lines * samples * 2;
  const raw = Buffer.alloc(bytes);
  for (let row = 0; row < lines; row++) {
    for (let col = 0; col < samples; col++) {
      const index = (top + row) * grid.samples + left + col;
      raw.writeInt16LE(Math.round(grid.radiusAt(index) - MOON_RADIUS_M), 2 * (row * samples + col));
    }
  }
  await writeFile(`${output}/${name}`, gzipSync(raw, { level: 9 }));
  manifest.push({
    name, lines, samples, scaleM: grid.scaleM, heightUnitM: 1, referenceRadiusM: MOON_RADIUS_M, bytes,
    lineOffset: grid.lineOffset - top, sampleOffset: grid.sampleOffset - left,
  });
}

await writeFile(`${output}/index.json`, JSON.stringify(manifest, null, 2) + '\n');
