// How a direction in the sky (azimuth, elevation) lands on the screen.
// Azimuth runs left to right at a constant number of pixels per degree; elevation uses the
// same pixels per degree multiplied by the exaggeration factor (1 = true scale).
import type { Body } from '../engine/index';

export interface SkyAim {
  azDeg: number;
  elDeg: number;
}

export interface SkyFraming {
  width: number;
  height: number;
  /** Degrees of azimuth visible across the window. */
  hFovDeg: number;
  /** Vertical stretch of elevations (1 = true scale, below 1 = compressed to fit a high Sun). */
  exaggeration: number;
  /** Enlargement of the Sun and Earth discs; defaults to the vertical stretch. */
  discScale?: number;
}

export interface SkyViewport extends SkyFraming {
  lookAzDeg: number;
  /** Screen y of elevation 0 (the ideal flat horizon). */
  horizonY: number;
}

type SkyPair = Record<Body, SkyAim & { angularRadiusDeg: number }>;
export type FocusMode = Body | 'both';

/** Bring an angle difference into -180 (inclusive) .. 180 (exclusive). */
export function wrapDeg180(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

const wrap360 = (deg: number) => ((deg % 360) + 360) % 360;

const SKY_FOV_STEP = 10;
export const MIN_SKY_FOV = 10;
export const MAX_SKY_FOV = 180;

const clampSkyFov = (degrees: number) => Math.min(MAX_SKY_FOV, Math.max(MIN_SKY_FOV, degrees));

export function stepSkyFov(fov: number, direction: 'in' | 'out'): number {
  const next = fov + (direction === 'in' ? -SKY_FOV_STEP : SKY_FOV_STEP);
  return clampSkyFov(next);
}

export function parseSkyFov(value: string, fallback: number): number {
  const text = value.trim().replace(/\s*°$/, '').replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return fallback;
  return clampSkyFov(Math.round(Number(text)));
}

export function readSkyFov(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_SKY_FOV && value <= MAX_SKY_FOV
    ? value : MAX_SKY_FOV;
}

export function pixelsPerDegree(view: SkyFraming): number {
  return view.width / view.hFovDeg;
}

export function aimSkyViewport(frame: SkyFraming, aim: SkyAim): SkyViewport {
  return {
    ...frame,
    lookAzDeg: aim.azDeg,
    horizonY: frame.height / 2 + aim.elDeg * pixelsPerDegree(frame) * frame.exaggeration,
  };
}

export function moveSkyAim(aim: SkyAim, azDelta: number, elDelta: number): SkyAim {
  return {
    azDeg: wrap360(aim.azDeg + azDelta),
    elDeg: Math.min(90, Math.max(-90, aim.elDeg + elDelta)),
  };
}

/** Take the shortest path across north, with zero velocity and acceleration at each end. */
export function easeSkyAim(from: SkyAim, to: SkyAim, progress: number): SkyAim {
  if (progress <= 0) return from;
  if (progress >= 1) return to;
  const eased = easeFocusProgress(progress);
  return moveSkyAim(from, wrapDeg180(to.azDeg - from.azDeg) * eased, (to.elDeg - from.elDeg) * eased);
}

export function easeFocusProgress(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return p ** 3 * (10 + p * (-15 + 6 * p));
}

export function focusDurationMs(from: SkyAim, to: SkyAim): number {
  const distance = Math.hypot(wrapDeg180(to.azDeg - from.azDeg), to.elDeg - from.elDeg);
  return Math.max(220, Math.min(950, 180 + 3.6 * distance));
}

export function dragSkyAim(aim: SkyAim, dx: number, dy: number, frame: SkyFraming): SkyAim {
  const ppd = pixelsPerDegree(frame);
  return moveSkyAim(aim, -dx / ppd, dy / (ppd * frame.exaggeration));
}

export function skyToScreen(azDeg: number, elDeg: number, view: SkyViewport): { x: number; y: number } {
  const ppd = pixelsPerDegree(view);
  return {
    x: view.width / 2 + wrapDeg180(azDeg - view.lookAzDeg) * ppd,
    y: view.horizonY - elDeg * ppd * view.exaggeration,
  };
}

export function screenToAz(x: number, view: SkyViewport): number {
  return wrap360(view.lookAzDeg + (x - view.width / 2) / pixelsPerDegree(view));
}

/** Center both discs and keep their projected bounds within the central 76% of the view. */
export function frameSkyPair({ sun, earth }: SkyPair, frame: Omit<SkyFraming, 'hFovDeg'>) {
  const offset = wrapDeg180(earth.azDeg - sun.azDeg);
  const discScale = frame.discScale ?? frame.exaggeration;
  const sunWidth = sun.angularRadiusDeg * discScale;
  const earthWidth = earth.angularRadiusDeg * discScale;
  const left = Math.min(-sunWidth, offset - earthWidth);
  const right = Math.max(sunWidth, offset + earthWidth);
  const sunCenter = sun.elDeg * frame.exaggeration;
  const earthCenter = earth.elDeg * frame.exaggeration;
  const bottom = Math.min(sunCenter - sunWidth, earthCenter - earthWidth);
  const top = Math.max(sunCenter + sunWidth, earthCenter + earthWidth);
  const verticalSpan = (top - bottom) * frame.width / Math.max(1, frame.height);
  return {
    aim: { azDeg: wrap360(sun.azDeg + (left + right) / 2), elDeg: (bottom + top) / (2 * frame.exaggeration) },
    fovDeg: clampSkyFov(Math.max(20, Math.max(right - left, verticalSpan) / 0.76)),
  };
}

/**
 * The vertical stretch to use so that the highest body still fits in the window:
 * the wanted one while it fits, otherwise just small enough (it can go below 1 near the zenith).
 */
export function fitVerticalScale(wanted: number, topElevationDeg: number, availablePx: number, pxPerDeg: number): number {
  if (topElevationDeg <= 0) return wanted;
  return Math.min(wanted, availablePx / (topElevationDeg * pxPerDeg));
}

/** Top of the compass elevation band: a narrow band near the horizon for polar sites, up to the zenith otherwise. */
export function compassElevationMax(highestBodyDeg: number): number {
  return highestBodyDeg > 16 ? 90 : 18;
}
