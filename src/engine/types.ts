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

/** Terrain height (degrees above horizontal) for each compass direction, starting at north and going clockwise. */
export interface HorizonProfile {
  /** 'LOLA' = computed from real terrain; anything else must be shown to the user as approximate. */
  source: string;
  approximate: boolean;
  azStepDeg: number;
  elevDeg: number[];
}

export interface SiteData {
  id: string;
  name: string;
  latDeg: number;
  lonDeg: number;
  /** Ground height above the 1737.4 km reference sphere. */
  elevationM: number;
  horizon: HorizonProfile;
  program?: string;
  kind?: string;
  coordStatus?: string;
  coordMeaning?: string;
  sourceName?: string;
  sourceUrl?: string;
}

export interface BodyState extends Topocentric {
  /** Terrain height at the body's azimuth. */
  horizonDeg: number;
  /** Center of the disc minus terrain. Positive = center above the terrain. */
  marginDeg: number;
  /** The project's single rise/set criterion: center of the disc above the terrain. */
  visible: boolean;
  /** Share of the disc area above the terrain (0 to 1). */
  visibleFraction: number;
  angularRadiusDeg: number;
}

export interface SkyState {
  tMs: number;
  sun: BodyState;
  earth: BodyState;
}

export interface Countdown {
  visible: boolean;
  /** Time until the body sets. Null when it is not visible, or when it does not set before the data ends. */
  msUntilSet: number | null;
  /** Time until the body rises. Null when it is visible, or when it does not rise before the data ends. */
  msUntilRise: number | null;
}

export interface TimeWindow {
  startMs: number;
  endMs: number;
}

export interface Timeline {
  tMs: number[];
  sunMarginDeg: number[];
  earthMarginDeg: number[];
  sunElDeg: number[];
  earthElDeg: number[];
}

export interface Summary {
  siteId: string;
  startMs: number;
  endMs: number;
  windowHours: number;
  /** True when the requested window ran past the end of the ephemeris and was shortened. */
  truncated: boolean;
  sunHours: number;
  earthHours: number;
  /** Hours with sunlight AND direct line of sight to Earth at the same time. */
  bothHours: number;
  longestDarkHours: number;
  longestEarthOutageHours: number;
  maxSunElevationDeg: number;
}

export interface Scenario {
  siteId: string;
  startMs: number;
}

export type Delay = 'day' | 'week' | 'lunarCycle';

export interface Comparison {
  a: Summary;
  b: Summary;
  /** B minus A. */
  delta: {
    sunHours: number;
    earthHours: number;
    bothHours: number;
    longestDarkHours: number;
    longestEarthOutageHours: number;
    maxSunElevationDeg: number;
  };
}
