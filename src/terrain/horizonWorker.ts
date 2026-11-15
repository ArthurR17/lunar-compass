/// <reference lib="webworker" />
// Runs off the main thread: downloads the reduced terrain model once (29 MB, with progress)
// and computes the horizon of a custom point, so the animation never stalls.
import type { TerrainGrid } from '../../scripts/lib/horizon-core.mjs';
import { computeTerrainHorizon, gridFromHeights, type TerrainMeta } from './terrainGrid';

export interface HorizonRequest {
  id: number;
  latDeg: number;
  lonDeg: number;
  /** Folder that holds south-240m.json and south-240m.bin. */
  baseUrl: string;
}

export type HorizonReply =
  | { id: number; type: 'progress'; stage: 'download' | 'compute'; fraction: number }
  | { id: number; type: 'done'; elevDeg: number[]; azStepDeg: number; elevationM: number }
  | { id: number; type: 'error'; message: string };

let gridPromise: Promise<TerrainGrid> | null = null;

async function loadGrid(baseUrl: string, onProgress: (fraction: number) => void): Promise<TerrainGrid> {
  const metaResponse = await fetch(`${baseUrl}south-240m.json`);
  if (!metaResponse.ok) throw new Error(`Terrain description not found (HTTP ${metaResponse.status})`);
  const meta = (await metaResponse.json()) as TerrainMeta;
  const response = await fetch(`${baseUrl}south-240m.bin`);
  if (!response.ok || !response.body) throw new Error(`Terrain model not found (HTTP ${response.status})`);

  const bytes = new Uint8Array(meta.bytes);
  const reader = response.body.getReader();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (received + value.length > bytes.length) throw new Error('Terrain model is larger than described');
    bytes.set(value, received);
    received += value.length;
    onProgress(received / meta.bytes);
  }
  if (received !== meta.bytes) throw new Error('Terrain model download was incomplete');
  return gridFromHeights(meta, new Int16Array(bytes.buffer));
}

self.onmessage = async (event: MessageEvent<HorizonRequest>) => {
  const { id, latDeg, lonDeg, baseUrl } = event.data;
  const post = (reply: HorizonReply) => (self as DedicatedWorkerGlobalScope).postMessage(reply);
  try {
    let lastSent = -1;
    const progress = (stage: 'download' | 'compute') => (fraction: number) => {
      // Report whole percents only, to keep the message traffic small.
      const percent = Math.floor(fraction * 100);
      if (percent !== lastSent) {
        lastSent = percent;
        post({ id, type: 'progress', stage, fraction });
      }
    };
    gridPromise ??= loadGrid(baseUrl, progress('download'));
    let grid: TerrainGrid;
    try {
      grid = await gridPromise;
    } catch (error) {
      gridPromise = null; // allow another try later
      throw error;
    }
    lastSent = -1;
    const terrain = computeTerrainHorizon(grid, latDeg, lonDeg, progress('compute'));
    post({ id, type: 'done', ...terrain });
  } catch (error) {
    post({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
