import type { Ephemeris, SitePosition, SubPoint, Topocentric } from './types';

/** Radius of the lunar reference sphere used by LOLA and JPL Horizons. */
export const MOON_RADIUS_KM = 1737.4;

const RAD = Math.PI / 180;

type Vec3 = [number, number, number];

function unitVector(latDeg: number, lonDeg: number): Vec3 {
  const lat = latDeg * RAD;
  const lon = lonDeg * RAD;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Direction of a body as seen by an observer standing on the Moon.
 * The observer's own position is subtracted (parallax), which matters for the Earth (~0.26 deg).
 */
export function topocentric(site: SitePosition, body: SubPoint): Topocentric {
  const lat = site.latDeg * RAD;
  const lon = site.lonDeg * RAD;
  const up = unitVector(site.latDeg, site.lonDeg);
  const north: Vec3 = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)];
  const east: Vec3 = [-Math.sin(lon), Math.cos(lon), 0];

  const b = unitVector(body.latDeg, body.lonDeg);
  const siteRadius = MOON_RADIUS_KM + site.altKm;
  const rel: Vec3 = [
    b[0] * body.distKm - up[0] * siteRadius,
    b[1] * body.distKm - up[1] * siteRadius,
    b[2] * body.distKm - up[2] * siteRadius,
  ];
  const rangeKm = Math.hypot(rel[0], rel[1], rel[2]);
  const elDeg = Math.asin(dot(rel, up) / rangeKm) / RAD;
  const azDeg = (Math.atan2(dot(rel, east), dot(rel, north)) / RAD + 360) % 360;
  return { azDeg, elDeg, rangeKm };
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

/** Interpolate a longitude the short way round, so 359 -> 1 passes through 0 and not 180. */
function lerpLongitude(a: number, b: number, f: number): number {
  const delta = ((b - a + 540) % 360) - 180;
  return (a + delta * f + 360) % 360;
}

/** Sub-solar and sub-Earth points at any instant inside the table (linear interpolation between hourly rows). */
export function interpolateEphemeris(ephemeris: Ephemeris, tMs: number): { sun: SubPoint; earth: SubPoint } {
  const position = (tMs - ephemeris.t0Ms) / ephemeris.stepMs;
  if (!(position >= 0 && position <= ephemeris.count - 1)) {
    throw new RangeError(
      `Time ${new Date(tMs).toISOString()} is outside the ephemeris coverage ` +
        `(${new Date(ephemeris.t0Ms).toISOString()} to ${new Date(ephemerisEndMs(ephemeris)).toISOString()})`,
    );
  }
  const i = Math.min(Math.floor(position), ephemeris.count - 2);
  const f = position - i;
  return {
    sun: {
      latDeg: lerp(ephemeris.sunLat[i], ephemeris.sunLat[i + 1], f),
      lonDeg: lerpLongitude(ephemeris.sunLon[i], ephemeris.sunLon[i + 1], f),
      distKm: lerp(ephemeris.sunDistKm[i], ephemeris.sunDistKm[i + 1], f),
    },
    earth: {
      latDeg: lerp(ephemeris.earthLat[i], ephemeris.earthLat[i + 1], f),
      lonDeg: lerpLongitude(ephemeris.earthLon[i], ephemeris.earthLon[i + 1], f),
      distKm: lerp(ephemeris.earthDistKm[i], ephemeris.earthDistKm[i + 1], f),
    },
  };
}

/** Last instant covered by the table. */
export function ephemerisEndMs(ephemeris: Ephemeris): number {
  return ephemeris.t0Ms + (ephemeris.count - 1) * ephemeris.stepMs;
}
