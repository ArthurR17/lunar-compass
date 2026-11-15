// File access for the data scripts. The geometry itself lives in horizon-core.mjs so the
// browser can use exactly the same code for custom points.
import { readFile } from 'node:fs/promises';

export * from './horizon-core.mjs';

/** Load a LOLA polar gridded product (PDS3 .lbl + .img, 16-bit little-endian integers). */
export async function loadLolaGrid(basePath) {
  const label = await readFile(`${basePath}.lbl`, 'utf8');
  const num = (key) => {
    const m = new RegExp(`^\\s*${key}\\s*=\\s*([-+0-9.eE]+)`, 'm').exec(label);
    if (!m) throw new Error(`Label ${basePath}.lbl has no ${key}`);
    return Number(m[1]);
  };
  const lines = num('LINES');
  const samples = num('LINE_SAMPLES');
  const scaling = num('SCALING_FACTOR');
  const offset = num('OFFSET');
  if (num('SAMPLE_BITS') !== 16 || !/SAMPLE_TYPE\s*=\s*LSB_INTEGER/.test(label)) {
    throw new Error(`Unexpected sample format in ${basePath}.lbl`);
  }
  const buffer = await readFile(`${basePath}.img`);
  if (buffer.byteLength !== lines * samples * 2) throw new Error(`Unexpected size for ${basePath}.img`);
  const dn = new Int16Array(buffer.buffer, buffer.byteOffset, lines * samples);
  return {
    name: basePath.split('/').pop(),
    lines,
    samples,
    scaleM: num('MAP_SCALE'),
    lineOffset: num('LINE_PROJECTION_OFFSET'),
    sampleOffset: num('SAMPLE_PROJECTION_OFFSET'),
    radiusAt: (i) => dn[i] * scaling + offset,
  };
}
