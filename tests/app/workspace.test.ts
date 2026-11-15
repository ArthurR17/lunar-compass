import { describe, expect, it } from 'vitest';
import { comfortableDockSize, dockArea, fitMobilePanel, fitWorkspace, movePanel, readWorkspace } from '../../src/app/workspace';

describe('workspace preferences', () => {
  it('groups the first-visit panels by workflow and puts the measurements first on the right', () => {
    const workspace = readWorkspace(null);
    const inDock = (dock: 'left' | 'right' | 'bottom') =>
      workspace.order.filter((id) => workspace.panels[id].dock === dock);
    expect(inDock('left')).toEqual(['sites']);
    expect(inDock('right')).toEqual(['readings', 'view']);
    expect(inDock('bottom')).toEqual(['time', 'mission', 'data']);
  });

  it('opens with the countdowns, all readings available and the tool panels closed', () => {
    const workspace = readWorkspace(null);
    expect(workspace.countdowns).toBe(true);
    expect(workspace.hiddenReadings).toEqual([]);
    expect(workspace.panels.sites).toEqual({ open: false, dock: 'left' });
    expect(workspace.panels.mission).toEqual({ open: false, dock: 'bottom' });
    expect(Object.values(workspace.panels).some((panel) => panel.open)).toBe(false);
  });

  it('restores a panel location and selected readings without replacing omitted panels', () => {
    const workspace = readWorkspace(JSON.stringify({
      countdowns: false,
      panels: { readings: { open: true, dock: 'bottom' }, view: { open: false, dock: 'left' } },
      hiddenReadings: ['terrain'],
    }));
    expect(workspace.countdowns).toBe(false);
    expect(workspace.panels.readings).toEqual({ open: true, dock: 'bottom' });
    expect(workspace.panels.view).toEqual({ open: false, dock: 'left' });
    expect(workspace.panels.time).toEqual({ open: false, dock: 'bottom' });
    expect(workspace.hiddenReadings).toEqual(['terrain']);
    expect(readWorkspace(JSON.stringify(workspace))).toEqual(workspace);
  });

  it('recovers from malformed or stale preferences without hiding unspecified readings', () => {
    expect(readWorkspace('{')).toEqual(readWorkspace(null));
    const workspace = readWorkspace(JSON.stringify({
      countdowns: 'false',
      panels: { sites: { open: true, dock: 'floating' }, view: null },
      hiddenReadings: ['unknown', 'disc', 'disc', 1],
    }));
    expect(workspace.countdowns).toBe(true);
    expect(workspace.panels.sites).toEqual({ open: true, dock: 'left' });
    expect(workspace.panels.view).toEqual({ open: false, dock: 'right' });
    expect(workspace.hiddenReadings).toEqual(['disc']);
  });

  it('restores dock sizes and panel order while accepting the previous saved format', () => {
    const workspace = readWorkspace(JSON.stringify({
      dockSizes: { left: 330, right: -10, bottom: 215 },
      order: ['readings', 'time', 'readings', 'unknown'],
    }));
    expect(workspace.dockSizes.left).toBe(330);
    expect(workspace.dockSizes.bottom).toBe(215);
    expect(workspace.dockSizes.right).toBe(readWorkspace(null).dockSizes.right);
    expect(workspace.order.slice(0, 3)).toEqual(['readings', 'time', 'sites']);
    expect(workspace.order).toHaveLength(6);
    expect(readWorkspace(JSON.stringify(workspace))).toEqual(workspace);
  });

  it('restores the selected sky angle and uses the panorama for older or invalid layouts', () => {
    const workspace = readWorkspace('{"skyFovDeg":178}');
    expect(readWorkspace(JSON.stringify(workspace)).skyFovDeg).toBe(178);
    for (const skyFovDeg of [undefined, 5, 45.5, 190, '30']) {
      expect(readWorkspace(JSON.stringify({ skyFovDeg })).skyFovDeg).toBe(180);
    }
  });

  it('restores a custom timeline height while keeping the responsive default for older layouts', () => {
    expect(readWorkspace('{"timelineHeight":161}').timelineHeight).toBe(161);
    for (const timelineHeight of [undefined, null, -10, 0.4, '161']) {
      expect(readWorkspace(JSON.stringify({ timelineHeight })).timelineHeight).toBeNull();
    }
  });

  it('persists a single mobile pane without changing the desktop panels', () => {
    const saved = readWorkspace('{"mobilePanel":"time","mobilePanelFraction":0.51,"panels":{"sites":{"open":true,"dock":"left"}}}');
    expect(saved.mobilePanel).toBe('time');
    expect(saved.mobilePanelFraction).toBe(0.51);
    expect(saved.panels.sites).toEqual({ open: true, dock: 'left' });
    expect(saved.panels.time.open).toBe(false);
    expect(readWorkspace('{"mobilePanel":"unknown","mobilePanelFraction":1.8}').mobilePanel).toBeNull();
    expect(readWorkspace('{"mobilePanelFraction":1.8}').mobilePanelFraction).toBeNull();
  });

  it('moves a panel before another panel and keeps the resulting order on reload', () => {
    const workspace = readWorkspace(null);
    movePanel(workspace, 'sites', 'right', 'readings');
    expect(workspace.panels.sites.dock).toBe('right');
    expect(workspace.order.filter((id) => workspace.panels[id].dock === 'right')).toEqual([
      'sites', 'readings', 'view',
    ]);
    expect(readWorkspace(JSON.stringify(workspace)).order).toEqual(workspace.order);
  });
});

