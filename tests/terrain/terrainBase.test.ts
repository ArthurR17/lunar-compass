import { describe, expect, it } from 'vitest';
import { terrainBaseUrl } from '../../src/terrain/terrainClient';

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
