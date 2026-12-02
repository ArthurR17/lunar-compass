import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTerrainClient, SupersededError, terrainBaseUrl } from '../../src/terrain/terrainClient';
import type { HorizonReply, HorizonRequest } from '../../src/terrain/horizonWorker';

// The Web Worker resolves relative addresses against its own script (assets/…), so the folder of
// the terrain files must reach it as an absolute address resolved against the page.
describe('terrainBaseUrl', () => {
  it('resolves the relative build base against the page, inside a subfolder', () => {
    expect(terrainBaseUrl('./', 'https://arthurr17.github.io/lunar-compass/')).toBe('https://arthurr17.github.io/lunar-compass/terrain/');
  });

  it('keeps the subfolder when the page address names a file or carries a query', () => {
    expect(terrainBaseUrl('./', 'https://arthurr17.github.io/lunar-compass/index.html?x=1')).toBe('https://arthurr17.github.io/lunar-compass/terrain/');
  });

  it('works with the root base used by the development server', () => {
    expect(terrainBaseUrl('/', 'http://localhost:5173/')).toBe('http://localhost:5173/terrain/');
  });
});

describe('terrain request cancellation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('discards progress and results after cancellation and accepts a later request', async () => {
    const requests: HorizonRequest[] = [];
    let receive!: (event: { data: HorizonReply }) => void;
    vi.stubGlobal('Worker', class {
      set onmessage(handler: typeof receive) { receive = handler; }
      postMessage(request: HorizonRequest) { requests.push(request); }
    });

    const client = createTerrainClient('https://example.test/terrain/');
    const progress = vi.fn();
    const cancelled = client.horizon(-85, 31, progress);
    // A selection outside the polar cap cancels without starting another request.
    client.cancel();
    const terrain = { elevDeg: [1, 1, 1, 1], azStepDeg: 90, elevationM: 20 };
    receive({ data: { id: requests[0].id, type: 'progress', stage: 'compute', fraction: 0.5 } });
    receive({ data: { id: requests[0].id, type: 'done', ...terrain } });
    await expect(cancelled).rejects.toBeInstanceOf(SupersededError);
    expect(progress).not.toHaveBeenCalled();

    const current = client.horizon(-82, 43, progress);
    receive({ data: { id: requests[1].id, type: 'done', ...terrain } });
    await expect(current).resolves.toEqual(terrain);
  });
});
