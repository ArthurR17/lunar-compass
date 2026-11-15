// Mini compass: the whole horizon seen from above. North is up. The band between the outer
// edge and the inner ring covers elevations from -6 to +18 degrees, so the terrain shows as a
// jagged ring and the Sun and Earth as dots at their compass direction.
import type { BodyState, SiteData, SkyState } from '../engine/index';
import { canvasFont, canvasInk, cardinalLabel, theme } from './theme';

const EL_MIN = -6;
const RAD = Math.PI / 180;

export function drawCompass(
  ctx: CanvasRenderingContext2D,
  size: number,
  site: SiteData,
  sky: SkyState,
  lookAzDeg: number,
  hFovDeg: number,
  /** Elevation at the inner end of the band: 18 for polar sites, 90 (the zenith, at the center) when a body is high. */
  elMax: number,
): void {
  const c = size / 2;
  const outer = Math.max(1, c - 16 * Math.max(1, theme.fontScale));
  const inner = elMax >= 90 ? 0 : outer * 0.3;
  const radius = (el: number) => {
    const f = (Math.min(elMax, Math.max(EL_MIN, el)) - EL_MIN) / (elMax - EL_MIN);
    return outer - f * (outer - inner);
  };
  const point = (az: number, r: number) => ({ x: c + r * Math.sin(az * RAD), y: c - r * Math.cos(az * RAD) });

  ctx.clearRect(0, 0, size, size);

  // Field of view of the main window.
  ctx.fillStyle = canvasInk(theme.compassFieldOpacity);
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.arc(c, c, outer, (lookAzDeg - hFovDeg / 2 - 90) * RAD, (lookAzDeg + hFovDeg / 2 - 90) * RAD);
  ctx.closePath();
  ctx.fill();

  // Terrain: filled from the outer edge in to the terrain line.
  ctx.beginPath();
  ctx.arc(c, c, outer, 0, Math.PI * 2);
  const { azStepDeg, elevDeg } = site.horizon;
  for (let i = elevDeg.length; i >= 0; i--) {
    const p = point((i % elevDeg.length) * azStepDeg, radius(elevDeg[i % elevDeg.length]));
    if (i === elevDeg.length) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = theme.compassGround;
  ctx.fill('evenodd');

  // Level ring (elevation 0) and outer rim.
  ctx.strokeStyle = canvasInk(theme.compassLevelOpacity);
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  ctx.beginPath();
  ctx.arc(c, c, radius(0), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = canvasInk(theme.compassRimOpacity);
  ctx.beginPath();
  ctx.arc(c, c, outer, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = canvasFont(600, 11);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (elMax >= 90) {
    // Whole-sky mode: the center is straight overhead.
    ctx.fillStyle = theme.muted;
    ctx.fillRect(c - 3, c - 0.5, 7, 1);
    ctx.fillRect(c - 0.5, c - 3, 1, 7);
  }
  ctx.fillStyle = theme.text;
  ctx.fillText('N', c, c - outer - 8);
  ctx.fillStyle = theme.muted;
  ctx.fillText(cardinalLabel(2), c + outer + 9, c);
  ctx.fillText('S', c, c + outer + 9);
  ctx.fillText(cardinalLabel(6), c - outer - 9, c);

  const dot = (body: BodyState, color: string, r: number) => {
    const p = point(body.azDeg, radius(body.elDeg));
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    if (body.visible) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.fillStyle = theme.ink;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  };
  dot(sky.earth, theme.earth, 5.5);
  dot(sky.sun, theme.sun, 4.5);
}
