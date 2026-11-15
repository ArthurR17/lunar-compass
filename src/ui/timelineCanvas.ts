// Timeline: one lane per body (and per scenario when comparing), plus a draggable marker.
import type { TimeWindow } from '../engine/index';
import { formatDate, monthLabel } from '../app/format';
import { t } from '../app/i18n';
import { calendarTicks, UTC } from '../app/timeZone';
import { canvasFont, canvasInk, theme } from './theme';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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
function timelineHeight(lanes: number): number {
  return FIRST_LANE_Y + lanes * laneStep(lanes) + 36;
}

const axisY = (lanes: number) => FIRST_LANE_Y + lanes * laneStep(lanes) + 2;
const gutterAt = (width: number) => Math.min(width * 0.4, GUTTER * Math.max(1, theme.fontScale));

function timelineLayout(height: number, lanes: number) {
  const showLimits = height >= (lanes > 2 ? 74 : 62) * Math.max(1, theme.fontScale);
  const scaleY = showLimits ? height / timelineHeight(lanes) : (height - Math.min(18, height * 0.4)) / axisY(lanes);
  return { scaleY, showLimits };
}

export function timeToX(tMs: number, range: TimelineRange, width: number): number {
  const gutter = gutterAt(width);
  return gutter + ((tMs - range.startMs) / range.spanMs) * (width - gutter - PAD_RIGHT);
}

export function xToTime(x: number, range: TimelineRange, width: number): number {
  const gutter = gutterAt(width);
  return range.startMs + ((x - gutter) / (width - gutter - PAD_RIGHT)) * range.spanMs;
}

/** Everything except the marker. Redrawn only when the lanes, the range or the size change. */
export function drawTimelineBase(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lanes: TimelineLane[],
  range: TimelineRange,
  coverage: { startMs: number; endMs: number },
  zone = UTC,
  hourly = range.spanMs <= DAY,
): void {
  ctx.clearRect(0, 0, width, height);
  const { scaleY, showLimits } = timelineLayout(height, lanes.length);
  const labelSize = Math.max(9, 12 * Math.min(1, scaleY));
  const tickSizePx = Math.max(8, 11 * Math.min(1, scaleY));
  const tickFontLimit = Math.max(8, 15 * scaleY);
  const rangeEnd = range.startMs + range.spanMs;
  const x0 = timeToX(Math.max(range.startMs, coverage.startMs), range, width);
  const x1 = timeToX(Math.min(rangeEnd, coverage.endMs), range, width);

  lanes.forEach((lane, i) => {
    const y = (FIRST_LANE_Y + i * laneStep(lanes.length)) * scaleY;
    const lanePixels = laneHeight(lanes.length) * scaleY;
    ctx.font = canvasFont(500, labelSize, laneStep(lanes.length) * scaleY);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = lane.labelColor;
    ctx.fillText(lane.label, 2, y + lanePixels / 2, gutterAt(width) - 5);
    ctx.fillStyle = theme.track;
    ctx.fillRect(x0, y, x1 - x0, lanePixels);
    ctx.fillStyle = lane.color;
    for (const w of lane.windows) {
      const start = w.startMs + lane.shiftMs;
      const end = w.endMs + lane.shiftMs;
      if (end <= range.startMs) continue;
      if (start >= rangeEnd) break;
      const a = Math.max(timeToX(Math.max(start, range.startMs), range, width), x0);
      const b = Math.min(timeToX(Math.min(end, rangeEnd), range, width), x1);
      if (b > a) ctx.fillRect(a, y, Math.max(1, b - a), lanePixels);
    }
  });

  // Align the axis to civil hours or dates in the selected zone.
  const axis = axisY(lanes.length) * scaleY;
  const days = Math.round(range.spanMs / DAY);
  const tickSize = hourly ? HOUR : DAY;
  const majorTick = canvasInk(0.5);
  const minorTick = canvasInk(0.18);
  ctx.font = canvasFont(400, tickSizePx, tickFontLimit);
  ctx.textBaseline = 'top';
  let lastLabelRight = -Infinity;
  for (const { instant, civil: d } of calendarTicks(range.startMs, rangeEnd, tickSize, zone)) {
    const dayOfMonth = d.getUTCDate();
    const hour = d.getUTCHours();
    const x = timeToX(instant, range, width);
    const labelled = hourly ? hour % 3 === 0 : days <= 15 || dayOfMonth === 1 ||
      (days <= 45 && dayOfMonth % 5 === 0) || (days <= 120 && days > 45 && dayOfMonth === 15);
    if (days <= 120 || labelled) {
      ctx.fillStyle = labelled ? majorTick : minorTick;
      ctx.fillRect(x - 0.5, axis - 4 * scaleY, 1, (labelled ? 6 : 3) * scaleY);
    }
    if (labelled) {
      const month = monthLabel(d.getUTCMonth());
      const label = hourly ? `${String(hour).padStart(2, '0')}:00`
        : days > 120 ? `${month} ${String(d.getUTCFullYear()).slice(2)}` : `${dayOfMonth} ${month}`;
      const halfLabel = ctx.measureText(label).width / 2;
      if (x - halfLabel < lastLabelRight + 8 || x + halfLabel > width - 3) continue;
      ctx.fillStyle = theme.muted;
      ctx.textAlign = 'center';
      ctx.fillText(label, x, axis + 5 * scaleY);
      lastLabelRight = x + halfLabel;
    }
  }

  // Where the data starts and ends, when either limit is on screen.
  const startLabel = t('Data starts {date}', { date: formatDate(coverage.startMs, zone) });
  const endLabel = t('Data ends {date}', { date: formatDate(coverage.endMs, zone) });
  ctx.font = canvasFont(500, tickSizePx, tickFontLimit);
  const bothLimitsVisible = coverage.startMs >= range.startMs && coverage.endMs <= rangeEnd;
  const splitLabels = bothLimitsVisible && ctx.measureText(startLabel).width + ctx.measureText(endLabel).width + 16 > x1 - x0;
  const limit = (tMs: number, text: string, align: CanvasTextAlign) => {
    if (tMs < range.startMs || tMs > rangeEnd) return;
    const x = timeToX(tMs, range, width);
    ctx.fillStyle = canvasInk(0.7);
    ctx.fillRect(x - 0.5, (FIRST_LANE_Y - 4) * scaleY, 1, axis - FIRST_LANE_Y * scaleY);
    if (!showLimits) return;
    ctx.textAlign = align;
    ctx.fillStyle = theme.text;
    const maxWidth = splitLabels ? width / 2 - 8 : width - 8;
    const textWidth = Math.min(maxWidth, ctx.measureText(text).width);
    const labelX = align === 'left'
      ? splitLabels ? 4 : Math.min(x + 4, width - 4 - textWidth)
      : splitLabels ? width - 4 : Math.max(x - 4, 4 + textWidth);
    ctx.fillText(text, labelX, axis + 20 * scaleY, maxWidth);
  };
  limit(coverage.startMs, startLabel, 'left');
  limit(coverage.endMs, endLabel, 'right');
}

