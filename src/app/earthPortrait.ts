// Geometry for the optional disc, in the Moon Mean Earth and ITRF93 frames.
type Vector = [number, number, number];
type Quaternion = [number, number, number, number];

export interface EarthAttitude {
  rotation: Quaternion;
  sun: Vector;
}

const RAD = Math.PI / 180;
const mix = (a: number, b: number, fraction: number) => a + (b - a) * fraction;

export function interpolateEarthAttitude(a: EarthAttitude, b: EarthAttitude, fraction: number): EarthAttitude {
  // q and −q represent the same rotation. Follow the shorter arc across sign changes.
  const sign = a.rotation.reduce((dot, value, i) => dot + value * b.rotation[i], 0) < 0 ? -1 : 1;
  const rotation = a.rotation.map((value, i) => mix(value, b.rotation[i] * sign, fraction)) as Quaternion;
  const sun = a.sun.map((value, i) => mix(value, b.sun[i], fraction)) as Vector;
  const rotationLength = Math.hypot(...rotation);
  const sunLength = Math.hypot(...sun);
  return {
    rotation: rotation.map((value) => value / rotationLength) as Quaternion,
    sun: sun.map((value) => value / sunLength) as Vector,
  };
}

function rotate([w, x, y, z]: Quaternion, [vx, vy, vz]: Vector): Vector {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + y * tz - z * ty, vy + w * ty + z * tx - x * tz, vz + w * tz + x * ty - y * tx];
}

export function earthView(
  attitude: EarthAttitude,
  site: { latDeg: number; lonDeg: number },
  earth: { azDeg: number; elDeg: number },
) {
  const lat = site.latDeg * RAD;
  const lon = site.lonDeg * RAD;
  const az = earth.azDeg * RAD;
  const el = earth.elDeg * RAD;
  const east: Vector = [-Math.sin(lon), Math.cos(lon), 0];
  const north: Vector = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)];
  const zenith: Vector = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const fromLocal = (e: number, n: number, u: number) => rotate(attitude.rotation,
    east.map((value, i) => value * e + north[i] * n + zenith[i] * u) as Vector);
  return {
    right: fromLocal(Math.cos(az), -Math.sin(az), 0),
    up: fromLocal(-Math.sin(az) * Math.sin(el), -Math.cos(az) * Math.sin(el), Math.cos(el)),
    towardObserver: fromLocal(-Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), -Math.sin(el)),
    sun: attitude.sun,
  };
}

/** Visible sphere surface in camera axes. x and y run from −1 to +1 across the apparent disc. */
export function earthSurface(x: number, y: number, radiusToDistance: number): Vector | null {
  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  const cosRadius = Math.sqrt(1 - radiusToDistance ** 2);
  const tanRadius = radiusToDistance / cosRadius;
  const q2 = 1 / (1 + r2 * tanRadius ** 2);
  const depth = Math.sqrt(1 - r2);
  const planarScale = (1 - depth * radiusToDistance) * q2 / cosRadius;
  const z = (r2 * radiusToDistance / (cosRadius * cosRadius) + depth) * q2;
  return [x * planarScale, y * planarScale, z];
}

export function earthTextureUv([x, y, z]: Vector): [number, number] {
  const u = (Math.atan2(y, x) / (2 * Math.PI) + 1.5) % 1;
  const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, z))) / Math.PI;
  return [u, v];
}

// LCER v1: 24-byte header followed by hourly [quaternion wxyz, solar unit vector xyz].
export function readEarthAttitudes(buffer: ArrayBuffer): (timeMs: number) => EarthAttitude | null {
  const view = new DataView(buffer);
  if (buffer.byteLength < 24 || view.getUint32(0) !== 0x4c434552 || view.getUint32(4, true) !== 1) {
    throw new Error('Invalid Earth attitude table');
  }
  const start = view.getFloat64(8, true);
  const step = view.getUint32(16, true);
  const count = view.getUint32(20, true);
  if (!Number.isFinite(start) || !step || count < 2 || buffer.byteLength !== 24 + count * 28) {
    throw new Error('Incomplete Earth attitude table');
  }
  const sample = (index: number): EarthAttitude => {
    const get = (component: number) => view.getFloat32(24 + index * 28 + component * 4, true);
    return { rotation: [get(0), get(1), get(2), get(3)], sun: [get(4), get(5), get(6)] };
  };
  return (timeMs) => {
    const index = (timeMs - start) / step;
    if (!Number.isFinite(index) || index < 0 || index > count - 1) return null;
    const left = Math.min(Math.floor(index), count - 2);
    return interpolateEarthAttitude(sample(left), sample(left + 1), index - left);
  };
}
