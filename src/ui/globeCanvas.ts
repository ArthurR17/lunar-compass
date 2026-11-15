// Draws the Moon as a plain shaded ball (no photograph): the sunlit side at the time shown,
// a latitude/longitude grid, and labels. Site pins are real buttons placed over the canvas.
import { projectGlobe, viewAxes, type GlobeView } from '../app/globe';
import { t } from '../app/i18n';
import { canvasFont, theme } from './theme';

const RAD = Math.PI / 180;
const LIT = [182, 188, 202];
const DARK = [20, 25, 38];

let buffer: ImageData | null = null;

export function drawGlobe(
  canvas: HTMLCanvasElement,
  sizePx: number,
  view: GlobeView,
  subSolar: { latDeg: number; lonDeg: number },
  /** 0 = whole globe, 1 = zoomed on the polar cap (controls how much grid detail is drawn). */
  zoom: number,
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const px = Math.round(sizePx * dpr);
  if (canvas.width !== px || canvas.height !== px) {
    canvas.width = px;
    canvas.height = px;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!buffer || buffer.width !== px) buffer = ctx.createImageData(px, px);
  const data = buffer.data;

  // Sun direction expressed along the screen axes.
  const { east, north, out } = viewAxes(view);
  const lat = subSolar.latDeg * RAD;
  const lon = subSolar.lonDeg * RAD;
  const sun = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const sunX = sun[0] * east[0] + sun[1] * east[1] + sun[2] * east[2];
  const sunY = sun[0] * north[0] + sun[1] * north[1] + sun[2] * north[2];
  const sunZ = sun[0] * out[0] + sun[1] * out[1] + sun[2] * out[2];

  const panelRadius = sizePx / 2 - 2;
  let o = 0;
  for (let j = 0; j < px; j++) {
    const y = (j + 0.5) / dpr;
    for (let i = 0; i < px; i++, o += 4) {
      const x = (i + 0.5) / dpr;
      const dx = x - view.cx;
      const dy = view.cy - y;
      const inPanel = (x - sizePx / 2) ** 2 + (y - sizePx / 2) ** 2 <= panelRadius * panelRadius;
      const sx = dx / view.radiusPx;
      const sy = dy / view.radiusPx;
      const r2 = sx * sx + sy * sy;
      if (!inPanel || r2 > 1) {
        data[o + 3] = 0;
        continue;
      }
      const sz = Math.sqrt(1 - r2);
      const light = Math.max(0, sx * sunX + sy * sunY + sz * sunZ);
      // Grazing light is the normal state at the poles, so lift the low end to keep it readable.
      const k = Math.pow(light, 0.55);
      const limb = 0.72 + 0.28 * sz;
      data[o] = (DARK[0] + (LIT[0] - DARK[0]) * k) * limb;
      data[o + 1] = (DARK[1] + (LIT[1] - DARK[1]) * k) * limb;
      data[o + 2] = (DARK[2] + (LIT[2] - DARK[2]) * k) * limb;
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(buffer, 0, 0);

  // Grid and labels in CSS pixels, clipped to the panel circle.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(sizePx / 2, sizePx / 2, panelRadius, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineWidth = 1;
  const line = (points: Array<[number, number]>, alpha: number) => {
    ctx.strokeStyle = `rgba(233, 237, 245, ${alpha})`;
    ctx.beginPath();
    let pen = false;
    for (const [la, lo] of points) {
      const p = projectGlobe(la, lo, view);
      if (!p.visible) {
        pen = false;
        continue;
      }
      if (pen) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
      pen = true;
    }
    ctx.stroke();
  };
  const parallelStep = zoom > 0.6 ? 2 : 15;
  const detail = zoom > 0.6;
  for (let la = detail ? -88 : -75; la <= (detail ? -76 : 75); la += parallelStep) {
    const pts: Array<[number, number]> = [];
    for (let lo = 0; lo <= 360; lo += 4) pts.push([la, lo]);
    line(pts, la % 10 === 0 || !detail ? 0.2 : 0.09);
  }
  for (let lo = 0; lo < 360; lo += 30) {
    const pts: Array<[number, number]> = [];
    for (let la = -90; la <= 90; la += 3) pts.push([la, lo]);
    line(pts, 0.14);
  }

  if (detail) {
    ctx.font = canvasFont(500, 10);
    ctx.fillStyle = '#edf1f7';
    ctx.strokeStyle = '#192736';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = (text: string, x: number, y: number) => {
      const width = ctx.measureText(text).width;
      const rim = Math.sqrt(Math.max(0, panelRadius ** 2 - (y - sizePx / 2) ** 2));
      const left = Math.max(sizePx / 2 - rim + 4, Math.min(x, sizePx / 2 + rim - width - 4));
      ctx.strokeText(text, left, y);
      ctx.fillText(text, left, y);
    };
    for (const la of [-80, -85]) {
      const p = projectGlobe(la, 180, view);
      label(`${-la}° S`, p.x + 4, p.y + 8);
    }
    const pole = projectGlobe(-90, 0, view);
    ctx.beginPath();
    ctx.arc(pole.x, pole.y, 2, 0, Math.PI * 2);
    ctx.fill();
    label(t('South pole'), pole.x + 6, pole.y + 9);
  }
  ctx.restore();

  ctx.strokeStyle = theme.globeRim;
  ctx.beginPath();
  ctx.arc(sizePx / 2, sizePx / 2, panelRadius, 0, Math.PI * 2);
  ctx.stroke();
}
