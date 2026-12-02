import { viewAxes } from '../app/globe';
import { pixelsPerDegree, type SkyViewport } from '../app/projection';
import { relativeSolarIrradiance, solarDiscSlope, type RenderQuality } from '../app/renderQuality';
import { horizonAt, visibleFraction, type BodyState, type HorizonProfile, type SiteData, type SubPoint } from '../engine/index';
import { createLunarPanoramaShading, lunarTexturePixel, PANORAMA_BANDS, type LunarPanorama } from '../terrain/lunarSurface';
import type { SurfaceReply, SurfaceRequest } from '../terrain/lunarSurfaceWorker';
import { createForegroundRenderer, type ForegroundLighting, type ForegroundRenderer } from './lunarForeground';

export interface SkyTerrainAppearance {
  visualHorizon?: HorizonProfile;
  paint(ctx: CanvasRenderingContext2D, view: SkyViewport, terrainTop: number): void;
}

export interface LunarSurface {
  globe: { image: ImageData; texel(x: number, y: number, z: number): number };
  updateSites(a: SiteData, b: SiteData | undefined, detailed: boolean): void;
  appearance(site: SiteData, band: 'a' | 'b', solar?: TerrainLighting): SkyTerrainAppearance | undefined;
  dispose(): void;
}

interface TerrainLighting {
  timeMs: number;
  sun: SubPoint;
  body: BodyState;
  lightQuality: RenderQuality;
  shadowQuality: RenderQuality;
}

const RAD = Math.PI / 180;
const keyOf = (site: SiteData) => `${site.kind === 'custom' ? 'custom' : site.id}@${site.latDeg},${site.lonDeg}`;

