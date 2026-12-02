// The "window": Sun and Earth over the real terrain silhouette of the selected site.
import { horizonAt, visibleFraction, type BodyState, type SiteData, type SkyState } from '../engine/index';
import { decimal, getLanguage, t } from '../app/i18n';
import { pixelsPerDegree, skyToScreen, wrapDeg180, type SkyViewport } from '../app/projection';
import { relativeSolarIrradiance, type RenderQuality } from '../app/renderQuality';
import { azimuthRulerLabel, drawSkyGuides, drawSkyPointer, RETICLE_RADIUS, type SkyGuides, type SkyPointer } from './skyGuides';
import { canvasFont, canvasInk, theme } from './theme';
import type { SkyTerrainAppearance } from './lunarSurface';

export type SkyRuler = 'azimuth' | 'elevation';
type SkyInsets = { left: number; right: number; top: number; bottom: number };
type LabelBox = { x: number; y: number; width: number; height: number };

export interface SkyFrame {
  view: SkyViewport;
  site: SiteData;
  sky: SkyState;
  /** Screen areas covered by panels, so labels and scales stay clear of them. */
  safe: SkyInsets;
  caption?: LabelBox;
  rulerHighlights: Record<SkyRuler, number>;
  showStars: boolean;
  showHorizonGuide: boolean;
  showOffscreenDetails?: boolean;
  showInViewDetails?: boolean;
  showBodyLabels?: boolean;
  permanentEarthOutline?: boolean;
  guides?: SkyGuides;
  pointer?: SkyPointer;
  earthPortrait?: (diameterPx: number) => HTMLCanvasElement | undefined;
  solarLightQuality: RenderQuality;
  terrainAppearance?: SkyTerrainAppearance;
}

function overlaps(a: LabelBox, b: LabelBox): boolean {
  return a.x + a.width + 2 > b.x && b.x + b.width + 2 > a.x
    && a.y + a.height + 2 > b.y && b.y + b.height + 2 > a.y;
}

function rulerBounds(axis: SkyRuler, width: number, height: number, safe: SkyInsets) {
  const room = Math.max(1, theme.fontScale);
  const bottom = height - safe.bottom;
  const azimuthTop = Math.max(safe.top, bottom - Math.min(40 * room, height * 0.66));
  if (axis === 'azimuth') {
    return { x: safe.left + 4, y: azimuthTop, width: width - safe.left - safe.right - 8, height: bottom - azimuthTop - 3 };
  }
  return { x: safe.left + 6, y: Math.max(0, safe.top - 7), width: Math.min(60 * room, width - safe.left - safe.right - 12), height: azimuthTop - Math.max(0, safe.top - 7) };
}

export function skyRulerAt(x: number, y: number, width: number, height: number, safe: SkyInsets): SkyRuler | null {
  for (const axis of ['azimuth', 'elevation'] as const) {
    const area = rulerBounds(axis, width, height, safe);
    if (x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height) return axis;
  }
  return null;
}

// Illustrative backdrop only: a fixed random field that turns with the Sun.
const STARS = (() => {
  let seed = 20261114;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: 520 }, () => ({ az: random() * 360, el: random() * 60 - 3, a: 0.25 + random() * 0.6 }));
})();

function drawStars(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, sky } = frame;
  ctx.fillStyle = theme.stars;
  for (const star of STARS) {
    const p = skyToScreen(star.az + sky.sun.azDeg, star.el, view);
    if (p.x < 0 || p.x > view.width || p.y < 0) continue;
    ctx.globalAlpha = star.a * 0.55;
    ctx.fillRect(p.x, p.y, 1.2, 1.2);
  }
  ctx.globalAlpha = 1;
}

function discRadiusPx(body: BodyState, view: SkyViewport): number {
  // Discs keep the chosen enlargement even when heights are squeezed to fit a high Sun.
  return body.angularRadiusDeg * pixelsPerDegree(view) * (view.discScale ?? view.exaggeration);
}

