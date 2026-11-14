// Two-lane timeline: when the Sun is up, when the Earth is in view, and a draggable marker.
import type { TimeWindow } from '../engine/index';
import type { SiteWindows } from '../app/windowCache';
import { formatUtcDate } from '../app/format';
import { theme } from './theme';

const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const GUTTER = 50;
const PAD_RIGHT = 14;
const LANE_H = 14;
const SUN_Y = 10;
const EARTH_Y = 30;
const AXIS_Y = 52;

export interface TimelineRange {
  startMs: number;
  spanMs: number;
}

export interface TimelineGeometry {
  width: number;
  height: number;
}

export function timeToX(tMs: number, range: TimelineRange, width: number): number {
  return GUTTER + ((tMs - range.startMs) / range.spanMs) * (width - GUTTER - PAD_RIGHT);
}

export function xToTime(x: number, range: TimelineRange, width: number): number {
  return range.startMs + ((x - GUTTER) / (width - GUTTER - PAD_RIGHT)) * range.spanMs;
}

function drawLane(
  ctx: CanvasRenderingContext2D,
  windows: TimeWindow[],
  y: number,
  color: string,
  range: TimelineRange,
  width: number,
  coverage: { startMs: number; endMs: number },
): void {
  const x0 = timeToX(Math.max(range.startMs, coverage.startMs), range, width);
  const x1 = timeToX(Math.min(range.startMs + range.spanMs, coverage.endMs), range, width);
  ctx.fillStyle = 'rgba(233, 237, 245, 0.07)';
  ctx.fillRect(x0, y, x1 - x0, LANE_H);
  ctx.fillStyle = color;
  const rangeEnd = range.startMs + range.spanMs;
  for (const w of windows) {
    if (w.endMs <= range.startMs) continue;
    if (w.startMs >= rangeEnd) break;
    const a = timeToX(Math.max(w.startMs, range.startMs), range, width);
    const b = timeToX(Math.min(w.endMs, rangeEnd), range, width);
    ctx.fillRect(a, y, Math.max(1, b - a), LANE_H);
  }
}

/** Everything except the marker. Redrawn only when the site, the range or the size changes. */
export function drawTimelineBase(
  ctx: CanvasRenderingContext2D,
  geometry: TimelineGeometry,
  windows: SiteWindows,
  range: TimelineRange,
  coverage: { startMs: number; endMs: number },
): void {
  const { width, height } = geometry;
  ctx.clearRect(0, 0, width, height);
  ctx.font = `500 12px ${theme.font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.sun;
  ctx.fillText('Sun', 2, SUN_Y + LANE_H / 2);
  ctx.fillStyle = theme.earthLight;
  ctx.fillText('Earth', 2, EARTH_Y + LANE_H / 2);

  drawLane(ctx, windows.sun, SUN_Y, theme.sun, range, width, coverage);
  drawLane(ctx, windows.earth, EARTH_Y, theme.earth, range, width, coverage);

  // Date ticks (UTC days).
  const days = range.spanMs / DAY;
  const rangeEnd = range.startMs + range.spanMs;
  ctx.font = `400 11px ${theme.font}`;
  ctx.textBaseline = 'top';
  let lastLabelX = -Infinity;
  for (let t = Math.ceil(range.startMs / DAY) * DAY; t <= rangeEnd; t += DAY) {
    const d = new Date(t);
    const dayOfMonth = d.getUTCDate();
    const x = timeToX(t, range, width);
    const labelled = days <= 45 ? dayOfMonth % 5 === 0 || dayOfMonth === 1 : days <= 120 ? dayOfMonth === 1 || dayOfMonth === 15 : dayOfMonth === 1;
    if (days <= 120 || labelled) {
      ctx.fillStyle = labelled ? 'rgba(233, 237, 245, 0.5)' : 'rgba(233, 237, 245, 0.18)';
      ctx.fillRect(x - 0.5, AXIS_Y - 4, 1, labelled ? 6 : 3);
    }
    if (labelled && x - lastLabelX > 46 && x < width - 60) {
      ctx.fillStyle = theme.muted;
      ctx.textAlign = 'center';
      ctx.fillText(days > 120 ? `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}` : `${dayOfMonth} ${MONTHS[d.getUTCMonth()]}`, x, AXIS_Y + 5);
      lastLabelX = x;
    }
  }

  // Where the data starts and ends, when either limit is on screen.
  const limit = (tMs: number, text: string, align: CanvasTextAlign) => {
    if (tMs < range.startMs || tMs > rangeEnd) return;
    const x = timeToX(tMs, range, width);
    ctx.fillStyle = 'rgba(233, 237, 245, 0.7)';
    ctx.fillRect(x - 0.5, SUN_Y - 4, 1, EARTH_Y + LANE_H - SUN_Y + 8);
    ctx.textAlign = align;
    ctx.fillStyle = theme.text;
    ctx.font = `500 11px ${theme.font}`;
    ctx.fillText(text, x + (align === 'left' ? 4 : -4), AXIS_Y + 20);
  };
  limit(coverage.startMs, `Data starts ${formatUtcDate(coverage.startMs)}`, 'left');
  limit(coverage.endMs, `Data ends ${formatUtcDate(coverage.endMs)}`, 'right');
}

export function drawTimelineMarker(
  ctx: CanvasRenderingContext2D,
  tMs: number,
  range: TimelineRange,
  width: number,
): void {
  if (tMs < range.startMs || tMs > range.startMs + range.spanMs) return;
  const x = timeToX(tMs, range, width);
  ctx.fillStyle = theme.text;
  ctx.fillRect(x - 1, SUN_Y - 6, 2, EARTH_Y + LANE_H - SUN_Y + 12);
  ctx.beginPath();
  ctx.arc(x, SUN_Y - 6, 5, 0, Math.PI * 2);
  ctx.fill();
}
