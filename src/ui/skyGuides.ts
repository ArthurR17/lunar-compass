import { pixelsPerDegree, screenToAz, wrapDeg180, type SkyViewport } from '../app/projection';
import { decimal, getLanguage, t } from '../app/i18n';
import { horizonAt, type HorizonProfile, type SkyState } from '../engine/index';
import type { SkyFrame } from './skyCanvas';
import { canvasInk, cardinalLabel, theme } from './theme';

export interface SkyGuides {
  angularGrid: boolean;
  cardinalGuides: boolean;
  intermediateCardinals: boolean;
  azimuthDegrees: boolean;
  cameraReticle: boolean;
  technicalReadout: boolean;
}

export type SkyPointer = { x: number; y: number };

const INTERCARDINALS = ['NNE', 'ENE', 'ESE', 'SSE', 'SSW', 'WSW', 'WNW', 'NNW'];
const INTERCARDINALS_PT = ['NNE', 'LNE', 'LSE', 'SSE', 'SSO', 'OSO', 'ONO', 'NNO'];

export function azimuthRulerLabel(azimuth: number, guides?: Pick<SkyGuides, 'intermediateCardinals' | 'azimuthDegrees'>): string {
  const az = ((azimuth % 360) + 360) % 360;
  if (az % (guides?.intermediateCardinals ? 22.5 : 45) !== 0) return '';
  if (guides?.azimuthDegrees) return `${decimal(az, Number(!Number.isInteger(az)))}°`;
  if (az % 45 === 0) return cardinalLabel(az / 45);
  const labels = getLanguage() === 'pt-BR' ? INTERCARDINALS_PT : INTERCARDINALS;
  return labels[Math.floor(az / 45)];
}

export function skyPointerReading(point: SkyPointer, view: SkyViewport, horizon: Pick<HorizonProfile, 'azStepDeg' | 'elevDeg'>) {
  const elDeg = (view.horizonY - point.y) / (pixelsPerDegree(view) * view.exaggeration);
  if (!Number.isFinite(elDeg) || Math.abs(elDeg) > 90) return null;
  const azDeg = screenToAz(point.x, view);
  const horizonDeg = horizonAt(horizon, azDeg);
  return { azDeg, elDeg, horizonDeg, marginDeg: elDeg - horizonDeg };
}

export function drawSkyPointer(ctx: CanvasRenderingContext2D, view: SkyViewport, { x, y }: SkyPointer): void {
  ctx.save();
  ctx.strokeStyle = canvasInk(0.54);
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, view.height);
  ctx.moveTo(0, y);
  ctx.lineTo(view.width, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

const GRID_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 45, 90];
const RAD = Math.PI / 180;
export const RETICLE_RADIUS = 15;

function gridSpacing(view: SkyViewport) {
  const px = pixelsPerDegree(view);
  return {
    az: GRID_STEPS.find((step) => step * px >= 66) ?? 90,
    el: GRID_STEPS.find((step) => step * px * view.exaggeration >= 48) ?? 90,
  };
}

export function drawSkyGuides(
  ctx: CanvasRenderingContext2D, { view, safe }: SkyFrame, guides: SkyGuides,
): void {
  const px = pixelsPerDegree(view);
  const pxElevation = px * view.exaggeration;
  const cx = view.width / 2;
  const cy = view.height / 2;
  const room = Math.max(1, theme.fontScale);
  const left = safe.left + 67 * room;
  const right = view.width - safe.right - 7;
  const top = view.height < 110 ? Math.min(safe.top, view.height / 4) : safe.top;
  const bottom = view.height - safe.bottom - (view.height < 110 ? 22 : 34) * room;

  ctx.save();
  ctx.lineWidth = 1;
  if (left < right && top < bottom && (guides.angularGrid || guides.cardinalGuides)) {
    const west = view.lookAzDeg + (left - cx) / px;
    const east = view.lookAzDeg + (right - cx) / px;
    const meridians = (interval: number) => {
      for (let az = Math.ceil(west / interval) * interval; az <= east; az += interval) {
        const x = cx + (az - view.lookAzDeg) * px;
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
      }
    };
    if (guides.angularGrid) {
      const step = gridSpacing(view);
      const low = Math.max(-90, (view.horizonY - bottom) / pxElevation);
      const high = Math.min(90, (view.horizonY - top) / pxElevation);
      ctx.strokeStyle = theme.grid;
      ctx.beginPath();
      meridians(step.az);
      for (let el = Math.ceil(low / step.el); el <= Math.floor(high / step.el); el++) {
        const y = view.horizonY - el * step.el * pxElevation;
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
      }
      ctx.stroke();
    }
    if (guides.cardinalGuides) {
      ctx.strokeStyle = theme.bearing;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      meridians(90);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  if (guides.cameraReticle) {
    const gap = 5;
    ctx.strokeStyle = canvasInk(0.74);
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(cx + side * gap, cy);
      ctx.lineTo(cx + side * RETICLE_RADIUS, cy);
      ctx.moveTo(cx, cy + side * gap);
      ctx.lineTo(cx, cy + side * RETICLE_RADIUS);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function skyGuideReadout(view: SkyViewport, { sun, earth }: SkyState, guides: SkyGuides) {
  const readings: string[] = [];
  const scale: string[] = [];
  if (guides.technicalReadout) {
    const pxElevation = pixelsPerDegree(view) * view.exaggeration;
    const az = (Math.round(view.lookAzDeg * 10) + 3600) % 3600 / 10;
    const el = Math.round((view.horizonY - view.height / 2) / pxElevation * 10) / 10;
    const angle = Math.sin((sun.elDeg - earth.elDeg) * RAD / 2) ** 2
      + Math.cos(sun.elDeg * RAD) * Math.cos(earth.elDeg * RAD)
      * Math.sin(wrapDeg180(sun.azDeg - earth.azDeg) * RAD / 2) ** 2;
    const separation = 2 * Math.asin(Math.sqrt(Math.min(1, angle))) / RAD;
    readings.push(
      `AZ ${decimal(az, 1)}°`, `EL ${el > 0 ? '+' : ''}${decimal(el, 1)}°`,
      t('Sun–Earth {angle}°', { angle: decimal(separation, 1) }),
    );
    scale.push(t('FOV {horizontal}° H × {vertical}° V', {
      horizontal: decimal(view.hFovDeg, 1), vertical: decimal(view.height / pxElevation, 1),
    }));
  }
  if (guides.angularGrid) {
    const spacing = gridSpacing(view);
    scale.push(t('Grid {az}° AZ × {el}° EL', {
      az: decimal(spacing.az, Number(!Number.isInteger(spacing.az))),
      el: decimal(spacing.el, Number(!Number.isInteger(spacing.el))),
    }));
  }
  return { readings: readings.join(' · '), scale: scale.join(' · ') };
}
