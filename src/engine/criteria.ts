// THE RISE/SET CRITERION OF LUNAR COMPASS (one rule, used everywhere in the engine)
//
//   A body (Sun or Earth) counts as VISIBLE when the CENTER of its disc is above the terrain
//   horizon in the direction where the body is. That is the moment about half of the disc
//   is showing. "Sunset" and "Earthset" are the instants the center goes behind the terrain;
//   "sunrise" and "Earthrise" are the instants it comes out.
//
//   * Observer: 2 m above the ground (a lander's solar panel / antenna), see DEFAULT_OBSERVER_HEIGHT_M.
//   * Horizon: real terrain + curvature of the Moon. No atmosphere, so no refraction and no twilight.
//   * Disc sizes come from the actual distances: the Sun is about 0.53 deg across, the Earth about 1.9 deg.
//
// Why the center and not the upper edge: near the pole the Sun slides almost parallel to the
// horizon, so "any sliver visible" would count many hours of very weak light as daylight.
// Half a disc is a fair middle for both power and a radio link. For partial light, use
// `visibleFraction`, which says how much of the disc is above the terrain.
import type { Body, HorizonProfile } from './types';

export const DEFAULT_OBSERVER_HEIGHT_M = 2;

const BODY_RADIUS_KM: Record<Body, number> = { sun: 695_700, earth: 6378.137 };
const RAD = Math.PI / 180;

/** Terrain height (deg) in a compass direction, interpolated between the stored directions. */
export function horizonAt(profile: Pick<HorizonProfile, 'azStepDeg' | 'elevDeg'>, azDeg: number): number {
  const n = profile.elevDeg.length;
  const position = (((azDeg % 360) + 360) % 360) / profile.azStepDeg;
  const i0 = Math.floor(position) % n;
  const i1 = (i0 + 1) % n;
  const f = position - Math.floor(position);
  return profile.elevDeg[i0] * (1 - f) + profile.elevDeg[i1] * f;
}

/** Apparent radius of the disc as seen from a given distance. */
export function angularRadiusDeg(body: Body, rangeKm: number): number {
  return Math.asin(BODY_RADIUS_KM[body] / rangeKm) / RAD;
}

/**
 * Share of the disc area above the terrain, treating the terrain as a straight line across the disc.
 * marginDeg = center of the disc minus terrain height.
 */
export function visibleFraction(marginDeg: number, radiusDeg: number): number {
  const d = marginDeg / radiusDeg;
  if (d >= 1) return 1;
  if (d <= -1) return 0;
  return 1 - (Math.acos(d) - d * Math.sqrt(1 - d * d)) / Math.PI;
}
