/// <reference lib="webworker" />
import { polarStereoPixel, radiusFromGrids, sampleRadius, type TerrainGrid } from '../../scripts/lib/horizon-core.mjs';
import { globalLunarRadius, lunarTexturePixel, terrainPanorama, type LunarPanorama } from './lunarSurface';
import { gridFromHeights, type TerrainMeta } from './terrainGrid';
import { decodeGlobalLunarHeights } from './lunarElevationData';
import { buildLunarForeground, type LunarForeground } from './lunarForeground';
import type { HorizonProfile } from '../engine/index';

export type SurfaceRequest =
  | { type: 'init'; assets: string; terrain: string; texture: ImageData }
  | { type: 'site'; key: string; latDeg: number; lonDeg: number; foreground: boolean; referenceHorizon?: HorizonProfile }
  | { type: 'detail'; key: string; latDeg: number; lonDeg: number; maxTextureSize: number; referenceHorizon: HorizonProfile };

export type SurfaceReply =
  | { type: 'surface'; key: string; panorama: LunarPanorama; foreground?: LunarForeground }
  | { type: 'detail'; key: string; foreground: LunarForeground; panorama?: LunarPanorama }
  | { type: 'error'; key: string; message: string };

let sources: Extract<SurfaceRequest, { type: 'init' }>;
let globalModel: Promise<ReturnType<typeof globalLunarRadius>> | undefined;
let polarModel: Promise<TerrainGrid> | undefined;
type ElevationTile = TerrainMeta & { name: string };
let detailIndex: Promise<ElevationTile[]> | undefined;
const detailTiles = new Map<string, Promise<TerrainGrid>>();

async function fetchAsset(url: string): Promise<Response> {
  const asset = new URL(url).pathname.split('/').at(-1);
  const response = await fetch(url).catch((error: unknown) => {
    throw new Error(`Could not load ${asset}`, { cause: error });
  });
  if (!response.ok) throw new Error(`Could not load ${asset} (HTTP ${response.status})`);
  return response;
}

async function readGlobalModel() {
  const response = await fetchAsset(sources.assets + 'lola-global.bin.gz');
  const values = await decodeGlobalLunarHeights(await response.arrayBuffer(), 1440 * 720);
  return globalLunarRadius(values, 1440, 720);
}

async function readPolarModel() {
  const [meta, bytes] = await Promise.all([
    fetchAsset(sources.terrain + 'south-240m.json').then((response) => response.json() as Promise<TerrainMeta>),
    fetchAsset(sources.terrain + 'south-240m.bin').then((response) => response.arrayBuffer()),
  ]);
  return gridFromHeights(meta, new Int16Array(bytes));
}

function marginFromEdge(tile: Pick<TerrainMeta, 'scaleM' | 'lineOffset' | 'sampleOffset' | 'lines' | 'samples'>, lat: number, lon: number) {
  const { line, sample } = polarStereoPixel(lat, lon, tile);
  return Math.min(line, sample, tile.lines - 1 - line, tile.samples - 1 - sample) * tile.scaleM;
}

async function detailGrid(lat: number, lon: number): Promise<TerrainGrid | undefined> {
  if (lat > -79.5) return undefined;
  try {
    const tiles = await (detailIndex ??= fetchAsset(sources.assets + 'elevation/index.json')
      .then((response) => response.json() as Promise<ElevationTile[]>));
    let best: ElevationTile | undefined;
    let margin = 4000;
    for (const tile of tiles) {
      const distance = marginFromEdge(tile, lat, lon);
      if (distance <= margin) continue;
      best = tile;
      margin = distance;
    }
    if (!best) return undefined;
    const tile = best;
    let pending = detailTiles.get(tile.name);
    if (!pending) {
      pending = fetchAsset(sources.assets + 'elevation/' + tile.name)
        .then((response) => response.arrayBuffer())
        .then(async (buffer) => gridFromHeights(tile, await decodeGlobalLunarHeights(buffer, tile.lines * tile.samples)));
      if (detailTiles.size >= 2) detailTiles.delete(detailTiles.keys().next().value!);
      detailTiles.set(tile.name, pending);
    }
    return await pending;
  } catch (error) {
    console.warn('Using the reduced model for the visual terrain', error);
    return undefined;
  }
}

function panoramaBuffers(panorama: LunarPanorama): Transferable[] {
  return [panorama.colors.buffer, panorama.normals.buffer, panorama.ranges.buffer, panorama.ridgeRows.buffer];
}

const scope = self as DedicatedWorkerGlobalScope;
scope.onmessage = async (event: MessageEvent<SurfaceRequest>) => {
  const request = event.data;
  if (request.type === 'init') {
    sources = request;
    return;
  }
  const { key, latDeg, lonDeg } = request;
  const send = (data: SurfaceReply, transfer: Transferable[] = []) => scope.postMessage(data, transfer);
  try {
    const polar = latDeg <= -75 ? (polarModel ??= readPolarModel()) : Promise.resolve(undefined);
    const [global, grid] = await Promise.all([globalModel ??= readGlobalModel(), polar]);
    const { texture } = sources;
    const grids = grid ? [grid] : [];
    const radiusAt = (lat: number, lon: number) => {
      const local = radiusFromGrids(grids, lat, lon);
      return Number.isNaN(local) ? global(lat, lon) : local;
    };
    const colorAt = (lat: number, lon: number): [number, number, number] => {
      const [x, y] = lunarTexturePixel(lat, lon, texture.width, texture.height);
      const pixel = (y * texture.width + x) * 4;
      return [texture.data[pixel], texture.data[pixel + 1], texture.data[pixel + 2]];
    };
    if (request.type === 'detail') {
      const tile = await detailGrid(latDeg, lonDeg);
      const refinedRadius = tile ? (lat: number, lon: number) => {
        const p = polarStereoPixel(lat, lon, tile);
        const fine = sampleRadius(tile, p.line, p.sample);
        if (Number.isNaN(fine)) return radiusAt(lat, lon);
        const margin = Math.min(p.line, p.sample, tile.lines - 1 - p.line, tile.samples - 1 - p.sample);
        const blend = Math.min(1, margin * tile.scaleM / 3800);
        return blend === 1 ? fine : radiusAt(lat, lon) * (1 - blend) + fine * blend;
      } : radiusAt;
      const foreground = buildLunarForeground(latDeg, lonDeg, refinedRadius, { detailed: true });
      const panorama = tile ? terrainPanorama(latDeg, lonDeg, refinedRadius, colorAt, {
        columns: Math.min(3840, request.maxTextureSize), rows: 1440,
        spacingM: tile.scaleM, referenceHorizon: request.referenceHorizon,
      }) : undefined;
      send({ type: 'detail', key, foreground, panorama }, [
        foreground.vertices.buffer, foreground.indices.buffer, ...(panorama ? panoramaBuffers(panorama) : []),
      ]);
      return;
    }
    const panorama = terrainPanorama(latDeg, lonDeg, radiusAt, colorAt, {
      spacingM: grid?.scaleM ?? 7600, referenceHorizon: request.referenceHorizon,
    });
    const foreground = request.foreground ? buildLunarForeground(latDeg, lonDeg, radiusAt) : undefined;
    const buffers = panoramaBuffers(panorama);
    if (foreground) buffers.push(foreground.vertices.buffer, foreground.indices.buffer);
    send({ type: 'surface', key, panorama, foreground }, buffers);
  } catch (error) {
    send({ type: 'error', key, message: error instanceof Error ? error.message : String(error) });
  }
};