describe('workspace geometry', () => {
  it('reserves space for the sky beside or above the mobile pane', () => {
    expect(fitMobilePanel(300, null, false)).toBe(162);
    expect(fitMobilePanel(300, 1, false)).toBe(186);
    expect(fitMobilePanel(600, null, true)).toBe(270);
    expect(fitMobilePanel(600, 1, true)).toBe(330);
  });
  const largeDocks = { left: 500, right: 500, bottom: 460, stacked: 360 };
  const all = { left: true, right: true, bottom: true };

  it('previews the full destination area when a dock opens', () => {
    const frame = { width: 980, height: 490 };
    const visible = { left: false, right: true, bottom: true };
    const fitted = fitWorkspace(frame.width, frame.height, readWorkspace(null).dockSizes, visible);
    expect(dockArea('right', frame, fitted, visible)).toEqual({ left: 710, top: 0, width: 270, height: 285 });
    expect(dockArea('bottom', frame, fitted, visible)).toEqual({ left: 0, top: 285, width: 980, height: 205 });
  });

  it('divides the compact side row only when both areas are present', () => {
    const frame = { width: 375, height: 520 };
    const sizes = readWorkspace(null).dockSizes;
    const solo = { left: true, right: false, bottom: false };
    const paired = { ...solo, right: true };
    expect(dockArea('left', frame, fitWorkspace(frame.width, frame.height, sizes, solo), solo))
      .toEqual({ left: 0, top: 362, width: 375, height: 158 });
    expect(dockArea('right', frame, fitWorkspace(frame.width, frame.height, sizes, paired), paired))
      .toEqual({ left: 187.5, top: 362, width: 187.5, height: 158 });
  });

  it('auto-fits to content with a comfortable minimum for every divider', () => {
    expect(comfortableDockSize('right', 150)).toBe(270);
    expect(comfortableDockSize('left', 317.5)).toBe(318);
    expect(comfortableDockSize('bottom', 313)).toBe(313);
    expect(comfortableDockSize('stacked', 70)).toBe(158);
  });

  it('leaves space for the sky even with large docks on both sides and below', () => {
    const size = fitWorkspace(1040, 520, largeDocks, all);
    expect(size.compact).toBe(false);
    expect(size.left).toBeGreaterThan(150);
    expect(size.right).toBeGreaterThan(150);
    expect(1040 - size.left - size.right).toBeGreaterThanOrEqual(300);
    expect(520 - size.bottom).toBeGreaterThanOrEqual(200);
    expect(size.stacked).toBe(0);
  });

  it('puts the side docks below the sky in a narrow viewport and bounds both rows', () => {
    const size = fitWorkspace(375, 405, largeDocks, all);
    expect(size).toMatchObject({ compact: true, left: 0, right: 0 });
    expect(size.stacked).toBeGreaterThan(70);
    expect(size.bottom).toBeGreaterThan(70);
    expect(405 - size.stacked - size.bottom).toBeGreaterThanOrEqual(150);
  });

  it('does not reserve space for empty docks', () => {
    expect(fitWorkspace(375, 405, largeDocks, { left: false, right: false, bottom: false }))
      .toEqual({ compact: true, left: 0, right: 0, bottom: 0, stacked: 0 });
  });

  it('reserves more of a short mobile workspace for the two skies while retaining both dock rows', () => {
    const size = fitWorkspace(320, 230, largeDocks, all);
    expect(230 - size.stacked - size.bottom).toBeGreaterThanOrEqual(120);
    expect(size.stacked).toBeGreaterThanOrEqual(40);
    expect(size.bottom).toBeGreaterThanOrEqual(40);
  });
});
