import { viewAxes } from '../app/globe';
import { MOON_RADIUS_M } from '../../scripts/lib/horizon-core.mjs';
import type { TerrainBounds } from './lunarVisibility';

type Vec3 = [number, number, number];
type RadiusAt = (lat: number, lon: number) => number;
const RAD = Math.PI / 180;
const SECTOR_GROUPS = 24;
export const FOREGROUND_RADIUS_M = 110;
export const DETAILED_RADIUS_M = 2400;

export interface LunarForeground {
  radiusM: number;
  /** Interleaved position, normal, stone flag and reflectance multiplier. */
  vertices: Float32Array;
  indices: Uint32Array;
  ranges: { offset: number; count: number; groundCount: number; azimuthDeg: number }[];
  shadowBatches: ShadowBatch[];
}

interface ShadowBatch {
  offset: number;
  count: number;
  ground: boolean;
  bounds: TerrainBounds;
  azimuthDeg: number;
  halfAzimuthDeg: number;
  lowDeg: number;
  highDeg: number;
}

function shadowBatches(vertices: Float32Array, indices: Uint32Array, ranges: LunarForeground['ranges']): ShadowBatch[] {
  const batches: ShadowBatch[] = [];
  const angles = new Float32Array(vertices.length / 4);
  for (let i = 0, j = 0; i < vertices.length; i += 8, j += 2) {
    const [x, y, z] = [vertices[i], vertices[i + 1], vertices[i + 2]];
    angles[j] = Math.atan2(x, y) / RAD;
    angles[j + 1] = Math.atan2(z, Math.hypot(x, y)) / RAD;
  }
  for (const range of ranges) {
    for (const ground of [true, false]) {
      const start = ground ? 0 : range.groundCount;
      const end = ground ? range.groundCount : range.count;
      const stride = ground ? 4320 : 540;
      for (let local = start; local < end; local += stride) {
        const offset = range.offset + local;
        const count = Math.min(stride, end - local);
        const min: Vec3 = [Infinity, Infinity, Infinity];
        const max: Vec3 = [-Infinity, -Infinity, -Infinity];
        let half = 0, low = 90, high = -90;
        for (let i = offset; i < offset + count; i++) {
          const index = indices[i];
          const yaw = Math.abs(angles[index * 2] - range.azimuthDeg) % 360;
          half = Math.max(half, Math.min(yaw, 360 - yaw));
          low = Math.min(low, angles[index * 2 + 1]);
          high = Math.max(high, angles[index * 2 + 1]);
          for (let axis = 0; axis < 3; axis++) {
            const value = vertices[index * 8 + axis];
            min[axis] = Math.min(min[axis], value);
            max[axis] = Math.max(max[axis], value);
          }
        }
        batches.push({
          offset, count, ground, bounds: { min, max }, azimuthDeg: range.azimuthDeg,
          halfAzimuthDeg: half + 0.05, lowDeg: low - 0.05, highDeg: high + 0.05,
        });
      }
    }
  }
  return batches;
}

function random(x: number, y: number, seed: number): number {
  let bits = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ seed;
  bits = Math.imul(bits ^ (bits >>> 16), 0x7feb352d);
  bits = Math.imul(bits ^ (bits >>> 15), 0x846ca68b);
  return ((bits ^ (bits >>> 16)) >>> 0) / 0x100000000;
}

function noise(x: number, y: number, scale: number, seed: number): number {
  const u = x / scale;
  const v = y / scale;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const ux = u - i;
  const vy = v - j;
  const a = ux * ux * (3 - 2 * ux);
  const b = vy * vy * (3 - 2 * vy);
  const lo = random(i, j, seed) * (1 - a) + random(i + 1, j, seed) * a;
  const hi = random(i, j + 1, seed) * (1 - a) + random(i + 1, j + 1, seed) * a;
  return lo + b * (hi - lo);
}

const unit = (x: number, y: number, z: number): Vec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

