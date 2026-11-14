// The "window": Sun and Earth over the real terrain silhouette of the selected site.
import { horizonAt, type BodyState, type SiteData, type SkyState } from '../engine/index';
import { pixelsPerDegree, skyToScreen, wrapDeg180, type SkyViewport } from '../app/projection';
import { CARDINALS, theme } from './theme';

export interface SkyFrame {
  view: SkyViewport;
  site: SiteData;
  sky: SkyState;
  /** Screen areas covered by panels, so labels and scales stay clear of them. */
  safe: { left: number; right: number; top: number; bottom: number };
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
  ctx.fillStyle = '#cfd8ee';
  for (const star of STARS) {
    const p = skyToScreen(star.az + sky.sun.azDeg, star.el, view);
    if (p.x < 0 || p.x > view.width || p.y < 0) continue;
    ctx.globalAlpha = star.a * 0.55;
    ctx.fillRect(p.x, p.y, 1.2, 1.2);
  }
  ctx.globalAlpha = 1;
}

function discRadiusPx(body: BodyState, view: SkyViewport): number {
  return Math.max(1.6, body.angularRadiusDeg * pixelsPerDegree(view) * view.exaggeration);
}

function drawSunDisc(ctx: CanvasRenderingContext2D, body: BodyState, view: SkyViewport): void {
  const p = skyToScreen(body.azDeg, body.elDeg, view);
  const r = discRadiusPx(body, view);
  const glowR = r * 7 + 40;
  const glow = ctx.createRadialGradient(p.x, p.y, r * 0.6, p.x, p.y, glowR);
  glow.addColorStop(0, 'rgba(255, 196, 110, 0.55)');
  glow.addColorStop(0.25, 'rgba(255, 170, 70, 0.16)');
  glow.addColorStop(1, 'rgba(255, 170, 70, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);
  const core = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  core.addColorStop(0, theme.sunCore);
  core.addColorStop(0.7, '#ffd58a');
  core.addColorStop(1, theme.sun);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawEarthDisc(ctx: CanvasRenderingContext2D, body: BodyState, view: SkyViewport): void {
  const p = skyToScreen(body.azDeg, body.elDeg, view);
  const r = discRadiusPx(body, view);
  const halo = ctx.createRadialGradient(p.x, p.y, r, p.x, p.y, r * 1.9 + 8);
  halo.addColorStop(0, 'rgba(79, 157, 255, 0.28)');
  halo.addColorStop(1, 'rgba(79, 157, 255, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(p.x - r * 3, p.y - r * 3, r * 6, r * 6);
  const fill = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
  fill.addColorStop(0, theme.earthLight);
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
  for (let offset = -half; offset <= half; offset += 0.5) {
    const az = view.lookAzDeg + offset;
    const el = horizonAt(site.horizon, az);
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
  const fill = ctx.createLinearGradient(0, view.horizonY - 160, 0, view.height);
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
      ctx.strokeStyle = `rgba(255, 190, 100, ${(strength * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(points[i - 1].x, points[i - 1].y);
      ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    }
  }
}

function drawElevationRuler(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, safe } = frame;
  const ppd = pixelsPerDegree(view) * view.exaggeration;
  const x = safe.left + 14;
  const labelEvery = ppd >= 26 ? 2 : ppd >= 12 ? 5 : 10;
  const top = Math.floor((view.horizonY - 70) / ppd);
  ctx.font = `500 11px ${theme.font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (let el = -4; el <= top; el++) {
    const y = view.horizonY - el * ppd;
    if (y > view.height - safe.bottom - 34 || y < safe.top) continue;
    const major = el % labelEvery === 0;
    if (!major && ppd < 8) continue;
    ctx.fillStyle = major ? 'rgba(233, 237, 245, 0.55)' : 'rgba(233, 237, 245, 0.22)';
    ctx.fillRect(x, y - 0.5, major ? 10 : 5, 1);
    if (major) ctx.fillText(`${el}°`, x + 15, y);
  }
  // The level line: elevation 0, where the horizon would be on a perfectly smooth Moon.
  ctx.strokeStyle = 'rgba(233, 237, 245, 0.13)';
  ctx.setLineDash([2, 6]);
  ctx.beginPath();
  ctx.moveTo(x + 44, view.horizonY + 0.5);
  ctx.lineTo(view.width - safe.right - 12, view.horizonY + 0.5);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawAzimuthScale(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, safe } = frame;
  const y = view.height - safe.bottom - 12;
  const half = view.hFovDeg / 2;
  ctx.font = `600 12px ${theme.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const first = Math.ceil((view.lookAzDeg - half) / 5) * 5;
  for (let az = first; az <= view.lookAzDeg + half; az += 5) {
    const x = view.width / 2 + (az - view.lookAzDeg) * pixelsPerDegree(view);
    if (x < safe.left + 8 || x > view.width - safe.right - 8) continue;
    const norm = ((az % 360) + 360) % 360;
    if (norm % 45 === 0) {
      ctx.fillStyle = 'rgba(233, 237, 245, 0.85)';
      ctx.fillRect(x - 0.5, y - 22, 1, 7);
      ctx.fillText(CARDINALS[norm / 45], x, y);
    } else {
      ctx.fillStyle = 'rgba(233, 237, 245, 0.28)';
      ctx.fillRect(x - 0.5, y - 22, 1, norm % 15 === 0 ? 5 : 3);
    }
  }
}

function drawBodyLabel(
  ctx: CanvasRenderingContext2D,
  frame: SkyFrame,
  name: string,
  body: BodyState,
  color: string,
): void {
  const { view, safe } = frame;
  const offset = wrapDeg180(body.azDeg - view.lookAzDeg);
  const half = view.hFovDeg / 2;
  ctx.font = `600 13px ${theme.font}`;
  ctx.textBaseline = 'middle';

  const leftEdge = safe.left + 60;
  const rightEdge = view.width - safe.right - 16;
  const p = skyToScreen(body.azDeg, body.elDeg, view);
  if (Math.abs(offset) > half || p.x < safe.left || p.x > view.width - safe.right) {
    // Outside the window: point toward it from the nearest edge.
    const toRight = offset > 0;
    const y = Math.max(safe.top + 14, view.horizonY - 90) - (name === 'Earth' ? 0 : -24);
    ctx.fillStyle = body.visible ? color : theme.hidden;
    ctx.textAlign = toRight ? 'right' : 'left';
    const text = `${name}, ${Math.round(Math.abs(offset))}° to the ${toRight ? 'right' : 'left'}`;
    ctx.fillText(toRight ? `${text}  ▶` : `◀  ${text}`, toRight ? rightEdge : leftEdge, y);
    return;
  }

  const r = discRadiusPx(body, view);
  if (!body.visible) {
    // Behind terrain: show where it is with a dashed outline drawn over the ground.
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(r, 5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  const labelX = p.x + Math.max(r, 5) + 10;
  const flip = labelX + 120 > view.width - safe.right;
  ctx.textAlign = flip ? 'right' : 'left';
  const x = flip ? p.x - Math.max(r, 5) - 10 : labelX;
  const y = Math.min(p.y - 2, view.height - safe.bottom - 52);
  ctx.fillStyle = body.visible ? color : theme.muted;
  ctx.fillText(name, x, y - 8);
  ctx.font = `400 12px ${theme.font}`;
  ctx.fillStyle = theme.muted;
  ctx.fillText(body.visible ? `${body.marginDeg.toFixed(1)}° above terrain` : 'behind terrain', x, y + 9);
}

export function drawSky(ctx: CanvasRenderingContext2D, frame: SkyFrame): void {
  const { view, sky } = frame;
  ctx.fillStyle = theme.sky;
  ctx.fillRect(0, 0, view.width, view.height);
  drawStars(ctx, frame);
  // Bodies first, terrain on top: whatever the ground covers is really hidden.
  drawEarthDisc(ctx, sky.earth, view);
  drawSunDisc(ctx, sky.sun, view);
  drawTerrain(ctx, frame);
  drawElevationRuler(ctx, frame);
  drawAzimuthScale(ctx, frame);
  drawBodyLabel(ctx, frame, 'Earth', sky.earth, theme.earthLight);
  drawBodyLabel(ctx, frame, 'Sun', sky.sun, theme.sun);
}
