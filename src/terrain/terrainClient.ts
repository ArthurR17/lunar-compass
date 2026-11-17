// Main-thread side of the terrain worker. Nothing is downloaded until the first request.
import type { ComputedTerrain } from '../app/customSite';
import type { HorizonReply, HorizonRequest } from './horizonWorker';

export interface TerrainProgress {
  stage: 'download' | 'compute';
  fraction: number;
}

export interface TerrainClient {
  /** Horizon of a point in the south polar cap. Only the latest request is answered; older ones reject as superseded. */
  horizon(latDeg: number, lonDeg: number, onProgress: (p: TerrainProgress) => void): Promise<ComputedTerrain>;
  /** Discard the pending result without throwing away the worker's cached terrain grid. */
  cancel(): void;
}

/**
 * Absolute address of the folder that holds the terrain files. The Worker resolves relative
 * addresses against its own script (assets/…), not the page, so resolve against the page here.
 */
export function terrainBaseUrl(base: string, pageUrl: string): string {
  return new URL(`${base}terrain/`, pageUrl).href;
}

export class SupersededError extends Error {
  constructor() {
    super('A newer point was requested');
  }
}

export function createTerrainClient(baseUrl: string): TerrainClient {
  let worker: Worker | null = null;
  let nextId = 0;
  let pending: { id: number; resolve: (t: ComputedTerrain) => void; reject: (e: Error) => void; onProgress: (p: TerrainProgress) => void } | null = null;

  function cancel(): void {
    const request = pending;
    pending = null;
    request?.reject(new SupersededError());
  }

  function ensureWorker(): Worker {
    if (worker) return worker;
    worker = new Worker(new URL('./horizonWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<HorizonReply>) => {
      const reply = event.data;
      if (!pending || reply.id !== pending.id) return; // answer to a superseded request
      if (reply.type === 'progress') pending.onProgress({ stage: reply.stage, fraction: reply.fraction });
      else if (reply.type === 'done') {
        pending.resolve({ elevDeg: reply.elevDeg, azStepDeg: reply.azStepDeg, elevationM: reply.elevationM });
        pending = null;
      } else {
        pending.reject(new Error(reply.message));
        pending = null;
      }
    };
    worker.onerror = (event) => {
      pending?.reject(new Error(event.message || 'The terrain worker stopped'));
      pending = null;
    };
    return worker;
  }

  return {
    cancel,
    horizon(latDeg, lonDeg, onProgress) {
      cancel();
      const id = ++nextId;
      const request: HorizonRequest = { id, latDeg, lonDeg, baseUrl };
      return new Promise<ComputedTerrain>((resolve, reject) => {
        pending = { id, resolve, reject, onProgress };
        ensureWorker().postMessage(request);
      });
    },
  };
}