function impactPits(originX: number, originY: number, radiusM: number): (x: number, y: number) => number {
  const cell = 3.2;
  const span = Math.ceil(radiusM / cell) + 1;
  const width = span * 2 + 1;
  const pits = Array.from({ length: width * width }, (_, index) => {
    const x = index % width - span;
    const y = Math.floor(index / width) - span;
    const roll = (seed: number) => random(x + originX, y + originY, seed);
    if (roll(347) > 0.42) return undefined;
    const radius = 0.32 + 0.98 * roll(349) ** 1.7;
    const room = cell - 2.2 * radius;
    return {
      x: x * cell + 1.1 * radius + room * roll(353),
      y: y * cell + 1.1 * radius + room * roll(359),
      radius,
      squish: 0.74 + 0.25 * roll(367),
      skew: (roll(371) - 0.5) * 0.27,
      lip: 0.008 + 0.017 * roll(373),
      depth: 0.055 + 0.12 * roll(379) ** 2,
    };
  });
  return (x, y) => {
    const pit = pits[(Math.floor(y / cell) + span) * width + Math.floor(x / cell) + span];
    if (!pit) return 0;
    const dx = x - pit.x;
    const dy = (y - pit.y + pit.skew * dx) / pit.squish;
    const r2 = (dx * dx + dy * dy) / (pit.radius * pit.radius);
    if (r2 >= 1.21) return 0;
    const bowl = Math.max(0, 1 - r2);
    const rim = Math.max(0, 1 - Math.abs(r2 - 0.83) / 0.38);
    const edgeHeight = 0.74 + dx / pit.radius * 0.22;
    return pit.radius * (rim * rim * pit.lip * edgeHeight - bowl * bowl * pit.depth);
  };
}