export async function loadLunarSurface(
  signal: AbortSignal, onUpdate: (status: 'loading' | 'ready' | 'error') => void, onRedraw: () => void,
): Promise<LunarSurface> {
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  const assets = new URL('lunar-surface/', base);
  const response = await fetch(new URL('lroc-albedo.webp', assets), { signal });
  if (!response.ok) throw new Error(`Lunar reflectance map unavailable (HTTP ${response.status})`);
  const bitmap = await createImageBitmap(await response.blob());
  let globe: ImageData;
  try {
    signal.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Lunar imagery requires a 2D canvas');
    ctx.drawImage(bitmap, 0, 0);
    globe = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }

  let foreground: ForegroundRenderer | undefined;
  try {
    foreground = createForegroundRenderer(onRedraw);
  } catch (error) {
    console.warn('Falling back to the measured lunar panorama', error);
  }
  if (foreground) {
    try {
      const detail = await fetch(new URL('regolith-detail.webp', assets), { signal });
      if (!detail.ok) throw new Error(`Regolith texture unavailable (HTTP ${detail.status})`);
      const image = await createImageBitmap(await detail.blob());
      try {
        if (!signal.aborted) foreground.setRegolith(image);
      } finally {
        image.close();
      }
    } catch (error) {
      if (!signal.aborted) console.warn('Using procedural regolith detail', error);
    }
  }
  if (signal.aborted) {
    foreground?.dispose();
    signal.throwIfAborted();
  }
  const worker = new Worker(new URL('../terrain/lunarSurfaceWorker.ts', import.meta.url), { type: 'module' });
  const send = (request: SurfaceRequest) => worker.postMessage(request);
  send({ type: 'init', assets: assets.href, terrain: new URL('terrain/', base).href, texture: globe });
  let sites = new Map<string, SiteData>();
  let detailed = false;
  const scenes = new Map<string, Extract<SurfaceReply, { type: 'surface' }>>();
  const details = new Map<string, Extract<SurfaceReply, { type: 'detail' }>>();
  const unavailable = new Set<string>();
  const unavailableDetails = new Set<string>();
  const rasters = new Map<'a' | 'b', {
    key: string;
    shade: ReturnType<typeof createLunarPanoramaShading>;
    fallback?: { context: CanvasRenderingContext2D; pixels: ImageData };
    fallbackKey?: string;
  }>();
  let pending: { key: string; detail: boolean } | undefined;
  let stopped = false;
  let status: 'loading' | 'ready' | 'error' | undefined;

  function publish(next: typeof status): void {
    if (next && status !== next) {
      status = next;
      onUpdate(next);
    }
  }

  function nextSite(): void {
    if (stopped || pending) return;
    for (const [key, site] of sites) {
      if (scenes.has(key) || unavailable.has(key)) continue;
      pending = { key, detail: false };
      publish('loading');
      send({
        type: 'site', key, latDeg: site.latDeg, lonDeg: site.lonDeg, foreground: !!foreground,
        referenceHorizon: site.kind === 'custom' ? undefined : site.horizon,
      });
      return;
    }
    if (detailed && foreground) {
      for (const [key, site] of sites) {
        const scene = scenes.get(key);
        if (!scene?.foreground || details.has(key) || unavailableDetails.has(key)) continue;
        pending = { key, detail: true };
        publish('loading');
        send({
          type: 'detail', key, latDeg: site.latDeg, lonDeg: site.lonDeg, maxTextureSize: foreground.maxTextureSize,
          referenceHorizon: site.kind === 'custom' ? scene.panorama.horizon : site.horizon,
        });
        return;
      }
    }
    publish(unavailable.size ? 'error' : 'ready');
  }

  worker.onmessage = ({ data }: MessageEvent<SurfaceReply>) => {
    if (stopped || data.key !== pending?.key) return;
    const { detail } = pending;
    pending = undefined;
    if (sites.has(data.key)) {
      if (data.type === 'surface') scenes.set(data.key, data);
      else if (data.type === 'detail') {
        if (detailed) details.set(data.key, data);
      }
      else {
        (detail ? unavailableDetails : unavailable).add(data.key);
        console.error(data.message);
      }
    }
    nextSite();
    if (pending && data.type !== 'error') onUpdate('loading');
  };
  worker.onerror = (event) => {
    console.error(event.message);
    stopped = true;
    publish('error');
  };

  return {
    globe: { image: globe, texel: (x, y, z) => globeSurfaceColor(globe, x, y, z) },
    updateSites(a, b, wantsDetail) {
      const keyA = keyOf(a);
      const keyB = b && keyOf(b);
      if (detailed === wantsDetail && sites.has(keyA) && (!keyB || sites.has(keyB)) &&
        sites.size === (keyB && keyB !== keyA ? 2 : 1)) return;
      detailed = wantsDetail;
      sites = new Map([[keyA, a]]);
      if (b && keyB) sites.set(keyB, b);
      for (const key of scenes.keys()) if (!sites.has(key)) scenes.delete(key);
      for (const key of unavailable) if (!sites.has(key)) unavailable.delete(key);
      for (const key of details.keys()) if (!detailed || !sites.has(key)) details.delete(key);
      for (const key of unavailableDetails) if (!detailed || !sites.has(key)) unavailableDetails.delete(key);
      foreground?.retain(new Set(sites.keys()));
      nextSite();
    },
    appearance(site, band, solar) {
      const sceneKey = keyOf(site);
      const scene = scenes.get(sceneKey);
      if (!scene) return undefined;
      const detail = solar?.lightQuality === 'realistic' ? details.get(sceneKey) : undefined;
      const panorama = detail?.panorama ?? scene.panorama;
      const visualHorizon = site.kind === 'custom' ? scene.panorama.horizon : undefined;
      return {
        // Keep the detailed catalog silhouette. For custom points use the same projected skyline
        // as the panorama, including the vector-based compass at the exact pole.
        visualHorizon,
        paint(target, view, terrainTop) {
          const stepMs = solar?.lightQuality === 'light' ? 2_400_000 : 1_200_000;
          const key = `${sceneKey}/${detail?.panorama ? 'fine' : 'base'}/${solar ? `${solar.lightQuality}/${Math.floor(solar.timeMs / stepMs)}` : 'neutral'}`;
          const light = solar && viewAxes({ centerLatDeg: solar.sun.latDeg, centerLonDeg: solar.sun.lonDeg }).out;
          const axes = solar && viewAxes({ centerLatDeg: site.latDeg, centerLonDeg: site.lonDeg });
          const irradiance = solar?.lightQuality === 'realistic' ? relativeSolarIrradiance(solar.body.rangeKm) : 1;
          let raster = rasters.get(band);
          if (!raster || raster.key !== key) {
            raster = {
              key,
              shade: createLunarPanoramaShading(panorama, light,
                axes && solar?.lightQuality === 'realistic' ? { axes, irradiance } : undefined),
              fallback: raster?.fallback,
            };
            rasters.set(band, raster);
          }
          if (foreground && scene.foreground) {
            try {
              let lighting: ForegroundLighting | undefined;
              if (solar && axes && light) {
                const { east, north, out } = axes;
                const { body, shadowQuality, lightQuality } = solar;
                const dot = (axis: typeof east) => axis[0] * light[0] + axis[1] * light[1] + axis[2] * light[2];
                const accurateDirection = shadowQuality === 'realistic' || lightQuality === 'realistic';
                const azimuth = body.azDeg * RAD;
                const elevation = body.elDeg * RAD;
                lighting = {
                  direction: accurateDirection
                    ? [Math.sin(azimuth) * Math.cos(elevation), Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation)]
                    : [dot(east), dot(north), dot(out)],
                  shadowQuality, lightQuality, irradiance,
                  discSlope: solarDiscSlope(body.angularRadiusDeg),
                  horizonVisibility: visibleFraction(
                    body.elDeg - horizonAt(visualHorizon ?? site.horizon, body.azDeg), body.angularRadiusDeg,
                  ),
                };
              }
              const [x, y] = lunarTexturePixel(site.latDeg, site.lonDeg, globe.width, globe.height);
              const index = (y * globe.width + x) * 4;
              const color: [number, number, number] = [globe.data[index] / 255, globe.data[index + 1] / 255, globe.data[index + 2] / 255];
              const rendered = foreground.render(sceneKey, detail?.foreground ?? scene.foreground, !!detail, band, view, lighting,
                color, Math.min(2, Math.max(1, target.getTransform().a)),
                { lightKey: key, width: panorama.width, height: panorama.height, ranges: panorama.ranges, shade: raster.shade }, terrainTop);
              if (rendered) {
                target.drawImage(rendered.canvas, 0, rendered.top, view.width, view.height - rendered.top);
                return;
              }
            } catch (error) {
              console.warn('Falling back to the measured lunar panorama', error);
              foreground.dispose();
              foreground = undefined;
            }
          }
          if (!raster.fallback || raster.fallback.pixels.width !== panorama.width || raster.fallback.pixels.height !== panorama.height) {
            const canvas = document.createElement('canvas');
            canvas.width = panorama.width;
            canvas.height = panorama.height;
            const context = canvas.getContext('2d');
            if (!context) return;
            raster.fallback = { context, pixels: new ImageData(panorama.width, panorama.height) };
          }
          const { context, pixels } = raster.fallback;
          const canvas = context.canvas;
          if (raster.fallbackKey !== key) {
            raster.shade(pixels.data, { x: 0, y: 0, width: panorama.width, height: panorama.height });
            context.putImageData(pixels, 0, 0);
            raster.fallbackKey = key;
          }
          const az = ((view.lookAzDeg - view.hFovDeg / 2) % 360 + 360) % 360;
          const start = (az * panorama.width / 360 + 0.5) % panorama.width;
          const span = view.hFovDeg * panorama.width / 360;
          const first = Math.min(span, panorama.width - start);
          const edge = view.width * first / span;
          const scale = pixelsPerDegree(view) * view.exaggeration;
          target.imageSmoothingEnabled = true;
          target.imageSmoothingQuality = 'high';
          for (const band of PANORAMA_BANDS) {
            const top = view.horizonY - band.top * scale;
            const height = (band.top - band.bottom) * scale;
            if (top >= view.height || top + height <= 0) continue;
            const sourceY = band.start * panorama.height;
            const sourceHeight = band.end * panorama.height - sourceY;
            target.drawImage(canvas, start, sourceY, first, sourceHeight, 0, top, edge, height);
            if (first < span) {
              target.drawImage(canvas, 0, sourceY, span - first, sourceHeight, edge, top, view.width - edge, height);
            }
          }
        },
      };
    },
    dispose() {
      stopped = true;
      worker.terminate();
      foreground?.dispose();
      rasters.clear();
      scenes.clear();
    },
  };
}

/** A global map texel for a Moon-fixed point on the globe. */
function globeSurfaceColor(texture: ImageData, x: number, y: number, z: number): number {
  const radToDeg = 180 / Math.PI;
  const [u, v] = lunarTexturePixel(Math.asin(Math.max(-1, Math.min(1, z))) * radToDeg, Math.atan2(y, x) * radToDeg, texture.width, texture.height);
  return (v * texture.width + u) * 4;
}
