// Builds the reduced terrain model the browser downloads on demand for custom points:
// the LOLA 120 m south polar map (75 S to the pole) averaged in 2 x 2 blocks -> 240 m per pixel.
// Output: public/terrain/south-240m.bin (16-bit little-endian, half-meter units above 1737.4 km)
//         public/terrain/south-240m.json (layout of the grid)
// Needs data-raw/lola/ldem_75s_120m.{img,lbl} (see docs/SOURCES.md).
import { writeFile, mkdir } from 'node:fs/promises';
import { loadLolaGrid } from './lib/horizon-math.mjs';
import { downsampleGrid } from './lib/reduced-terrain.mjs';

const FACTOR = 2;
const full = await loadLolaGrid('data-raw/lola/ldem_75s_120m');
const grid = downsampleGrid(full, FACTOR);
await mkdir('public/terrain', { recursive: true });
await writeFile('public/terrain/south-240m.bin', Buffer.from(grid.heights.buffer, grid.heights.byteOffset, grid.heights.byteLength));
const meta = {
  source: 'LRO LOLA LDEM_75S_120M (LRO-L-LOLA-4-GDR-V1.0), averaged in 2 x 2 blocks',
  projection: 'south polar stereographic, longitude 0 up, 90 E right, sphere of 1737.4 km',
  lines: grid.lines,
  samples: grid.samples,
  scaleM: grid.scaleM,
  lineOffset: grid.lineOffset,
  sampleOffset: grid.sampleOffset,
  heightUnitM: 0.5,
  referenceRadiusM: 1_737_400,
  minLatitudeDeg: -90,
  maxLatitudeDeg: -75,
  bytes: grid.heights.byteLength,
};
await writeFile('public/terrain/south-240m.json', JSON.stringify(meta, null, 2));
console.log(`south-240m.bin: ${grid.samples} x ${grid.lines}, ${(meta.bytes / 1e6).toFixed(1)} MB`);
