import type { RenderQuality } from '../app/renderQuality';

type Vector = [number, number, number];
export interface TerrainBounds { min: Vector; max: Vector }
export interface ShadowRegion {
  x: number; y: number; width: number; height: number;
  minX: number; maxX: number; minY: number; maxY: number; minDepth: number;
}

function lightAxis(bounds: TerrainBounds, matrix: Float32Array, axis: number): [number, number] {
  let min = 0, max = 0;
  for (let i = 0; i < 3; i++) {
    const weight = matrix[axis + i * 3];
    const a = weight * bounds.min[i];
    const b = weight * bounds.max[i];
    min += Math.min(a, b);
    max += Math.max(a, b);
  }
  return [min, max];
}

export function visibleShadowRegion(
  receivers: readonly TerrainBounds[], matrix: Float32Array, [width, depth]: [number, number], size: number, discSlope: number,
  cameraMargin = 0,
): ShadowRegion | undefined {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, minDepth = Infinity;
  for (const bounds of receivers) {
    const [left, right] = lightAxis(bounds, matrix, 0);
    const [bottom, top] = lightAxis(bounds, matrix, 1);
    const [far, near] = lightAxis(bounds, matrix, 2);
    if (left > width || right < -width || bottom > width || top < -width || far > depth || near < -depth) continue;
    minX = Math.min(minX, left); maxX = Math.max(maxX, right);
    minY = Math.min(minY, bottom); maxY = Math.max(maxY, top);
    minDepth = Math.min(minDepth, far);
  }
  if (!Number.isFinite(minDepth)) return undefined;
  const texel = 2 * width / size;
  // Include the maximum solar-disc search radius and leave room for small camera movements.
  const padding = 2 * depth * discSlope + 4 * texel + width * cameraMargin;
  const lower = (value: number) => Math.max(0, 32 * Math.floor((value + width - padding) / (32 * texel)));
  const upper = (value: number) => Math.min(size, 32 * Math.ceil((value + width + padding) / (32 * texel)));
  const x = lower(minX), y = lower(minY), right = upper(maxX), top = upper(maxY);
  return {
    x, y, width: right - x, height: top - y,
    minX: x * texel - width, maxX: right * texel - width,
    minY: y * texel - width, maxY: top * texel - width,
    minDepth: Math.max(-depth, minDepth - padding),
  };
}

export function overlapsShadowRegion(bounds: TerrainBounds, matrix: Float32Array, region: ShadowRegion): boolean {
  const [left, right] = lightAxis(bounds, matrix, 0);
  if (left > region.maxX || right < region.minX) return false;
  const [bottom, top] = lightAxis(bounds, matrix, 1);
  if (bottom > region.maxY || top < region.minY) return false;
  return lightAxis(bounds, matrix, 2)[1] >= region.minDepth;
}

export function terrainResolution() {
  let scale = 1, average = 0, previous: number | undefined, lastChange = 0, samples = 0;
  let active = false;
  let learned = 1;
  let previousQuality: RenderQuality | undefined;
  return {
    update(now: number, moving: boolean, quality: RenderQuality): number {
      const target = 1000 / (quality === 'realistic' ? 30 : 60);
      const elapsed = previous === undefined ? undefined : now - previous;
      previous = now;
      if (quality !== previousQuality) {
        active = false;
        learned = 1;
        previousQuality = quality;
      }
      if (!moving) {
        scale = 1;
        samples = 0;
        average = target;
      } else if (!active) {
        scale = learned;
        average = target;
        samples = 0;
      } else if (elapsed && elapsed > 2) {
        average = samples ? 0.68 * average + 0.32 * Math.min(120, elapsed) : elapsed;
        samples++;
        const floor = 0.4375;
        if (samples >= 3 && now - lastChange > 80 && average > target * 1.06 && scale > floor) {
          scale = Math.max(floor, Math.floor(scale * Math.max(0.72, Math.sqrt(target / average)) * 16) / 16);
          lastChange = now;
          samples = 0;
        } else if (samples >= 10 && now - lastChange > 350 && average < target * 0.80 && scale < 1) {
          scale = Math.min(1, scale + 1 / 16);
          lastChange = now;
          samples = 0;
        }
      }
      active = moving;
      if (moving) learned = scale;
      return scale;
    },
  };
}
