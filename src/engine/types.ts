/** Where a body (Sun or Earth) is relative to the Moon: the point on the Moon directly under it, and its distance from the Moon's center. */
export interface SubPoint {
  latDeg: number;
  /** East-positive longitude, Moon Mean-Earth frame. */
  lonDeg: number;
  distKm: number;
}

/** Hourly table downloaded from JPL Horizons (see scripts/fetch-ephemeris.mjs). */
export interface Ephemeris {
  t0Ms: number;
  stepMs: number;
  count: number;
  earthLon: number[];
  earthLat: number[];
  earthDistKm: number[];
  sunLon: number[];
  sunLat: number[];
  sunDistKm: number[];
}

export interface SitePosition {
  latDeg: number;
  lonDeg: number;
  /** Height of the observer above the 1737.4 km reference sphere. */
  altKm: number;
}

export interface Topocentric {
  /** Clockwise from north: N=0, E=90, S=180, W=270 (same convention as JPL Horizons). */
  azDeg: number;
  /** Angle above the ideal (sphere) horizontal plane; terrain is NOT considered here. */
  elDeg: number;
  rangeKm: number;
}

export type Body = 'sun' | 'earth';
