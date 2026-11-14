// How a direction in the sky (azimuth, elevation) lands on the screen.
// Azimuth runs left to right at a constant number of pixels per degree; elevation uses the
// same pixels per degree multiplied by the exaggeration factor (1 = true scale).

export interface SkyViewport {
  width: number;
  height: number;
  /** Azimuth at the center of the window. */
  lookAzDeg: number;
  /** Degrees of azimuth visible across the window. */
  hFovDeg: number;
  /** Screen y of elevation 0 (the ideal flat horizon). */
  horizonY: number;
  /** Vertical stretch; also applied to disc sizes by the renderer. */
  exaggeration: number;
}

/** Bring an angle difference into -180 (inclusive) .. 180 (exclusive). */
export function wrapDeg180(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

const wrap360 = (deg: number) => ((deg % 360) + 360) % 360;

export function pixelsPerDegree(view: SkyViewport): number {
  return view.width / view.hFovDeg;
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

/** Look between the Sun and the Earth when both fit in the window (with a margin), otherwise at the Sun. */
export function chooseLookAz(sunAz: number, earthAz: number, hFovDeg: number, marginDeg: number): number {
  const separation = wrapDeg180(earthAz - sunAz);
  if (Math.abs(separation) <= hFovDeg - marginDeg) return wrap360(sunAz + separation / 2);
  return sunAz;
}

/** Move `fraction` of the way from one compass angle to another along the shortest arc. */
export function easeAngle(current: number, target: number, fraction: number): number {
  return wrap360(current + wrapDeg180(target - current) * fraction);
}