/** The marker and, when comparing, the mission window that the totals are counted over. */
export function drawTimelineMarker(
  ctx: CanvasRenderingContext2D,
  tMs: number,
  range: TimelineRange,
  width: number,
  height: number,
  lanes: number,
  /** The mission window the comparison is counted over; it starts at the landing, not at the marker. */
  mission?: { startMs: number; spanMs: number },
): void {
  const rangeEnd = range.startMs + range.spanMs;
  const { scaleY } = timelineLayout(height, lanes);
  const top = (FIRST_LANE_Y - 4) * scaleY;
  const bottom = axisY(lanes) * scaleY;
  if (mission && mission.startMs < rangeEnd && mission.startMs + mission.spanMs > range.startMs) {
    const xStart = timeToX(Math.max(mission.startMs, range.startMs), range, width);
    const xEnd = timeToX(Math.min(mission.startMs + mission.spanMs, rangeEnd), range, width);
    ctx.fillStyle = canvasInk(0.1);
    ctx.fillRect(xStart, top, xEnd - xStart, bottom - top);
    ctx.fillStyle = canvasInk(0.55);
    if (mission.startMs >= range.startMs) ctx.fillRect(xStart - 0.5, top, 1, bottom - top);
    if (mission.startMs + mission.spanMs <= rangeEnd) ctx.fillRect(xEnd - 0.5, top, 1, bottom - top);
  }
  if (tMs < range.startMs || tMs > rangeEnd) return;
  const x = timeToX(tMs, range, width);
  ctx.fillStyle = theme.text;
  const pinY = (FIRST_LANE_Y - 6) * scaleY;
  ctx.fillRect(x - 1, pinY, 2, bottom + 2 * scaleY - pinY);
  ctx.beginPath();
  ctx.arc(x, pinY, 5 * Math.min(1, scaleY), 0, Math.PI * 2);
  ctx.fill();
}