/** Locally tangent relief from LOLA, with illustrative regolith undulations and embedded stones. */
export function buildLunarForeground(
  latDeg: number, lonDeg: number, radiusAt: RadiusAt,
  { sectors = 720, rings = 132, detailed = false, radiusM = detailed ? DETAILED_RADIUS_M : FOREGROUND_RADIUS_M }:
    { sectors?: number; rings?: number; detailed?: boolean; radiusM?: number } = {},
): LunarForeground {
  const { out, east, north } = viewAxes({ centerLatDeg: latDeg, centerLonDeg: lonDeg });
  const reference = radiusAt(latDeg, lonDeg);
  const originX = Math.round(lonDeg * 1729 + latDeg * 2183);
  const originY = Math.round(latDeg * 3929 - lonDeg * 1319);
  const undulations = (x: number, y: number) =>
    0.17 * noise(x + originX, y + originY, 7.3, 53) +
    0.052 * noise(x + originX, y + originY, 1.65, 193) +
    0.018 * noise(x + originX, y + originY, 0.36, 271);
  const nearRadius = Math.min(radiusM, FOREGROUND_RADIUS_M);
  const outerRings = radiusM > nearRadius ? Math.max(12, Math.round(rings * 1.4)) : 0;
  const totalRings = rings + outerRings;
  const pits = detailed ? impactPits(originX, originY, nearRadius) : undefined;
  const soil = pits ? (x: number, y: number) => {
    const blend = Math.max(0, Math.min(1, (Math.hypot(x, y) - 38) / 64));
    const near = 1 - blend * blend * (3 - 2 * blend);
    const broad = (noise(x + originX, y + originY, 31, 409) - 0.5) * 0.63;
    return near * (0.63 * undulations(x, y) + pits(x, y)) + (1 - near) * broad;
  } : undulations;
  const datum = soil(0, 0);
  const ground = (x: number, y: number): number => {
    const angular = Math.hypot(x, y) / MOON_RADIUS_M;
    const tangent = angular === 0 ? 1 / MOON_RADIUS_M : Math.sin(angular) / Math.hypot(x, y);
    const radial = Math.cos(angular);
    const vx = out[0] * radial + (east[0] * x + north[0] * y) * tangent;
    const vy = out[1] * radial + (east[1] * x + north[1] * y) * tangent;
    const vz = out[2] * radial + (east[2] * x + north[2] * y) * tangent;
    const measured = radiusAt(Math.atan2(vz, Math.hypot(vx, vy)) / RAD, Math.atan2(vy, vx) / RAD);
    return measured * radial - reference - 2 + soil(x, y) - datum;
  };
  const vertices: number[] = [];
  const groups: number[][] = Array.from({ length: SECTOR_GROUPS }, () => []);
  const vertex = (p: Vec3, normal: Vec3, stone: number, tone: number) => {
    const index = vertices.length / 8;
    vertices.push(...p, ...normal, stone, tone);
    return index;
  };

  for (let ring = 0; ring <= totalRings; ring++) {
    const radius = ring <= rings
      ? 0.025 + (nearRadius - 0.025) * (ring / rings) ** 1.85
      : nearRadius + (radiusM - nearRadius) * Math.expm1(2.4 * (ring - rings) / outerRings) / Math.expm1(2.4);
    for (let i = 0; i < sectors; i++) {
      const angle = i / sectors * 2 * Math.PI;
      const x = radius * Math.sin(angle);
      const y = radius * Math.cos(angle);
      const h = ground(x, y);
      const step = Math.max(0.09, radius * 0.006);
      const normal = unit(ground(x - step, y) - ground(x + step, y), ground(x, y - step) - ground(x, y + step), 2 * step);
      vertex([x, y, h], normal, 0, 1);
      if (ring === totalRings) continue;
      const next = (i + 1) % sectors;
      const a = ring * sectors;
      const b = (ring + 1) * sectors;
      groups[Math.floor(i * SECTOR_GROUPS / sectors)].push(a + i, b + i, a + next, a + next, b + i, b + next);
    }
  }
  const groundCounts = groups.map((indices) => indices.length);

  function stone(x: number, y: number, cellX: number, cellY: number, radius: number, seed: number): void {
    const roll = (n: number) => random(cellX, cellY, seed + n);
    const sides = 7 + Math.floor(roll(1) * 4);
    const heading = 2 * Math.PI * roll(2);
    const height = radius * (detailed ? 0.14 + 0.73 * roll(3) ** 1.8 : 0.33 + roll(3) * 0.52);
    const aspect = detailed ? 0.32 + roll(4) * 0.61 : 0.57 + roll(4) * 0.42;
    const leanX = (roll(5) - 0.5) * radius * 0.65;
    const leanY = (roll(6) - 0.5) * radius * 0.65;
    const groundHeight = ground(x, y);
    const tone = detailed ? 0.73 + roll(7) * 0.43 : 0.71 + roll(7) * 0.59;
    const crest = detailed ? 0.36 + 0.42 * roll(9) : 0.54;
    const crossfall = detailed ? (roll(12) - 0.5) * height * 0.58 : 0;
    const angles = Array.from({ length: sides }, (_, i) => (i + (roll(20 + i) - 0.5) * 0.52) / sides * Math.PI * 2);
    const layers = [0, 1, 2].map((layer) => angles.map((angle, i): Vec3 => {
      const scale = [0.84, 1, crest][layer] * (0.74 + roll(34 + i + 13 * layer) * 0.43);
      const u = Math.cos(angle) * radius * scale;
      const v = Math.sin(angle) * radius * scale * aspect;
      const lean = layer / 2;
      const z = layer === 0 ? -radius * 0.31 : height * (layer === 1 ? 0.23 + roll(80 + i) * 0.26 : 0.58 + roll(95 + i) * 0.39)
        + crossfall * Math.cos(angle) * lean;
      return [x + u * Math.cos(heading) - v * Math.sin(heading) + leanX * lean,
        y + u * Math.sin(heading) + v * Math.cos(heading) + leanY * lean, groundHeight + z];
    }));
    const az = (Math.atan2(x, y) / RAD + 360) % 360;
    const group = groups[Math.floor(az * SECTOR_GROUPS / 360)];
    const top: Vec3 = [x + leanX * 1.1, y + leanY * 1.1, groundHeight + height * (0.86 + roll(8) * 0.14)];
    const face = (a: Vec3, b: Vec3, c: Vec3) => {
      const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const normal = unit(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      for (const point of [a, b, c]) {
        const radial = unit(point[0] - x, point[1] - y, point[2] - groundHeight + height * 0.2);
        const softlyFaceted = unit(normal[0] * 0.88 + radial[0] * 0.12, normal[1] * 0.88 + radial[1] * 0.12, normal[2] * 0.88 + radial[2] * 0.12);
        group.push(vertex(point, softlyFaceted, 1, tone));
      }
    };
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      for (let k = 0; k < 2; k++) {
        face(layers[k][i], layers[k][j], layers[k + 1][i]);
        face(layers[k][j], layers[k + 1][j], layers[k + 1][i]);
      }
      face(layers[2][i], layers[2][j], top);
    }
  }

  const stoneFields = [
    { cell: detailed ? 0.46 : 0.7, min: 0.022, max: 0.12, coverage: 0.47, reach: 12, seed: 101 },
    { cell: detailed ? 2.15 : 2.8, min: 0.09, max: 0.39, coverage: 0.34, reach: 35, seed: 251 },
    { cell: 8.9, min: 0.30, max: 0.92, coverage: 0.26, reach: 68, seed: 419 },
  ];
  if (outerRings) {
    stoneFields.push(
      { cell: 17, min: 0.22, max: 1.55, coverage: 0.36, reach: 330, seed: 761 },
      { cell: 46, min: 0.52, max: 3.6, coverage: 0.38, reach: 1050, seed: 809 },
      { cell: 105, min: 1.10, max: 6.2, coverage: 0.32, reach: 2050, seed: 863 },
    );
  }
  for (const { cell, min, max, coverage, reach, seed } of stoneFields) {
    const extent = Math.min(reach, radiusM * 0.93);
    const nearest = cell > 10 ? cell * 3.2 : 1.05;
    const centerX = Math.floor(originX / cell);
    const centerY = Math.floor(originY / cell);
    const limit = Math.ceil(extent / cell) + 1;
    for (let iy = centerY - limit; iy <= centerY + limit; iy++) {
      for (let ix = centerX - limit; ix <= centerX + limit; ix++) {
        const x = (ix + 0.12 + random(ix, iy, seed + 2) * 0.76) * cell - originX;
        const y = (iy + 0.12 + random(ix, iy, seed + 3) * 0.76) * cell - originY;
        const distance = Math.hypot(x, y);
        if (distance < nearest || distance > extent) continue;
        const patch = noise(x + originX, y + originY, cell > 10 ? cell * 3.4 : 9.1, 731);
        const density = detailed ? 0.11 + 1.9 * patch ** 2 : 0.52 + 0.87 * patch;
        if (random(ix, iy, seed) > coverage * density) continue;
        const size = min + (max - min) * random(ix, iy, seed + 4) ** 2.2;
        stone(x, y, ix, iy, size, seed);
      }
    }
  }

  let offset = 0;
  const ranges = groups.map((indices, index) => {
    const range = { offset, count: indices.length, groundCount: groundCounts[index], azimuthDeg: (index + 0.5) * 360 / SECTOR_GROUPS };
    offset += indices.length;
    return range;
  });
  const indices = new Uint32Array(offset);
  for (let index = 0; index < groups.length; index++) indices.set(groups[index], ranges[index].offset);
  const vertexData = Float32Array.from(vertices);
  return { radiusM, vertices: vertexData, indices, ranges, shadowBatches: shadowBatches(vertexData, indices, ranges) };
}
