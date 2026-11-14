// Timeline: one lane per body (and per scenario when comparing), plus a draggable marker.
import type { TimeWindow } from '../engine/index';
import { formatUtcDate } from '../app/format';
import { theme } from './theme';

const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const GUTTER = 62;
const PAD_RIGHT = 14;
const FIRST_LANE_Y = 10;
/** Lanes get slimmer when there are four of them (comparison), to keep the dock short. */
const laneStep = (lanes: number) => (lanes > 2 ? 15 : 20);
const laneHeight = (lanes: number) => (lanes > 2 ? 11 : 14);

export interface TimelineRange {
  startMs: number;
  spanMs: number;
}

export interface TimelineLane {
  label: string;
  color: string;
  labelColor: string;
  windows: TimeWindow[];
  /** Added to the lane's own times before drawing (a delayed scenario is shifted back onto the shared axis). */
  shiftMs: number;
}

/** CSS height the canvas needs for a given number of lanes. */
export function timelineHeight(lanes: number): number {
  return FIRST_LANE_Y + lanes * laneStep(lanes) + 36;
}

const axisY = (lanes: number) => FIRST_LANE_Y + lanes * laneStep(lanes) + 2;

export function timeToX(tMs: number, range: TimelineRange, width: number): number {
  return GUTTER + ((tMs - range.startMs) / range.spanMs) * (width - GUTTER - PAD_RIGHT);
}

export function xToTime(x: number, range: TimelineRange, width: number): number {
  return range.startMs + ((x - GUTTER) / (width - GUTTER - PAD_RIGHT)) * range.spanMs;
}

/** Everything except the marker. Redrawn only when the lanes, the range or the size change. */
export function drawTimelineBase(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lanes: TimelineLane[],
  range: TimelineRange,
  coverage: { startMs: number; endMs: number },
): void {
  ctx.clearRect(0, 0, width, height);
  const rangeEnd = range.startMs + range.spanMs;
  const x0 = timeToX(Math.max(range.startMs, coverage.startMs), range, width);
  const x1 = timeToX(Math.min(rangeEnd, coverage.endMs), range, width);

  lanes.forEach((lane, i) => {
    const y = FIRST_LANE_Y + i * laneStep(lanes.length);
    const LANE_H = laneHeight(lanes.length);
    ctx.font = `500 12px ${theme.font}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = lane.labelColor;
    ctx.fillText(lane.label, 2, y + LANE_H / 2);
    ctx.fillStyle = 'rgba(233, 237, 245, 0.07)';
    ctx.fillRect(x0, y, x1 - x0, LANE_H);
    ctx.fillStyle = lane.color;
    for (const w of lane.windows) {
      const start = w.startMs + lane.shiftMs;
      const end = w.endMs + lane.shiftMs;
      if (end <= range.startMs) continue;
      if (start >= rangeEnd) break;
      const a = Math.max(timeToX(Math.max(start, range.startMs), range, width), x0);
      const b = Math.min(timeToX(Math.min(end, rangeEnd), range, width), x1);
      if (b > a) ctx.fillRect(a, y, Math.max(1, b - a), LANE_H);
    }
  });

  // Date ticks (UTC days).
  const axis = axisY(lanes.length);
  const days = range.spanMs / DAY;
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
      ctx.fillRect(x - 0.5, axis - 4, 1, labelled ? 6 : 3);
    }
    if (labelled && x - lastLabelX > 46 && x < width - 60) {
      ctx.fillStyle = theme.muted;
      ctx.textAlign = 'center';
      ctx.fillText(days > 120 ? `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}` : `${dayOfMonth} ${MONTHS[d.getUTCMonth()]}`, x, axis + 5);
      lastLabelX = x;
    }
  }

  // Where the data starts and ends, when either limit is on screen.
  const limit = (tMs: number, text: string, align: CanvasTextAlign) => {
    if (tMs < range.startMs || tMs > rangeEnd) return;
    const x = timeToX(tMs, range, width);
    ctx.fillStyle = 'rgba(233, 237, 245, 0.7)';
    ctx.fillRect(x - 0.5, FIRST_LANE_Y - 4, 1, axis - FIRST_LANE_Y);
    ctx.textAlign = align;
    ctx.fillStyle = theme.text;
    ctx.font = `500 11px ${theme.font}`;
    ctx.fillText(text, x + (align === 'left' ? 4 : -4), axis + 20);
  };
  limit(coverage.startMs, `Data starts ${formatUtcDate(coverage.startMs)}`, 'left');
  limit(coverage.endMs, `Data ends ${formatUtcDate(coverage.endMs)}`, 'right');
}

/** The marker and, when comparing, the mission window that the totals are counted over. */
export function drawTimelineMarker(
  ctx: CanvasRenderingContext2D,
  tMs: number,
  range: TimelineRange,
  width: number,
  lanes: number,
  missionMs = 0,
): void {
  const rangeEnd = range.startMs + range.spanMs;
  if (tMs < range.startMs || tMs > rangeEnd) return;
  const x = timeToX(tMs, range, width);
  const bottom = axisY(lanes) - 2;
  if (missionMs > 0) {
    const xEnd = timeToX(Math.min(tMs + missionMs, rangeEnd), range, width);
    ctx.fillStyle = 'rgba(233, 237, 245, 0.1)';
    ctx.fillRect(x, FIRST_LANE_Y - 4, xEnd - x, bottom - FIRST_LANE_Y + 6);
    ctx.fillStyle = 'rgba(233, 237, 245, 0.55)';
    ctx.fillRect(xEnd - 0.5, FIRST_LANE_Y - 4, 1, bottom - FIRST_LANE_Y + 6);
  }
  ctx.fillStyle = theme.text;
  ctx.fillRect(x - 1, FIRST_LANE_Y - 6, 2, bottom - FIRST_LANE_Y + 10);
  ctx.beginPath();
  ctx.arc(x, FIRST_LANE_Y - 6, 5, 0, Math.PI * 2);
  ctx.fill();
}
