import {
  comfortableDockSize, dockArea, fitMobilePanel, fitWorkspace, movePanel, readWorkspace, WORKSPACE_DOCKS,
  type Dock, type PanelId, type ReadingId,
} from '../app/workspace';
import { onLanguageChange, t } from '../app/i18n';
import type { mountWorkbenchDialogs } from './workbenchDialogs';

const STORAGE_KEY = 'lunar-compass.workspace';
const DOCK_NAMES: Record<Dock, string> = { left: 'Left', right: 'Right', bottom: 'Below' };
const PANEL_NAMES: Record<PanelId, string> = {
  sites: 'Landing sites', time: 'Time settings', view: 'Sky view', readings: 'Sky readings',
  mission: 'Mission comparison', data: 'About the data',
};

function savedWorkspace(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function trackPointer(
  element: HTMLElement,
  start: PointerEvent,
  move: (event: PointerEvent) => void,
  finish: (event?: PointerEvent) => void,
): () => void {
  const { pointerId } = start;
  function end(event?: PointerEvent): void {
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', onUp);
    element.removeEventListener('pointercancel', onCancel);
    element.removeEventListener('lostpointercapture', onCancel);
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    finish(event);
  }
  const onMove = (event: PointerEvent) => { if (event.pointerId === pointerId) move(event); };
  const onUp = (event: PointerEvent) => { if (event.pointerId === pointerId) end(event); };
  const onCancel = (event: PointerEvent) => { if (event.pointerId === pointerId) end(); };
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onCancel);
  element.addEventListener('lostpointercapture', onCancel);
  element.setPointerCapture(pointerId);
  return () => end();
}

function containsPoint(element: HTMLElement, x: number, y: number): boolean {
  const bounds = element.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0 && x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom;
}