function drawSunDisc(ctx: CanvasRenderingContext2D, body: BodyState, view: SkyViewport, quality: RenderQuality): void {
  const p = skyToScreen(body.azDeg, body.elDeg, view);
  const r = discRadiusPx(body, view);
  if (quality !== 'realistic') {
    const glowR = quality === 'light' ? r * 3 + 17 : r * 7 + 40;
    const glow = ctx.createRadialGradient(p.x, p.y, r * 0.6, p.x, p.y, glowR);
    glow.addColorStop(0, 'rgba(255, 196, 110, 0.55)');
    glow.addColorStop(0.25, 'rgba(255, 170, 70, 0.16)');
    glow.addColorStop(1, 'rgba(255, 170, 70, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);
  }
  ctx.fillStyle = theme.sunCore;
  if (quality !== 'light') {
    const core = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    core.addColorStop(0, quality === 'realistic' ? '#fffefa' : theme.sunCore);
    core.addColorStop(0.7, quality === 'realistic' ? '#fffdf6' : '#ffd58a');
    core.addColorStop(1, quality === 'realistic' ? '#e6e2d9' : theme.sun);
    ctx.fillStyle = core;
  }
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawSolarLens(ctx: CanvasRenderingContext2D, { view, sky, site, terrainAppearance }: SkyFrame): void {
  const { sun, earth } = sky;
  const p = skyToScreen(sun.azDeg, sun.elDeg, view);
  const r = discRadiusPx(sun, view);
  const horizon = horizonAt(terrainAppearance?.visualHorizon ?? site.horizon, sun.azDeg);
  const exposed = visibleFraction(sun.elDeg - horizon, sun.angularRadiusDeg);
  if (exposed <= 0) return;
  const earthPosition = skyToScreen(earth.azDeg, earth.elDeg, view);
  const discClearance = Math.hypot(p.x - earthPosition.x, p.y - earthPosition.y) - discRadiusPx(earth, view);
  const overlap = visibleFraction(discClearance, r);
  const edge = Math.min(p.x, view.width - p.x, p.y, view.height - p.y);
  const coverage = Math.max(0, Math.min(1, (edge + r) / (2 * r)));
  const strength = exposed * overlap * coverage * Math.min(1.15, relativeSolarIrradiance(sun.rangeKm));
  if (strength <= 0.001) return;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = Math.min(1, strength);
  // Keep sensor bloom near the disc edge, even when the camera zooms in.
  const glowRadius = r + 3.5;
  const glow = ctx.createRadialGradient(p.x, p.y, r * 0.9, p.x, p.y, glowRadius);
  glow.addColorStop(0, 'rgba(255, 251, 238, 0.28)');
  glow.addColorStop(0.38, 'rgba(255, 251, 238, 0.08)');
  glow.addColorStop(1, 'rgba(255, 251, 238, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(p.x - glowRadius, p.y - glowRadius, glowRadius * 2, glowRadius * 2);

  ctx.restore();
}

function drawEarthDisc(ctx: CanvasRenderingContext2D, body: BodyState, view: SkyViewport, portrait?: SkyFrame['earthPortrait']): void {
  const p = skyToScreen(body.azDeg, body.elDeg, view);
  const r = discRadiusPx(body, view);
  if (portrait && p.x + r > 0 && p.x - r < view.width && p.y + r > 0 && p.y - r < view.height) {
    const disc = portrait(2 * r);
    if (disc) {
      ctx.drawImage(disc, p.x - r, p.y - r, 2 * r, 2 * r);
      return;
    }
  }
  const halo = ctx.createRadialGradient(p.x, p.y, r, p.x, p.y, r * 1.9 + 8);
  halo.addColorStop(0, 'rgba(79, 157, 255, 0.28)');
  halo.addColorStop(1, 'rgba(79, 157, 255, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(p.x - r * 3, p.y - r * 3, r * 6, r * 6);
  const fill = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
  fill.addColorStop(0, theme.earthCore);
  fill.addColorStop(0.55, theme.earth);
  fill.addColorStop(1, '#1f4f9e');
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function terrainPath(ctx: CanvasRenderingContext2D, frame: SkyFrame): Array<{ x: number; y: number; az: number }> {
  const { view, site } = frame;
  const half = view.hFovDeg / 2 + 1;
  const points: Array<{ x: number; y: number; az: number }> = [];
  const ppd = pixelsPerDegree(view);
  const horizon = frame.terrainAppearance?.visualHorizon ?? site.horizon;
  const step = horizon.azStepDeg;
  const first = Math.floor((view.lookAzDeg - half) / step);
  const last = Math.ceil((view.lookAzDeg + half) / step);
  for (let i = first; i <= last; i++) {
    const az = i * step;
    const offset = az - view.lookAzDeg;
    const el = horizonAt(horizon, az);
    points.push({ x: view.width / 2 + offset * ppd, y: view.horizonY - el * ppd * view.exaggeration, az });
  }
  ctx.beginPath();
  ctx.moveTo(points[0].x, view.height);
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.lineTo(points[points.length - 1].x, view.height);
  ctx.closePath();
  return points;
}

function drawTerrain(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, sky } = frame;
  const points = terrainPath(ctx, frame);
  if (frame.terrainAppearance) {
    const top = Math.max(0, Math.min(...points.map(({ y }) => y)));
    if (top >= view.height) return;
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#181818';
    ctx.fillRect(0, 0, view.width, view.height);
    frame.terrainAppearance.paint(ctx, view, top);
    ctx.restore();
    return;
  }
  const fill = ctx.createLinearGradient(0, Math.min(view.horizonY - 160, view.height - 1), 0, view.height);
  fill.addColorStop(0, theme.terrainTop);
  fill.addColorStop(1, theme.terrainBottom);
  ctx.fillStyle = fill;
  ctx.fill();

  // Ridge line, warmed where the Sun grazes it.
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = theme.ridge;
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  const lit = sky.sun.visibleFraction;
  if (lit > 0) {
    ctx.lineWidth = 2;
    for (let i = 1; i < points.length; i++) {
      const distance = Math.abs(wrapDeg180(points[i].az - sky.sun.azDeg));
      if (distance > 28) continue;
      const strength = (1 - distance / 28) ** 2 * lit;
      ctx.strokeStyle = `rgba(${theme.litRidge}, ${(strength * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(points[i - 1].x, points[i - 1].y);
      ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    }
  }
}

function rulerInk(opacity: number, progress: number): string {
  const amount = progress * progress * (3 - 2 * progress);
  const channels = theme.axisRgb.map((base, index) => Math.round(base + (theme.axisActiveRgb[index] - base) * amount));
  return `rgba(${channels.join(', ')}, ${opacity + (1 - opacity) * amount})`;
}

function drawElevationRuler(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, safe, caption } = frame;
  const majorInk = rulerInk(theme.elevationOpacity, frame.rulerHighlights.elevation);
  const minorInk = rulerInk(0.22, frame.rulerHighlights.elevation);
  const ppd = pixelsPerDegree(view) * view.exaggeration;
  const room = Math.max(1, theme.fontScale);
  const x = safe.left + 14;
  const interval = [0.2, 0.5, 1, 2, 5, 10, 20, 30, 45].find((step) => step * ppd >= 24 * room) ?? 90;
  const minor = interval / 5;
  const bottom = Math.max(-90, (view.horizonY - rulerBounds('azimuth', view.width, view.height, safe).y) / ppd);
  const top = Math.min(90, (view.horizonY - safe.top - 6 * room) / ppd);
  ctx.font = canvasFont(500, 11);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (let tick = Math.ceil(bottom / minor); tick <= Math.floor(top / minor); tick++) {
    const el = tick * minor;
    const y = view.horizonY - el * ppd;
    const major = tick % 5 === 0;
    ctx.fillStyle = major ? majorInk : minorInk;
    const width = major ? 10 : 5;
    if (!caption || !overlaps({ x, y: y - 0.5, width, height: 1 }, caption)) ctx.fillRect(x, y - 0.5, width, 1);
    if (major) {
      const text = `${decimal(el, 1).replace(/[.,]0$/, '')}°`;
      if (!caption || !overlaps({ x: x + 15, y: y - 6 * room, width: ctx.measureText(text).width, height: 12 * room }, caption)) {
        ctx.fillText(text, x + 15, y);
      }
    }
  }
  if (!frame.showHorizonGuide) return;
  // The level line: elevation 0, where the horizon would be on a perfectly smooth Moon.
  ctx.strokeStyle = canvasInk(theme.horizonGuideOpacity);
  ctx.setLineDash([2, 6]);
  ctx.beginPath();
  ctx.moveTo(x + 44 * room, view.horizonY + 0.5);
  ctx.lineTo(view.width - safe.right - 12, view.horizonY + 0.5);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawAzimuthScale(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, safe, guides } = frame;
  const majorInk = rulerInk(theme.azimuthOpacity, frame.rulerHighlights.azimuth);
  const minorInk = rulerInk(0.28, frame.rulerHighlights.azimuth);
  const room = Math.max(1, theme.fontScale);
  const compact = view.height < 110;
  const y = view.height - safe.bottom - (compact ? 8 : 12);
  const tickY = y - (compact ? 14 : 22) * room;
  const half = view.hFovDeg / 2;
  ctx.font = canvasFont(600, 12);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const ppd = pixelsPerDegree(view);
  const detailed = view.hFovDeg <= 40;
  const step = detailed ? 1 : 5;
  const labelEvery = [2, 5, 10].find((interval) => interval * ppd >= 36 * room) ?? 15;
  const bearingStep = guides?.intermediateCardinals ? 22.5 : 45;
  const ticks = new Set<number>();
  for (const interval of [step, bearingStep]) {
    for (let az = Math.ceil((view.lookAzDeg - half) / interval) * interval; az <= view.lookAzDeg + half; az += interval) ticks.add(az);
  }
  const labels: { x: number; text: string; color: string; priority: number }[] = [];
  for (const az of ticks) {
    const x = view.width / 2 + (az - view.lookAzDeg) * ppd;
    if (x < safe.left + 8 || x > view.width - safe.right - 8) continue;
    const norm = ((az % 360) + 360) % 360;
    const bearing = azimuthRulerLabel(norm, guides);
    const clearOfBearing = Math.abs(norm - Math.round(norm / bearingStep) * bearingStep) * ppd >= 27 * room;
    if (bearing || (detailed && norm % labelEvery === 0 && clearOfBearing)) {
      const color = guides?.cardinalGuides && norm % 90 === 0 ? theme.earthLabel : majorInk;
      ctx.fillStyle = color;
      ctx.fillRect(x - 0.5, tickY, 1, 7);
      const priority = norm % 90 === 0 ? 3 : norm % 45 === 0 ? 2 : bearing ? 1 : 0;
      labels.push({ x, text: bearing || `${norm}°`, color, priority });
    } else {
      ctx.fillStyle = minorInk;
      ctx.fillRect(x - 0.5, tickY, 1, norm % 15 === 0 ? 5 : 3);
    }
  }
  const occupied: { left: number; right: number }[] = [];
  labels.sort((a, b) => b.priority - a.priority);
  for (const label of labels) {
    const width = ctx.measureText(label.text).width;
    const left = label.x - width / 2;
    const right = label.x + width / 2;
    if (left < safe.left + 2 || right > view.width - safe.right - 2) continue;
    if (occupied.some((mark) => right + 5 > mark.left && left - 5 < mark.right)) continue;
    ctx.fillStyle = label.color;
    ctx.fillText(label.text, label.x, y);
    occupied.push({ left, right });
  }
}

type Point = ReturnType<typeof skyToScreen>;

export function bodyOutlineStyle(name: string, visible: boolean, permanentEarthOutline = false): 'dashed' | 'solid' | undefined {
  if (name === 'Earth' && permanentEarthOutline) return 'solid';
  if (!visible) return 'dashed';
}

function drawBodyOutline(
  ctx: CanvasRenderingContext2D,
  frame: SkyFrame,
  name: string,
  p: Point,
  radius: number,
  color: string,
  style: 'dashed' | 'solid',
): void {
  const { view, sky } = frame;
  ctx.save();
  if (name === 'Sun') {
    const { earth } = sky;
    const earthPoint = skyToScreen(earth.azDeg, earth.elDeg, view);
    const earthRadius = Math.max(discRadiusPx(earth, view), earth.visible ? 0 : 5);
    if (Math.hypot(p.x - earthPoint.x, p.y - earthPoint.y) < radius + earthRadius + 1) {
      // Keep the hidden Sun's guide behind the foreground Earth, too.
      ctx.beginPath();
      ctx.rect(0, 0, view.width, view.height);
      ctx.moveTo(earthPoint.x + earthRadius, earthPoint.y);
      ctx.arc(earthPoint.x, earthPoint.y, earthRadius, 0, Math.PI * 2);
      ctx.clip('evenodd');
    }
  }
  ctx.strokeStyle = color;
  ctx.globalAlpha = style === 'solid' ? 1 : 0.55;
  ctx.setLineDash(style === 'solid' ? [] : [3, 4]);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function drawDirection(
  ctx: CanvasRenderingContext2D, area: LabelBox, center: Point, target: Point, color: string, caption?: LabelBox,
): { point: Point; box: LabelBox; size: number; labelBelow: boolean } | null {
  const size = area.height < 24 ? 4 : area.height < 48 ? 5 : 8;
  const inset = size + 1;
  if (area.width < inset * 2 || area.height < inset * 2) return null;
  const dx = target.x - center.x;
  const dy = target.y - center.y;
  const distance = Math.hypot(dx, dy);
  const ux = dx / distance;
  const uy = dy / distance;
  const left = area.x + inset;
  const right = area.x + area.width - inset;
  const top = area.y + inset;
  const bottom = area.y + area.height - inset;
  const origin = { x: clamp(center.x, left, right), y: clamp(center.y, top, bottom) };
  const tx = ux === 0 ? Infinity : ((ux > 0 ? right : left) - origin.x) / ux;
  const ty = uy === 0 ? Infinity : ((uy > 0 ? bottom : top) - origin.y) / uy;
  const t = Math.min(tx, ty);
  const point = { x: origin.x + ux * t, y: origin.y + uy * t };
  const box = { x: point.x - size, y: point.y - size, width: size * 2, height: size * 2 };
  if (caption && overlaps(box, caption)) {
    // Only shorten the ray where its tip would cover the comparison caption.
    const below = Math.max(area.y, caption.y + caption.height + 2);
    const beside = Math.max(area.x, caption.x + caption.width + 2);
    return drawDirection(ctx, { ...area, y: below, height: area.y + area.height - below }, center, target, color)
      ?? drawDirection(ctx, { ...area, x: beside, width: area.x + area.width - beside }, center, target, color);
  }
  const base = { x: point.x - ux * size * 0.65, y: point.y - uy * size * 0.65 };
  const wing = size * 0.68;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(point.x + ux * size, point.y + uy * size);
  ctx.lineTo(base.x - uy * wing, base.y + ux * wing);
  ctx.lineTo(base.x + uy * wing, base.y - ux * wing);
  ctx.closePath();
  ctx.fill();
  return {
    point,
    box,
    size,
    labelBelow: -uy >= Math.abs(ux),
  };
}

function placeLabel(
  area: LabelBox, point: Point, width: number, height: number, gap: number, belowFirst: boolean, blocked: LabelBox[],
): LabelBox | undefined {
  if (width > area.width || height > area.height) return;
  const below = { x: point.x - width / 2, y: point.y + gap };
  const above = { x: below.x, y: point.y - gap - height };
  const left = { x: point.x - gap - width, y: point.y - height / 2 };
  const right = { x: point.x + gap, y: left.y };
  const leftFirst = point.x > area.x + area.width / 2;
  const side = leftFirst ? [left, right] : [right, left];
  const candidates = belowFirst ? [below, ...side, above] : [...side, above, below];
  for (const candidate of candidates) {
    const x = clamp(candidate.x, area.x, area.x + area.width - width);
    const y = clamp(candidate.y, area.y, area.y + area.height - height);
    const box = { x, y, width, height };
    if (blocked.every((other) => !overlaps(box, other))) return box;
  }
}

function drawBodyLabels(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, safe, sky, caption } = frame;
  const room = Math.max(1, theme.fontScale);
  // The zoom controls float above the scene. Keep the left and lower rulers clear.
  const area = {
    x: safe.left + 67 * room,
    y: safe.top + 2,
    width: view.width - safe.left - safe.right - 67 * room - 7,
    height: view.height - safe.top - safe.bottom - (view.height < 110 ? 24 : 38) * room,
  };
  const center = { x: view.width / 2, y: view.height / 2 };
  const ppd = pixelsPerDegree(view);
  const compact = area.height < 55 || area.width < 190;
  const tight = area.height < 36;
  const lineHeight = (tight ? 10 : compact ? 12 : 16) * room;
  const titleFont = canvasFont(600, tight ? 10 : compact ? 11 : 13);
  const detailFont = canvasFont(400, tight ? 9 : compact ? 10 : 11);
  const showLabels = frame.showBodyLabels !== false;
  const bodies = [
    { name: 'Sun', body: sky.sun, color: theme.sunLabel },
    { name: 'Earth', body: sky.earth, color: theme.earthLabel },
  ].map((entry) => {
    const { body, name, color } = entry;
    const p = skyToScreen(body.azDeg, body.elDeg, view);
    const discRadius = discRadiusPx(body, view);
    const radius = Math.max(discRadius, 5);
    const outside = p.x < safe.left || p.x >= view.width - safe.right || p.y < 0 || p.y >= view.height - safe.bottom;
    const outline = bodyOutlineStyle(name, body.visible, frame.permanentEarthOutline);
    if (outline === 'solid') drawBodyOutline(ctx, frame, name, p, discRadius, theme.earthLabel, outline);
    if (outline === 'dashed' && !outside) drawBodyOutline(ctx, frame, name, p, radius, color, outline);
    return { ...entry, p, radius, outside, marker: showLabels && outside ? drawDirection(ctx, area, center, p, color, caption) : null };
  });
  if (!showLabels) return;
  const reserved = bodies.flatMap(({ marker }) => marker ? [marker.box] : []);
  if (caption) reserved.push(caption);
  if (frame.guides?.cameraReticle) {
    const radius = RETICLE_RADIUS + 2;
    reserved.push({ x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2 });
  }
  const occupied = [...reserved];

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  bodies.sort((a, b) => Number(a.outside) - Number(b.outside));
  for (const { body, name: bodyName, color, p, radius, outside, marker } of bodies) {
    if (outside && !marker) continue;
    const name = t(bodyName);
    const point = marker?.point ?? p;
    const gap = (marker?.size ?? radius) + 5;
    const layouts: string[][] = [];
    if (marker && frame.showOffscreenDetails) {
      const az = (p.x - center.x) / ppd;
      const el = (center.y - p.y) / (ppd * view.exaggeration);
      const azText = decimal(Math.abs(az), 1);
      const angles = [
        Math.abs(az) >= 0.05 ? t(az < 0 ? '{angle}° left' : '{angle}° right', { angle: azText }) : '',
        Math.abs(el) >= 0.05 ? t(el < 0 ? '{angle}° below' : '{angle}° above', { angle: decimal(Math.abs(el), 1) }) : '',
      ].filter(Boolean);
      if (angles.length) layouts.push([name, angles.join(' · ')]);
      if (angles.length === 2) layouts.push([`${name} · ${angles[1]}`, angles[0]], [name, ...angles]);
      if (angles.length) layouts.push([`${name} · ${angles.join(' · ')}`]);
      if (angles.length === 2 && tight) {
        const direction = getLanguage() === 'pt-BR' ? (az < 0 ? 'E' : 'D') : az < 0 ? 'L' : 'R';
        layouts.push([`${name} · ${azText}° ${direction} ${angles[1]}`], [`${name} · ${angles[1]}`]);
      }
    } else if (!outside && frame.showInViewDetails !== false) {
      const detail = body.visible ? t('{angle}° above terrain', { angle: decimal(body.marginDeg, 1) }) : t('behind terrain');
      layouts.push([name, detail]);
    }
    layouts.push([name]);
    let placement: { box: LabelBox; lines: string[] } | undefined;
    for (const lines of layouts) {
      const width = Math.ceil(Math.max(...lines.map((line, index) => {
        ctx.font = index ? detailFont : titleFont;
        return ctx.measureText(line).width;
      }))) + 2;
      const height = lines.length * lineHeight;
      const below = marker?.labelBelow ?? false;
      const box = placeLabel(area, point, width, height, gap, below, occupied);
      if (box) {
        placement = { box, lines };
        break;
      }
      if (marker && !placement) {
        // If space runs out, only the two directional labels may share space.
        const fallback = placeLabel(area, point, width, height, gap, below, reserved);
        if (fallback) placement = { box: fallback, lines };
      }
    }
    if (!placement) continue;
    const { box, lines } = placement;
    for (const [index, line] of lines.entries()) {
      ctx.font = index ? detailFont : titleFont;
      ctx.fillStyle = index ? theme.muted : color;
      ctx.fillText(line, box.x + box.width / 2, box.y + (index + 0.5) * lineHeight);
    }
    occupied.push(box);
    if (!marker) reserved.push(box);
  }
}

export function drawSky(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, sky } = frame;
  ctx.fillStyle = theme.sky;
  ctx.fillRect(0, 0, view.width, view.height);
  if (frame.showStars) drawStars(ctx, frame);
  // Paint from farthest to nearest: Sun, Earth, then the foreground terrain.
  drawSunDisc(ctx, sky.sun, view, frame.solarLightQuality);
  drawEarthDisc(ctx, sky.earth, view, frame.earthPortrait);
  drawTerrain(ctx, frame);
  if (frame.solarLightQuality === 'realistic') drawSolarLens(ctx, frame);
  const { guides } = frame;
  if (frame.pointer) drawSkyPointer(ctx, view, frame.pointer);
  if (guides && (guides.angularGrid || guides.cardinalGuides || guides.cameraReticle)) {
    drawSkyGuides(ctx, frame, guides);
  }
  drawElevationRuler(ctx, frame);
  drawAzimuthScale(ctx, frame);
  drawBodyLabels(ctx, frame);
}
