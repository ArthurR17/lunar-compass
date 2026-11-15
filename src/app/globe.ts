// The Moon as a ball seen from far away (orthographic view). Used by the site picker:
// it turns to the south pole and zooms into the polar cap, where the sites are.
// Longitude 0 (the side facing the Earth) points up when looking down at the pole,
// the same orientation as the LOLA polar maps.

const RAD = Math.PI / 180;

export interface GlobeView {
  centerLatDeg: number;
  centerLonDeg: number;
  /** Radius of the whole Moon in pixels (larger than the panel when zoomed in). */
  radiusPx: number;
  cx: number;
  cy: number;
}

type Vec3 = [number, number, number];

const unit = (latDeg: number, lonDeg: number): Vec3 => {
  const lat = latDeg * RAD;
  const lon = lonDeg * RAD;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
};

/** Screen axes of the view, as directions in the Moon's own frame. */
export function viewAxes(view: Pick<GlobeView, 'centerLatDeg' | 'centerLonDeg'>): { east: Vec3; north: Vec3; out: Vec3 } {
  const lat = view.centerLatDeg * RAD;
  const lon = view.centerLonDeg * RAD;
  return {
    east: [-Math.sin(lon), Math.cos(lon), 0],
    north: [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)],
    out: unit(view.centerLatDeg, view.centerLonDeg),
  };
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function projectGlobe(latDeg: number, lonDeg: number, view: GlobeView): { x: number; y: number; visible: boolean } {
  const { east, north, out } = viewAxes(view);
  const v = unit(latDeg, lonDeg);
  return {
    x: view.cx + view.radiusPx * dot(v, east),
    y: view.cy - view.radiusPx * dot(v, north),
    visible: dot(v, out) > 0,
  };
}

/** Latitude and longitude under a screen point, or null when the point is off the Moon. */
export function unprojectGlobe(x: number, y: number, view: GlobeView): { latDeg: number; lonDeg: number } | null {
  const sx = (x - view.cx) / view.radiusPx;
  const sy = (view.cy - y) / view.radiusPx;
  const r2 = sx * sx + sy * sy;
  if (r2 > 1) return null;
  const sz = Math.sqrt(1 - r2);
  const { east, north, out } = viewAxes(view);
  const v: Vec3 = [
    sx * east[0] + sy * north[0] + sz * out[0],
    sx * east[1] + sy * north[1] + sz * out[1],
    sx * east[2] + sy * north[2] + sz * out[2],
  ];
  const latDeg = Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD;
  const lonDeg = ((Math.atan2(v[1], v[0]) / RAD) % 360 + 360) % 360;
  return { latDeg, lonDeg };
}

export function angularDistanceDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return Math.acos(Math.max(-1, Math.min(1, dot(unit(lat1, lon1), unit(lat2, lon2))))) / RAD;
}

/** The site closest to a point, if it is within maxDeg of it. */
export function nearestSite<T extends { latDeg: number; lonDeg: number }>(
  sites: readonly T[],
  latDeg: number,
  lonDeg: number,
  maxDeg: number,
): T | undefined {
  let best: T | undefined;
  let bestDistance = maxDeg;
  for (const site of sites) {
    const d = angularDistanceDeg(latDeg, lonDeg, site.latDeg, site.lonDeg);
    if (d <= bestDistance) {
      best = site;
      bestDistance = d;
    }
  }
  return best;
}

const START_LAT = -25;
/** At full zoom this latitude sits just inside the edge of the panel. */
const EDGE_LAT = -79;
const MARGIN_PX = 8;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** The opening move: progress 0 shows the whole near side, progress 1 the south polar cap. */
export function globeViewAt(progress: number, sizePx: number): GlobeView {
  const p = clamp01(progress);
  const turn = smooth(clamp01(p / 0.6));
  const zoom = smooth(clamp01((p - 0.4) / 0.6));
  const wholeRadius = sizePx / 2 - MARGIN_PX;
  const capRadius = wholeRadius / Math.sin((90 + EDGE_LAT) * RAD);
  return {
    centerLatDeg: START_LAT + (-90 - START_LAT) * turn,
    centerLonDeg: 0,
    radiusPx: wholeRadius * Math.pow(capRadius / wholeRadius, zoom),
    cx: sizePx / 2,
    cy: sizePx / 2,
  };
}

export interface GlobeLabelAnchor {
  x: number;
  y: number;
  align: 'left' | 'center';
}

/**
 * Clamp a label box (width x height, vertically centered at y) so all four corners stay
 * inside the globe circle with a 4 px inner margin.
 */
export function clampGlobeLabel(
  x: number,
  y: number,
  width: number,
  height: number,
  sizePx: number,
  align: 'left' | 'center' = 'left',
): { left: number; y: number } {
  const center = sizePx / 2;
  const maxRadius = Math.max(1, center - 6);
  const halfH = height / 2;
  const maxDy = Math.sqrt(Math.max(0, maxRadius * maxRadius - (width / 2) ** 2));
  const maxCenterOffset = Math.max(0, maxDy - halfH);
  const clampedY = Math.min(center + maxCenterOffset, Math.max(center - maxCenterOffset, y));
  const dy = Math.abs(clampedY - center) + halfH;
  const rim = Math.sqrt(Math.max(0, maxRadius * maxRadius - dy * dy));
  const desiredLeft = align === 'center' ? x - width / 2 : x;
  const left = width >= 2 * rim
    ? center - width / 2
    : Math.max(center - rim, Math.min(desiredLeft, center + rim - width));
  return { left, y: clampedY };
}

/**
 * Anchors for polar cap grid labels: South pole sits centered below the pole dot and clear
 * of the nearby Shackleton pin; 80 S sits inside its parallel so it stays clear of the bottom rim.
 */
export function polarLabelAnchors(view: GlobeView, fontHeight: number): {
  pole: GlobeLabelAnchor;
  lat85: GlobeLabelAnchor;
  lat80: GlobeLabelAnchor;
} {
  const pole = projectGlobe(-90, 0, view);
  const p85 = projectGlobe(-85, 180, view);
  const p80 = projectGlobe(-80, 180, view);
  return {
    pole: { x: pole.x, y: pole.y + 17 + fontHeight / 2, align: 'center' },
    lat85: { x: p85.x + 4, y: p85.y + 7, align: 'left' },
    lat80: { x: p80.x + 4, y: p80.y - 7, align: 'left' },
  };
}