/** Copy the visible controls without sharing IDs, form groups or interaction with the live panel. */
function clonePanel(panel: HTMLElement, copyCanvas = false): HTMLElement {
  const copy = panel.cloneNode(true) as HTMLElement;
  const fields = [...panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')];
  for (const node of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
    node.removeAttribute('id');
    node.removeAttribute('name');
    for (const attribute of [...node.attributes]) {
      if (attribute.name.startsWith('data-')) node.removeAttribute(attribute.name);
    }
  }
  copy.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((field, index) => {
    const source = fields[index];
    field.value = source.value;
    if (field instanceof HTMLInputElement && source instanceof HTMLInputElement) field.checked = source.checked;
  });
  if (copyCanvas) {
    const originals = [...panel.querySelectorAll('canvas')];
    copy.querySelectorAll('canvas').forEach((canvas, index) => {
      const original = originals[index];
      if (original.width && original.height) canvas.getContext('2d')?.drawImage(original, 0, 0);
    });
  }
  return copy;
}

function fitWidth(dock: HTMLElement): number {
  const probe = document.createElement('div');
  probe.className = 'dock-fit-probe';
  probe.inert = true;
  for (const panel of dock.children) {
    if (panel instanceof HTMLElement && !panel.hidden) probe.append(clonePanel(panel));
  }
  dock.parentElement!.append(probe);
  let width = 0;
  for (const element of probe.querySelectorAll<HTMLElement>('.panel-header, .field, .control-row, .readings, .globe-wrap')) {
    const body = element.closest('.panel-body');
    const padding = body ? getComputedStyle(body) : null;
    const inset = padding ? parseFloat(padding.paddingLeft) + parseFloat(padding.paddingRight) : 0;
    width = Math.max(width, element.getBoundingClientRect().width + inset);
  }
  probe.remove();
  return width + dock.parentElement!.clientWidth - dock.clientWidth;
}

function fitHeight(dock: HTMLElement): number {
  const top = dock.getBoundingClientRect().top;
  let height = 0;
  for (const panel of dock.children) {
    if (panel instanceof HTMLElement && !panel.hidden) {
      height = Math.max(height, panel.getBoundingClientRect().bottom - top + dock.scrollTop);
    }
  }
  return height + dock.parentElement!.clientHeight - dock.clientHeight;
}

/** Place existing panels in the workspace. Their controls and event handlers travel with them. */
export function mountWorkspace(app: HTMLElement, onChange: () => void, dialogs: ReturnType<typeof mountWorkbenchDialogs>) {
  let preferences = readWorkspace(savedWorkspace());
  const storage = app.querySelector<HTMLElement>('#workspace-storage')!;
  const countdowns = app.querySelector<HTMLElement>('#countdowns')!;
  const countdownToggle = app.querySelector<HTMLInputElement>('#show-countdowns')!;
  const emptyReadings = app.querySelector<HTMLElement>('#empty-readings')!;
  const readingOptions = app.querySelector<HTMLDetailsElement>('.reading-options')!;
  const readingInputs = [...app.querySelectorAll<HTMLInputElement>('[data-reading-option]')];
  const readingRows = [...app.querySelectorAll<HTMLElement>('[data-reading-row]')];
  const toggles = [...app.querySelectorAll<HTMLButtonElement>('[data-panel-toggle]')];
  const openers = new Map<PanelId, HTMLButtonElement>();
  const workspace = app.querySelector<HTMLElement>('.workspace')!;
  const mobileViewport = matchMedia('(max-width: 640px), (max-width: 1024px) and (pointer: coarse)');
  const landscapeViewport = matchMedia('(max-height: 550px) and (min-width: 560px) and (orientation: landscape)');
  let mobile = mobileViewport.matches;
  let beside = mobile && landscapeViewport.matches;
  let mobileSize = 0;
  const timeControls = app.querySelector<HTMLElement>('#time-controls')!;
  const timeline = timeControls.querySelector<HTMLCanvasElement>('#timeline')!;
  const timelineGrip = timeControls.querySelector<HTMLElement>('#timeline-resize')!;
  const toolbar = timeControls.querySelector<HTMLElement>('.time-toolbar')!;
  const footer = app.querySelector<HTMLElement>('.status-bar')!;
  const tool = (selector: string) => Object.fromEntries(WORKSPACE_DOCKS.map((dock) => [
    dock, workspace.querySelector<HTMLElement>(selector.replace('%s', dock))!,
  ])) as Record<Dock, HTMLElement>;
  const slots = tool('[data-dock-slot="%s"]');
  const grips = tool('[data-dock-resize="%s"]');
  const zones = tool('[data-drop-dock="%s"]');
  const docks = {
    left: app.querySelector<HTMLElement>('#workspace-left')!,
    right: app.querySelector<HTMLElement>('#workspace-right')!,
    bottom: app.querySelector<HTMLElement>('#workspace-bottom')!,
  };
  let fitted = fitWorkspace(0, 0, preferences.dockSizes, { left: false, right: false, bottom: false });
  let cancelGesture: (() => void) | undefined;

  const panels = [...storage.querySelectorAll<HTMLElement>('[data-panel]')].map((panel) => {
    const id = panel.dataset.panel as PanelId;
    const header = panel.querySelector<HTMLElement>('.panel-header')!;
    const heading = header.querySelector('h2')!;
    const position = document.createElement('select');
    position.className = 'panel-position';
    for (const dock of WORKSPACE_DOCKS) position.add(new Option(t(DOCK_NAMES[dock]), dock));
    position.addEventListener('change', () => {
      movePanel(preferences, id, position.value as Dock);
      update();
      revealPanel(id);
      position.focus({ preventScroll: true });
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'panel-close close-icon';
    const translate = () => {
      const name = t(PANEL_NAMES[id]);
      heading.title = name;
      position.setAttribute('aria-label', t('Position of {name}', { name }));
      close.setAttribute('aria-label', t('Close {name}', { name }));
      for (const option of position.options) option.text = t(DOCK_NAMES[option.value as Dock]);
    };
    translate();
    onLanguageChange(translate);
    close.addEventListener('click', () => closePanel(id));
    header.append(position, close);
    header.addEventListener('pointerdown', (event) => dragPanel(event, id, panel, header));
    return { id, panel, position };
  });
  const panelsById = new Map(panels.map((entry) => [entry.id, entry.panel]));

  function activeDock(id: PanelId): Dock | null {
    if (mobile) return !dialogs.open && preferences.mobilePanel === id ? 'bottom' : null;
    return preferences.panels[id].open ? preferences.panels[id].dock : null;
  }

  function visibleDocks(excluded?: HTMLElement): Record<Dock, boolean> {
    const hasContent = (dock: Dock) => [...docks[dock].children].some((child) => child !== excluded && !(child as HTMLElement).hidden);
    return {
      left: hasContent('left'),
      right: hasContent('right'),
      bottom: hasContent('bottom') || (mobile && dialogs.open),
    };
  }

  function layout(): void {
    const visible = visibleDocks();
    fitted = fitWorkspace(workspace.clientWidth, workspace.clientHeight, preferences.dockSizes, visible);
    workspace.classList.toggle('is-compact', !mobile && fitted.compact);
    const preferred = preferences.mobilePanelFraction ?? (dialogs.open && !beside ? 0.6 : null);
    mobileSize = mobile && visible.bottom ? fitMobilePanel(mobileExtent(), preferred, beside) : 0;
    workspace.style.setProperty('--mobile-panel-size', `${mobileSize}px`);
    workspace.toggleAttribute('data-left-open', visible.left);
    workspace.toggleAttribute('data-right-open', visible.right);
    workspace.toggleAttribute('data-bottom-open', visible.bottom);
    for (const dock of WORKSPACE_DOCKS) {
      slots[dock].hidden = !visible[dock];
      workspace.style.setProperty(`--${dock}-size`, `${fitted[dock]}px`);
      const horizontal = isHorizontalGrip(dock);
      const size = mobile ? mobileSize : fitted[resizeKey(dock)];
      const available = horizontal ? workspace.clientHeight : workspace.clientWidth;
      grips[dock].setAttribute('aria-orientation', horizontal ? 'horizontal' : 'vertical');
      grips[dock].setAttribute('aria-valuemin', String(mobile ? fitMobilePanel(available, 0, beside) : 0));
      grips[dock].setAttribute('aria-valuemax', String(mobile ? fitMobilePanel(available, 1, beside) : available));
      grips[dock].setAttribute('aria-valuenow', String(size));
      grips[dock].setAttribute('aria-valuetext', t('{size} pixels', { size }));
    }
    workspace.style.setProperty('--stacked-size', `${fitted.stacked}px`);
  }

  function resizeKey(dock: Dock): Dock | 'stacked' {
    return fitted.compact && dock !== 'bottom' ? 'stacked' : dock;
  }

  const mobileExtent = () => beside ? workspace.clientWidth : workspace.clientHeight;
  const isHorizontalGrip = (dock: Dock) => mobile ? !beside : fitted.compact || dock === 'bottom';

  function resizeDock(dock: Dock, size: number): void {
    if (mobile) {
      const extent = Math.max(1, mobileExtent());
      preferences.mobilePanelFraction = fitMobilePanel(extent, size / extent, beside) / extent;
    } else {
      preferences.dockSizes[resizeKey(dock)] = Math.max(1, Math.round(size));
    }
    layout();
  }

  function saveResize(horizontal: boolean): void {
    const axis = horizontal ? ['stacked', 'bottom'] as const : ['left', 'right'] as const;
    for (const key of axis) {
      if (!mobile && fitted[key] > 0) preferences.dockSizes[key] = fitted[key];
    }
    save();
  }

  function revealPanel(id: PanelId): void {
    const panel = panelsById.get(id)!;
    const location = activeDock(id);
    if (!location) return;
    const dock = docks[location];
    const pane = dock.getBoundingClientRect();
    const header = panel.firstElementChild!.getBoundingClientRect();
    if (header.top < pane.top || header.bottom > pane.bottom) dock.scrollTop += header.top - pane.top;
  }

  function timelineLimits(): { min: number; max: number } {
    const viewport = app.clientHeight;
    const surroundingHeight = timeControls.offsetHeight - timeline.offsetHeight + footer.offsetHeight;
    const skyRoom = mobile
      ? Math.min(beside ? 185 : 285, Math.round(viewport * (beside ? 0.4 : 0.48)))
      : Math.min(180, Math.round(viewport * 0.42));
    const contentSpace = viewport - surroundingHeight;
    const minimumChart = mobile ? Math.min(64, contentSpace - (beside ? 110 : 218)) : 0;
    const max = Math.max(1, minimumChart, Math.min(Math.round(viewport * 0.46), contentSpace - skyRoom));
    return { min: Math.min(66, max), max };
  }

  function layoutTimeline(): void {
    const { min, max } = timelineLimits();
    timeline.style.maxHeight = `${max}px`;
    if (preferences.timelineHeight === null) timeline.style.removeProperty('height');
    else timeline.style.height = `${Math.max(min, Math.min(max, preferences.timelineHeight))}px`;
    const size = timeline.offsetHeight;
    timelineGrip.setAttribute('aria-valuemin', String(min));
    timelineGrip.setAttribute('aria-valuemax', String(max));
    timelineGrip.setAttribute('aria-valuenow', String(size));
    timelineGrip.setAttribute('aria-valuetext', t('{size} pixels', { size }));
  }

  function render(): void {
    app.toggleAttribute('data-mobile-workspace', mobile);
    app.toggleAttribute('data-mobile-beside', beside);
    dialogs.dock(mobile ? slots.bottom : undefined);
    docks.bottom.hidden = mobile && dialogs.open;
    for (const { id, panel, position } of panels) {
      const dock = activeDock(id);
      const parent = dock ? docks[dock] : storage;
      if (panel.parentElement !== parent) {
        parent.append(panel);
        if (mobile && dock) parent.scrollTop = 0;
      }
      position.value = preferences.panels[id].dock;
      position.hidden = mobile;
    }
    for (const dock of WORKSPACE_DOCKS) {
      const container = docks[dock];
      let next = container.querySelector(':scope > [data-panel]');
      for (const id of preferences.order) {
        if (activeDock(id) !== dock) continue;
        const panel = panelsById.get(id)!;
        if (panel === next) next = next.nextElementSibling;
        else container.insertBefore(panel, next);
      }
    }
    for (const toggle of toggles) {
      const id = toggle.dataset.panelToggle as PanelId;
      toggle.setAttribute('aria-expanded', String(activeDock(id) !== null));
    }
    for (const input of readingInputs) input.checked = !preferences.hiddenReadings.includes(input.value as ReadingId);
    for (const row of readingRows) row.hidden = preferences.hiddenReadings.includes(row.dataset.readingRow as ReadingId);
    emptyReadings.hidden = readingRows.some((row) => !row.hidden);
    if (!activeDock('readings')) readingOptions.open = false;
    countdownToggle.checked = preferences.countdowns;
    countdowns.hidden = !preferences.countdowns;
    layoutTimeline();
    layout();
  }

  function save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Storage can be blocked. Panel controls still work for the current visit.
    }
  }

  function update(): void {
    render();
    save();
    onChange();
  }

  function dragPanel(event: PointerEvent, id: PanelId, panel: HTMLElement, header: HTMLElement): void {
    if (mobile || event.button !== 0 || !event.isPrimary || (event.target as HTMLElement).closest('select, button')) return;
    event.preventDefault();
    cancelGesture?.();
    const startX = event.clientX;
    const startY = event.clientY;
    const scroller = docks[preferences.panels[id].dock];
    const bounds = panel.getBoundingClientRect();
    const dockBounds = scroller.getBoundingClientRect();
    const visibleTop = Math.max(bounds.top, dockBounds.top);
    const size = {
      width: bounds.width,
      height: Math.max(1, Math.min(bounds.bottom, dockBounds.top + scroller.clientHeight) - visibleTop),
    };
    const grabX = startX - bounds.left;
    const grabY = startY - visibleTop;
    let preview: HTMLElement | undefined;
    let shadow: HTMLElement | undefined;
    let dock: Dock | undefined;
    let before: PanelId | undefined;

    function shadowBounds(destination: Dock) {
      if (!slots[destination].hidden) {
        const frame = workspace.getBoundingClientRect();
        const area = slots[destination].getBoundingClientRect();
        return { left: area.left - frame.left, top: area.top - frame.top, width: area.width, height: area.height };
      }
      const frame = { width: workspace.clientWidth, height: workspace.clientHeight };
      const visible = { ...visibleDocks(panel), [destination]: true };
      const projected = fitWorkspace(frame.width, frame.height, preferences.dockSizes, visible);
      return dockArea(destination, frame, projected, visible);
    }

    function target(pointer: PointerEvent): void {
      const { clientX: x, clientY: y } = pointer;
      dock = WORKSPACE_DOCKS.find((key) => containsPoint(zones[key], x, y))
        ?? WORKSPACE_DOCKS.find((key) => containsPoint(slots[key], x, y));
      before = undefined;
      if (dock) {
        const siblings = [...docks[dock].querySelectorAll<HTMLElement>(':scope > [data-panel]')]
          .filter((node) => node !== panel);
        const over = siblings.findIndex((node) => containsPoint(node, x, y));
        if (over !== -1) {
          const bounds = siblings[over].getBoundingClientRect();
          const leading = dock === 'bottom' ? x < bounds.left + bounds.width / 2 : y < bounds.top + bounds.height / 2;
          before = siblings[over + Number(!leading)]?.dataset.panel as PanelId | undefined;
        }
      }
      for (const key of WORKSPACE_DOCKS) zones[key].toggleAttribute('data-active', key === dock);
      for (const entry of panels) entry.panel.classList.toggle('is-drop-before', entry.id === before);
      if (shadow) {
        shadow.hidden = !dock;
        if (dock) {
          const position = shadowBounds(dock);
          shadow.style.width = `${position.width}px`;
          shadow.style.height = `${position.height}px`;
          shadow.style.transform = `translate(${position.left}px, ${position.top}px)`;
        }
      }
    }

    cancelGesture = trackPointer(header, event, (pointer) => {
      if (!preview) {
        if (Math.hypot(pointer.clientX - startX, pointer.clientY - startY) < 6) return;
        preview = document.createElement('div');
        preview.className = 'panel-drag-preview';
        preview.inert = true;
        preview.setAttribute('aria-hidden', 'true');
        preview.append(clonePanel(panel, true));
        shadow = document.createElement('div');
        shadow.className = 'dock-shadow';
        shadow.setAttribute('aria-hidden', 'true');
        preview.style.width = `${size.width}px`;
        preview.style.height = `${size.height}px`;
        app.append(preview);
        workspace.append(shadow);
        preview.scrollTop = visibleTop - bounds.top;
        workspace.classList.add('is-dragging');
        panel.classList.add('is-drag-source');
      }
      preview.style.transform = `translate(${pointer.clientX - grabX}px, ${pointer.clientY - grabY}px)`;
      target(pointer);
    }, (pointer) => {
      if (pointer && preview) target(pointer);
      preview?.remove();
      shadow?.remove();
      workspace.classList.remove('is-dragging');
      panel.classList.remove('is-drag-source');
      for (const key of WORKSPACE_DOCKS) zones[key].removeAttribute('data-active');
      for (const entry of panels) entry.panel.classList.remove('is-drop-before');
      cancelGesture = undefined;
      if (pointer && preview && dock) {
        movePanel(preferences, id, dock, before);
        update();
        revealPanel(id);
      }
    });
  }

  function setTimelineHeight(height: number | null): void {
    const { min, max } = timelineLimits();
    preferences.timelineHeight = height === null ? null : Math.max(min, Math.min(max, Math.round(height)));
    layoutTimeline();
  }

  const translateTimelineGrip = () => {
    timelineGrip.title = t('Drag to resize. Double-click or press Enter to restore the default height.');
    layoutTimeline();
  };
  translateTimelineGrip();
  onLanguageChange(translateTimelineGrip);
  const restoreTimelineHeight = () => { setTimelineHeight(null); save(); };
  timelineGrip.addEventListener('dblclick', restoreTimelineHeight);
  timelineGrip.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    cancelGesture?.();
    timelineGrip.focus({ preventScroll: true });
    const height = timeline.offsetHeight;
    const saved = preferences.timelineHeight;
    timelineGrip.classList.add('is-resizing');
    cancelGesture = trackPointer(timelineGrip, event, (pointer) => {
      const delta = pointer.clientY - event.clientY;
      if (delta || preferences.timelineHeight !== saved) setTimelineHeight(height + delta);
    }, (pointer) => {
      timelineGrip.classList.remove('is-resizing');
      cancelGesture = undefined;
      if (pointer) save();
      else {
        preferences.timelineHeight = saved;
        layoutTimeline();
      }
    });
  });
  timelineGrip.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      restoreTimelineHeight();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.shiftKey ? 32 : 12;
      setTimelineHeight(timeline.offsetHeight + (event.key === 'ArrowDown' ? step : -step));
      save();
    }
  });
  const timelineResize = new ResizeObserver(layoutTimeline);
  for (const element of [app, toolbar, timeline, footer]) timelineResize.observe(element);

  for (const dock of WORKSPACE_DOCKS) {
    const grip = grips[dock];
    const translate = () => { grip.title = t('Drag to resize. Double-click or press Enter to fit the contents.'); };
    translate();
    onLanguageChange(translate);
    function autoFit(): void {
      if (mobile) {
        preferences.mobilePanelFraction = null;
        layout();
        save();
        return;
      }
      const key = resizeKey(dock);
      const horizontal = key === 'bottom' || key === 'stacked';
      const measured = key === 'stacked'
        ? Math.max(fitHeight(docks.left), fitHeight(docks.right))
        : horizontal ? fitHeight(docks[dock]) : fitWidth(docks[dock]);
      preferences.dockSizes[key] = comfortableDockSize(key, measured);
      layout();
      saveResize(horizontal);
    }
    grip.addEventListener('dblclick', autoFit);
    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      cancelGesture?.();
      grip.focus({ preventScroll: true });
      const key = resizeKey(dock);
      const saved = preferences.dockSizes[key];
      const savedMobile = preferences.mobilePanelFraction;
      const size = mobile ? mobileSize : fitted[key];
      const horizontal = isHorizontalGrip(dock);
      const start = horizontal ? event.clientY : event.clientX;
      const direction = !horizontal && dock === 'left' ? 1 : -1;
      let resized = false;
      grip.classList.add('is-resizing');
      cancelGesture = trackPointer(grip, event, (pointer) => {
        const value = horizontal ? pointer.clientY : pointer.clientX;
        if (value === start && !resized) return;
        resized = true;
        resizeDock(dock, size + (value - start) * direction);
      }, (pointer) => {
        grip.classList.remove('is-resizing');
        cancelGesture = undefined;
        if (pointer && resized) saveResize(horizontal);
        else if (resized) {
          if (mobile) preferences.mobilePanelFraction = savedMobile;
          else preferences.dockSizes[key] = saved;
          layout();
        }
      });
    });
    grip.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        autoFit();
        return;
      }
      const key = resizeKey(dock);
      const horizontal = isHorizontalGrip(dock);
      const increasing = horizontal ? 'ArrowUp' : dock === 'left' ? 'ArrowRight' : 'ArrowLeft';
      const decreasing = horizontal ? 'ArrowDown' : dock === 'left' ? 'ArrowLeft' : 'ArrowRight';
      if (event.key !== increasing && event.key !== decreasing) return;
      event.preventDefault();
      const step = event.shiftKey ? 32 : 12;
      resizeDock(dock, (mobile ? mobileSize : fitted[key]) + (event.key === increasing ? step : -step));
      saveResize(horizontal);
    });
  }

  function closePanel(id: PanelId): void {
    if (!activeDock(id)) return;
    const panel = panelsById.get(id)!;
    const restoreFocus = panel.contains(document.activeElement);
    if (mobile) preferences.mobilePanel = null;
    else preferences.panels[id].open = false;
    update();
    if (restoreFocus) {
      const opener = openers.get(id) ?? toggles.find((button) => button.dataset.panelToggle === id);
      opener?.focus({ preventScroll: true });
    }
  }

  function reset(): void {
    cancelGesture?.();
    preferences = readWorkspace(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Apply the defaults for this visit even if storage is blocked.
    }
    render();
    onChange();
  }

  app.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    cancelGesture?.();
    if (readingOptions.open && readingOptions.contains(document.activeElement)) {
      readingOptions.open = false;
      readingOptions.querySelector<HTMLElement>('summary')!.focus({ preventScroll: true });
    }
  });
  app.addEventListener('pointerdown', (event) => {
    if (readingOptions.open && !readingOptions.contains(event.target as Node)) readingOptions.open = false;
  });

  for (const toggle of toggles) {
    const id = toggle.dataset.panelToggle as PanelId;
    toggle.addEventListener('click', () => {
      openers.set(id, toggle);
      const open = activeDock(id) === null;
      if (mobile) {
        preferences.mobilePanel = open ? id : null;
        if (dialogs.open) dialogs.close(false);
      } else {
        preferences.panels[id].open = open;
      }
      update();
      if (open) revealPanel(id);
    });
  }
  for (const input of readingInputs) {
    input.addEventListener('change', () => {
      preferences.hiddenReadings = readingInputs.filter((field) => !field.checked).map((field) => field.value as ReadingId);
      update();
    });
  }
  countdownToggle.addEventListener('change', () => {
    preferences.countdowns = countdownToggle.checked;
    update();
  });
  window.addEventListener('storage', (event) => {
    if ((event.key !== STORAGE_KEY && event.key !== null) || event.storageArea !== window.localStorage) return;
    cancelGesture?.();
    preferences = readWorkspace(savedWorkspace());
    render();
    onChange();
  });
  function adaptWorkspace(): void {
    cancelGesture?.();
    mobile = mobileViewport.matches;
    beside = mobile && landscapeViewport.matches;
    render();
    onChange();
  }
  mobileViewport.addEventListener('change', adaptWorkspace);
  landscapeViewport.addEventListener('change', adaptWorkspace);
  render();
  new ResizeObserver(layout).observe(workspace);

  return {
    isOpen: (id: PanelId) => activeDock(id) !== null,
    refreshDialogs(): void {
      render();
      onChange();
    },
    reset,
    get skyFovDeg() { return preferences.skyFovDeg; },
    setSkyFov(next: number): boolean {
      if (next === preferences.skyFovDeg) return false;
      preferences.skyFovDeg = next;
      save();
      onChange();
      return true;
    },
  };
}
