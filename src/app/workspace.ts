import { readSkyFov } from './projection';

const PANEL_DOCKS = {
  sites: 'left',
  readings: 'right',
  view: 'right',
  time: 'bottom',
  mission: 'bottom',
  data: 'bottom',
} as const;

export type PanelId = keyof typeof PANEL_DOCKS;
export const WORKSPACE_DOCKS = ['left', 'right', 'bottom'] as const;
const READINGS = ['elevation', 'direction', 'terrain', 'disc', 'clearance', 'diameter'] as const;
const PANEL_IDS = Object.keys(PANEL_DOCKS) as PanelId[];
export type Dock = (typeof WORKSPACE_DOCKS)[number];
export type ReadingId = (typeof READINGS)[number];
export type DockSizes = Record<Dock | 'stacked', number>;
type DockVisibility = Record<Dock, boolean>;

const DEFAULT_SIZES: DockSizes = { left: 270, right: 270, bottom: 205, stacked: 158 };

export interface WorkspacePreferences {
  panels: Record<PanelId, { open: boolean; dock: Dock }>;
  hiddenReadings: ReadingId[];
  countdowns: boolean;
  dockSizes: DockSizes;
  order: PanelId[];
  skyFovDeg: number;
  timelineHeight: number | null;
  mobilePanel: PanelId | null;
  mobilePanelFraction: number | null;
}

export function readWorkspace(raw: string | null): WorkspacePreferences {
  let saved: Partial<WorkspacePreferences> | null = null;
  try {
    if (raw !== null) saved = JSON.parse(raw);
  } catch {
    // Preferences from an older or invalid session should not prevent opening the app.
  }
  const hiddenReadings = saved?.hiddenReadings;
  const order = Array.isArray(saved?.order) ? saved.order.filter((id) => PANEL_IDS.includes(id)) : [];
  const dockSizes = { ...DEFAULT_SIZES };
  const timelineHeight = saved?.timelineHeight;
  const mobileFraction = saved?.mobilePanelFraction;
  for (const key of Object.keys(dockSizes) as (keyof DockSizes)[]) {
    const size = saved?.dockSizes?.[key];
    if (typeof size === 'number' && Number.isFinite(size) && size >= 1) dockSizes[key] = size;
  }
  return {
    panels: Object.fromEntries(
      PANEL_IDS.map((id) => {
        const panel = saved?.panels?.[id];
        const dock = panel?.dock;
        return [id, {
          open: panel?.open === true,
          dock: dock && WORKSPACE_DOCKS.includes(dock) ? dock : PANEL_DOCKS[id],
        }];
      }),
    ) as WorkspacePreferences['panels'],
    hiddenReadings: Array.isArray(hiddenReadings) ? READINGS.filter((id) => hiddenReadings.includes(id)) : [],
    countdowns: saved?.countdowns !== false,
    dockSizes,
    order: [...new Set([...order, ...PANEL_IDS])],
    skyFovDeg: readSkyFov(saved?.skyFovDeg),
    timelineHeight: typeof timelineHeight === 'number' && Number.isFinite(timelineHeight) && timelineHeight >= 1
      ? Math.round(timelineHeight) : null,
    mobilePanel: saved?.mobilePanel && PANEL_IDS.includes(saved.mobilePanel) ? saved.mobilePanel : null,
    mobilePanelFraction: typeof mobileFraction === 'number' && mobileFraction > 0 && mobileFraction < 1 ? mobileFraction : null,
  };
}

/** Allocate one pane without squeezing the sky or changing desktop dock sizes. */
export function fitMobilePanel(available: number, fraction: number | null, beside: boolean): number {
  const min = beside ? 0.32 : 0.36;
  const max = beside ? 0.55 : 0.62;
  const preferred = fraction ?? (beside ? 0.45 : 0.54);
  return Math.round(available * Math.max(min, Math.min(max, preferred)));
}

export function movePanel(workspace: WorkspacePreferences, id: PanelId, dock: Dock, before?: PanelId): void {
  if (before === id) return;
  const order = workspace.order.filter((panel) => panel !== id);
  const index = before && workspace.panels[before].dock === dock ? order.indexOf(before) : -1;
  order.splice(index < 0 ? order.length : index, 0, id);
  workspace.panels[id].dock = dock;
  workspace.order = order;
}

export function comfortableDockSize(dock: keyof DockSizes, contentSize: number): number {
  return Math.max(DEFAULT_SIZES[dock], Math.ceil(contentSize));
}

interface Size {
  width: number;
  height: number;
}

/** Match the grid area a dock will occupy when it opens. */
export function dockArea(dock: Dock, frame: Size, fitted: ReturnType<typeof fitWorkspace>, visible: DockVisibility) {
  const lowerEdge = frame.height - fitted.bottom;
  if (dock === 'bottom') return { left: 0, top: lowerEdge, width: frame.width, height: fitted.bottom };

  const width = fitted.compact ? frame.width / (visible.left && visible.right ? 2 : 1) : fitted[dock];
  return {
    left: dock === 'left' ? 0 : frame.width - width,
    top: fitted.compact ? lowerEdge - fitted.stacked : 0,
    width,
    height: fitted.compact ? fitted.stacked : lowerEdge,
  };
}

function fitPair(first: number, second: number, capacity: number, minimum: number): [number, number] {
  const count = Number(first > 0) + Number(second > 0);
  if (!count) return [0, 0];
  const floor = Math.min(minimum, Math.floor(capacity / count));
  const firstExtra = first ? Math.max(0, first - floor) : 0;
  const secondExtra = second ? Math.max(0, second - floor) : 0;
  const extras = firstExtra + secondExtra;
  const ratio = extras ? Math.min(1, (capacity - floor * count) / extras) : 1;
  return [
    first ? floor + Math.floor(firstExtra * ratio) : 0,
    second ? floor + Math.floor(secondExtra * ratio) : 0,
  ];
}

/** Fit the requested dock sizes into the current viewport while reserving room for the sky. */
export function fitWorkspace(width: number, height: number, sizes: DockSizes, visible: DockVisibility) {
  const compact = width < 720;
  const short = compact && height < 330;
  const skyWidth = Math.min(400, Math.round(width * 0.35));
  const skyHeight = Math.min(240, Math.round(height * (short ? 0.55 : 0.45)));
  const [left, right] = fitPair(
    !compact && visible.left ? sizes.left : 0,
    !compact && visible.right ? sizes.right : 0,
    Math.max(0, width - skyWidth),
    180,
  );
  const [stacked, bottom] = fitPair(
    compact && (visible.left || visible.right) ? sizes.stacked : 0,
    visible.bottom ? sizes.bottom : 0,
    Math.max(0, height - skyHeight),
    short ? 48 : 84,
  );
  return { compact, left, right, bottom, stacked };
}
