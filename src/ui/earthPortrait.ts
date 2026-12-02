import { earthSurface, earthTextureUv, earthView, readEarthAttitudes } from '../app/earthPortrait';
import type { SiteData, SkyState } from '../engine/index';

export interface EarthPortrait {
  disc(band: 'a' | 'b', site: SiteData, sky: SkyState, diameterPx: number): HTMLCanvasElement | undefined;
}

interface DiscCache {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  pixels?: ImageData;
  key?: string;
}

function canvasContext(width: number, height: number, read = false): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: read });
  if (!ctx) throw new Error('Earth portrait requires a 2D canvas');
  return ctx;
}

export async function loadEarthPortrait(signal: AbortSignal): Promise<EarthPortrait> {
  const base = `${import.meta.env.BASE_URL}earth-portrait/`;
  const get = async (file: string) => {
    const response = await fetch(base + file, { signal });
    if (!response.ok) throw new Error(`Earth portrait: ${file} (HTTP ${response.status})`);
    return response;
  };
  const [table, image] = await Promise.all([
    get('attitude.bin').then((response) => response.arrayBuffer()),
    get('blue-marble.webp').then((response) => response.blob()),
  ]);
  signal.throwIfAborted();
  const attitudeAt = readEarthAttitudes(table);
  const bitmap = await createImageBitmap(image);
  let texture: ImageData;
  try {
    signal.throwIfAborted();
    const ctx = canvasContext(bitmap.width, bitmap.height, true);
    ctx.drawImage(bitmap, 0, 0);
    texture = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }

  const caches = new Map<'a' | 'b', DiscCache>();
  return {
    disc(band, site, sky, diameterPx) {
      // Use finer rasters only when the user zooms in. The land map turns less than 0.07° in 15 seconds.
      const size = diameterPx <= 48 ? 48 : diameterPx <= 96 ? 96 : 192;
      const key = `${site.latDeg}/${site.lonDeg}/${site.elevationM}/${Math.floor(sky.tMs / 15_000)}/${size}`;
      let cache = caches.get(band);
      if (cache?.key === key) return cache.canvas;
      const attitude = attitudeAt(sky.tMs);
      if (!attitude) return undefined;
      if (!cache) {
        const ctx = canvasContext(size, size);
        cache = { canvas: ctx.canvas, ctx };
        caches.set(band, cache);
      }
      if (!cache.pixels || cache.pixels.width !== size) {
        cache.canvas.width = cache.canvas.height = size;
        cache.pixels = cache.ctx.createImageData(size, size);
      }
      const { right, up, towardObserver, sun } = earthView(attitude, site, sky.earth);
      const q = Math.sin(sky.earth.angularRadiusDeg * Math.PI / 180);
      const pixels = cache.pixels;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const surface = earthSurface(2 * (x + 0.5) / size - 1, 1 - 2 * (y + 0.5) / size, q);
          if (!surface) continue;
          const [sx, sy, sz] = surface;
          const normal: [number, number, number] = [
            right[0] * sx + up[0] * sy + towardObserver[0] * sz,
            right[1] * sx + up[1] * sy + towardObserver[1] * sz,
            right[2] * sx + up[2] * sy + towardObserver[2] * sz,
          ];
          const [u, v] = earthTextureUv(normal);
          const source = (Math.min(texture.height - 1, Math.floor(v * texture.height)) * texture.width + Math.floor(u * texture.width)) * 4;
          const target = (y * size + x) * 4;
          const illumination = normal[0] * sun[0] + normal[1] * sun[1] + normal[2] * sun[2];
          // A faint blue silhouette keeps the unlit limb visible. Daylight fades at the terminator.
          const light = Math.max(0, illumination) ** 0.55;
          pixels.data[target] = 3 + texture.data[source] * light;
          pixels.data[target + 1] = 6 + texture.data[source + 1] * light;
          pixels.data[target + 2] = 12 + texture.data[source + 2] * light;
          pixels.data[target + 3] = 255;
        }
      }
      cache.ctx.putImageData(pixels, 0, 0);
      cache.key = key;
      return cache.canvas;
    },
  };
}
