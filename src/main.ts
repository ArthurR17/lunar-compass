// Lunar Compass — main screen: the sky window, countdowns, timeline, site picker with globe,
// side-by-side comparison of two scenarios and "delay mission".
import '@fontsource-variable/sora';
import './styles.css';
import { LUNAR_CYCLE_MS, type Body, type BodyState, type Countdown, type SiteData, type SkyState } from './engine/index';
import { downloadedAppData, loadAppData, type AppData } from './app/loadData';
import { decimal, initializeLanguage, onLanguageChange, t } from './app/i18n';
import { createWindowCache, findFeaturedMoment, nextStart } from './app/windowCache';
import { advanceClock, frameDelta, liveClock, REAL_TIME_SPEED } from './app/clock';
import { CUSTOM_SITE_ID, hasTerrainCoverage, makeCustomSite, readCustomPoint, writeCustomPoint, type ComputedTerrain } from './app/customSite';
import { createTerrainClient, SupersededError, terrainBaseUrl } from './terrain/terrainClient';
import {
  aimSkyViewport, compassElevationMax, dragSkyAim, easeFocusProgress, easeSkyAim, fitVerticalScale, focusDurationMs, frameSkyPair, MAX_SKY_FOV, MIN_SKY_FOV,
  moveSkyAim, parseSkyFov, stepSkyFov,
  type FocusMode, type SkyAim, type SkyFraming, type SkyViewport,
} from './app/projection';
import { formatCoordinate, formatCountdown, formatDate, formatDateTime, fromInputValue, parseCoordinate, timeZoneName, toInputValue } from './app/format';
import { createTimeZone, UTC } from './app/timeZone';
import { coordinateLabel } from './app/siteLabels';
import {
  comparisonSummary,
  comparisonTimes,
  createSiteRegistry,
  delayOffset,
  formatElapsed,
  missionDays,
  type Delay,
  type MissionLength,
} from './app/scenarios';
import { globeViewAt, nearestSite, projectGlobe, unprojectGlobe } from './app/globe';
import { drawSky, skyRulerAt, type SkyFrame, type SkyRuler } from './ui/skyCanvas';
import type { EarthPortrait } from './ui/earthPortrait';
import type { LunarSurface } from './ui/lunarSurface';
import { skyGuideReadout, skyPointerReading, type SkyPointer } from './ui/skyGuides';
import { drawCompass } from './ui/compassCanvas';
import { drawGlobe } from './ui/globeCanvas';
import { drawTimelineBase, drawTimelineMarker, xToTime, type TimelineLane, type TimelineRange } from './ui/timelineCanvas';
import { canvasInk, cardinal, theme } from './ui/theme';
import { mountWorkspace } from './ui/workspace';
import { mountSettings, restoreAppearance } from './ui/settings';
import { mountSelectPickers } from './ui/selectPicker';
import { mountTour } from './ui/tour';
import { mountOverflowLabels } from './ui/overflowLabels';
import { mountReport } from './ui/report';
import { mountWorkbenchDialogs } from './ui/workbenchDialogs';
import { readWhyNotes, WHY_NOTES, writeWhyNotes } from './app/whyNotes';
import type { ReportSnapshot } from './app/report';

const FEATURED_SITE = 'im2-mons-mouton';
const DEFAULT_RIVAL = 'nobile-rim-1';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The featured demonstration starts this long before sunrise. */
const FEATURED_LEAD_MS = 12 * HOUR;
const EXAGGERATION = 3;
const DEFAULT_SKY_AIM: SkyAim = { azDeg: 0, elDeg: 3 };
const TYPED_ZOOM_MS = 220;
const RULER_HIGHLIGHT_MS = 120;
const SKY_INSETS: SkyFrame['safe'] = { left: 0, right: 0, top: 0, bottom: 0 };
/** Two stacked skies are half as tall, so the enlargement is capped while comparing. */
const COMPARE_EXAGGERATION = 2;
const GLOBE_OPEN_MS = 1600;
/** A click on the globe selects a site when it lands within this many degrees of it. */
const PICK_TOLERANCE_DEG = 0.6;

const TIMELINE_RANGES = [
  ['1', '1 day'],
  ['7', '7 days'],
  ['15', '15 days'],
  ['30', '30 days'],
  ['90', '90 days'],
  ['all', 'All 13 months'],
] as const;
type RangeChoice = (typeof TIMELINE_RANGES)[number][0];
interface FocusState {
  mode: FocusMode;
  autoFov?: number;
  transition?: { startedAt: number; duration: number; fromA: SkyAim; fromB: SkyAim; fromFov: number };
}

type RulerHit = { axis: SkyRuler; band: 'a' | 'b' };

interface CompareState {
  site: SiteData;
  delay: Delay | null;
  /** True for "delay mission": B is always the same site as A. */
  sameSite: boolean;
  /** Landing of scenario A, fixed when the comparison opens. The table is counted from here, never from the clock. */
  landingMs: number;
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

/** Size a canvas for the device pixel ratio and return a context scaled to CSS pixels. */
function fitCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(width * dpr));
  const h = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

const hoursText = (h: number) => `${Math.round(h)} h`;
const deltaText = (h: number) => {
  const r = Math.round(h);
  return r === 0 ? '0 h' : `${r > 0 ? '+' : '−'}${Math.abs(r)} h`;
};

function start({ catalog, makeEngine, subSolarPoint }: AppData): () => void {
  // The one place sites are looked up. A custom point added to the registry behaves like any other site.
  const registry = createSiteRegistry(catalog);
  // The engine only knows the sites it was built with, so it is rebuilt when the custom point changes.
  let engine = makeEngine(registry.all());
  const cache = createWindowCache({ coverage: engine.coverage, windows: (...args) => engine.windows(...args) });
  const terrain = createTerrainClient(terrainBaseUrl(import.meta.env.BASE_URL, document.baseURI));
  const storage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const resolveSite = (id: string): SiteData => {
    const site = registry.resolve(id);
    if (!site) throw new Error(`Unknown site "${id}"`);
    return site;
  };
  const { startMs, endMs } = engine.coverage;
  const clampTime = (t: number) => Math.min(endMs, Math.max(startMs, t));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const featuredSunrise = findFeaturedMoment(cache.get(FEATURED_SITE), startMs);
  const featuredStart = featuredSunrise === null ? startMs : clampTime(featuredSunrise - FEATURED_LEAD_MS);
  const current = liveClock(Date.now(), engine.coverage);
  const defaultSite = registry.all()[0];
  let liveAvailable = current.available;

  const state = {
    site: defaultSite,
    tMs: current.tMs,
    playing: true,
    followNow: true,
    speed: REAL_TIME_SPEED, // simulated milliseconds per real second
    focus: null as FocusState | null,
    aim: DEFAULT_SKY_AIM,
    aimB: DEFAULT_SKY_AIM,
    exaggeration: EXAGGERATION,
    /** Vertical stretch actually drawn: the chosen enlargement, reduced toward true scale when the Sun or Earth climbs high. */
    verticalScale: EXAGGERATION,
    range: '30' as RangeChoice,
    rangeStartMs: startMs,
    featured: false,
    compare: null as CompareState | null,
    mission: '14' as MissionLength,
  };

  // Numbers the stage reports ask for; read them from the browser console.
  const perf = {
    fps: 0,
    worstFrameMs: 0,
    frames: 0,
    /** Time spent computing and drawing one frame (independent of how often the browser asks for frames). */
    avgWorkMs: 0,
    maxWorkMs: 0,
    workFrames: 0,
    lastSiteSwitchMs: 0,
    lastCompareOpenMs: 0,
    cacheBuildMs: {} as Record<string, number>,
  };
  (window as unknown as { lunarCompassPerf: typeof perf }).lunarCompassPerf = perf;

  // ----- elements -----
  const app = el<HTMLElement>('app');
  mountSelectPickers(app);
  const skyCanvas = el<HTMLCanvasElement>('sky');
  const skyStage = skyCanvas.parentElement!;
  const skyTechnical = el('sky-technical');
  const skyTechnicalText = { a: el('sky-technical-a'), b: el('sky-technical-b') };
  const skyTechnicalScale = el('sky-technical-scale');
  const skyCursor = el('sky-cursor');
  const cursorFields = {
    band: el('sky-cursor-band'), az: el('sky-cursor-az'), el: el('sky-cursor-el'),
    horizon: el('sky-cursor-horizon'), margin: el('sky-cursor-margin'),
  };
  const compassCanvas = el<HTMLCanvasElement>('compass');
  const timelineCanvas = el<HTMLCanvasElement>('timeline');
  const globeCanvas = el<HTMLCanvasElement>('globe');
  const globePins = el<HTMLElement>('globe-pins');
  const globeNote = el<HTMLElement>('globe-note');
  const globeNoteSizing = el('globe-note-sizing');
  const siteList = el<HTMLElement>('site-list');
  const playButton = el<HTMLButtonElement>('play');
  const speedSelect = el<HTMLSelectElement>('speed');
  const whenInput = el<HTMLInputElement>('when');
  const sunriseButton = el<HTMLButtonElement>('go-sunrise');
  const nowButton = el<HTMLButtonElement>('go-now');
  const featuredButton = el<HTMLButtonElement>('go-featured');
  const scaleToggle = el<HTMLButtonElement>('scale-toggle');
  const zoomButtons = app.querySelectorAll<HTMLButtonElement>('[data-sky-zoom]');
  const fovEditors = [...app.querySelectorAll<HTMLElement>('.sky-fov')].map((editor) => ({
    trigger: editor.querySelector<HTMLButtonElement>('.sky-fov-trigger')!,
    input: editor.querySelector<HTMLInputElement>('input')!,
  }));
  const rangeSelects = [el<HTMLSelectElement>('timeline-range'), el<HTMLSelectElement>('settings-range')];
  for (const select of rangeSelects) {
    select.replaceChildren(...TIMELINE_RANGES.map(([value, label]) => new Option(t(label), value, false, value === state.range)));
  }
  onLanguageChange(() => {
    for (const select of rangeSelects) {
      for (const [index, [, label]] of TIMELINE_RANGES.entries()) select.options[index].text = t(label);
    }
  });
  const focusButtons = app.querySelectorAll<HTMLButtonElement>('[data-focus]');
  const compareToggle = el<HTMLButtonElement>('compare-toggle');
  const comparePanel = el<HTMLElement>('compare');
  const closeComparison = el<HTMLButtonElement>('close-comparison');
  const viewTool = app.querySelector<HTMLButtonElement>('[data-panel-toggle="view"]')!;
  const compareBody = el<HTMLElement>('cmp-body');
  const siteBSelect = el<HTMLSelectElement>('site-b');
  const bandA = el<HTMLElement>('band-a');
  const bandB = el<HTMLElement>('band-b');
  const bandLines = [bandA, bandB].map((band) => [...band.querySelectorAll<HTMLElement>('.overflow-text')]);
  const status = el<HTMLElement>('status');
  const terrainStatus = el<HTMLElement>('terrain-status');
  const pointForm = el<HTMLFormElement>('point-form');
  const pointLat = el<HTMLInputElement>('point-lat');
  const pointLon = el<HTMLInputElement>('point-lon');
  const pointError = el<HTMLElement>('point-error');
  const setLandingButton = el<HTMLButtonElement>('set-landing');
  const text = {
    siteTitle: el('site-title'),
    siteKind: el('site-kind'),
    siteProvenance: el('site-provenance'),
    featured: el('featured'),
    clock: el('clock'),
    clockMode: el('clock-mode'),
    scale: el('scale-text'),
    readings: el('readings-heading').querySelector<HTMLElement>('.overflow-text')!,
    sunLabel: el('c-sun-label'),
    sunValue: el('c-sun-value'),
    sunNote: el('c-sun-note'),
    earthLabel: el('c-earth-label'),
    earthValue: el('c-earth-value'),
    earthNote: el('c-earth-note'),
    cmpHeadline: el('cmp-headline'),
    cmpNote: el('cmp-note'),
    cmpSiteA: el('cmp-site-a'),
    cmpSiteB: el('cmp-site-b'),
    cmpLandingA: el('cmp-landing-a'),
    cmpLandingB: el('cmp-landing-b'),
  };
  const baseTimeline = document.createElement('canvas');

  let dirty = true;
  let domDueAt = 0;
  let timelineKey = '';
  let switchStartedAt = 0;
  let compareStartedAt = 0;
  let skySize = { width: 0, height: 0 };
  const skyCaptions: Record<RulerHit['band'], SkyFrame['caption']> = { a: undefined, b: undefined };
  let timelineSize = { width: 0, height: 0 };
  let globeSize = 0;
  let compassSize = 0;
  let globeProgress = reducedMotion ? 1 : 0;
  let globeDueAt = 0;
  let pickedNote = '';
  let terrainNote = '';
  /** Terrain computed for the custom point, kept so the point can be renamed when the language changes. */
  let customTerrain: ComputedTerrain | undefined;
  let fovDraft: HTMLInputElement | null = null;
  let zoomTransition: { from: number; to: number; startedAt: number } | null = null;
  let hoveredRuler: RulerHit | null = null;
  let wheelRuler: RulerHit | null = null;
  let skyPointer: SkyPointer | undefined;
  let skyDrag: { pointerId: number; x: number; y: number; ruler: RulerHit | null } | null = null;
  const rulerHighlights = {
    a: { azimuth: 0, elevation: 0 },
    b: { azimuth: 0, elevation: 0 },
  };
  const invalidate = () => {
    dirty = true;
    domDueAt = 0;
    globeDueAt = 0;
  };
  let zone = UTC;
  const earthPortraitStatus = el('earth-portrait-status');
  let earthPortrait: EarthPortrait | undefined;
  let earthPortraitLoad: AbortController | undefined;
  let earthPortraitMessage = '';
  function updateEarthPortraitStatus(): void {
    earthPortraitStatus.textContent = earthPortraitMessage ? t(earthPortraitMessage) : '';
    earthPortraitStatus.hidden = earthPortraitMessage === '';
  }
  function syncEarthPortrait(enabled: boolean): void {
    if (!enabled) {
      if (!earthPortraitLoad) return;
      earthPortraitLoad.abort();
      earthPortraitLoad = undefined;
      earthPortrait = undefined;
      earthPortraitMessage = '';
      updateEarthPortraitStatus();
      return;
    }
    if (earthPortraitLoad) return;
    const controller = new AbortController();
    earthPortraitLoad = controller;
    earthPortraitMessage = 'Loading Earth imagery and orientation…';
    updateEarthPortraitStatus();
    void import('./ui/earthPortrait').then(({ loadEarthPortrait }) => {
      controller.signal.throwIfAborted();
      return loadEarthPortrait(controller.signal);
    }).then((portrait) => {
      if (controller.signal.aborted) return;
      earthPortrait = portrait;
      earthPortraitMessage = '';
      updateEarthPortraitStatus();
      invalidate();
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.error(error);
      earthPortraitMessage = 'Earth imagery is unavailable. Turn the setting off and on to retry.';
      updateEarthPortraitStatus();
    });
  }
  onLanguageChange(updateEarthPortraitStatus);
  const lunarSurfaceStatus = el('lunar-surface-status');
  let lunarSurface: LunarSurface | undefined;
  let lunarSurfaceLoad: AbortController | undefined;
  let lunarSurfaceState: 'loading' | 'ready' | 'error' | undefined;
  function updateLunarSurfaceStatus(): void {
    const message = lunarSurfaceState === 'error' ? 'Lunar terrain imagery is unavailable. Turn the setting off and on to retry.'
      : lunarSurfaceState === 'loading' ? 'Loading lunar imagery and terrain…' : '';
    lunarSurfaceStatus.textContent = message ? t(message) : '';
    lunarSurfaceStatus.hidden = !message;
  }
  function syncLunarSurface(enabled: boolean): void {
    if (!enabled) {
      if (!lunarSurfaceLoad) return;
      lunarSurfaceLoad.abort();
      lunarSurfaceLoad = undefined;
      lunarSurface?.dispose();
      lunarSurface = undefined;
      lunarSurfaceState = undefined;
      updateLunarSurfaceStatus();
      return;
    }
    if (lunarSurfaceLoad) return;
    const controller = new AbortController();
    lunarSurfaceLoad = controller;
    const setStatus = (status: typeof lunarSurfaceState) => {
      if (controller.signal.aborted) return;
      lunarSurfaceState = status;
      updateLunarSurfaceStatus();
      invalidate();
    };
    setStatus('loading');
    void import('./ui/lunarSurface').then(({ loadLunarSurface }) => {
      controller.signal.throwIfAborted();
      return loadLunarSurface(controller.signal, setStatus, invalidate);
    }).then((surface) => {
      if (controller.signal.aborted) surface.dispose();
      else {
        lunarSurface = surface;
        invalidate();
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.error(error);
      setStatus('error');
    });
  }
  onLanguageChange(updateLunarSurfaceStatus);
  const settings = mountSettings(app, () => {
    if (settings.display.timeZone !== zone.id) {
      zone = createTimeZone(settings.display.timeZone);
      updateTimeZoneLabels();
      whenInput.value = toInputValue(state.tMs, true, zone);
      timelineKey = '';
    }
    syncEarthPortrait(settings.display.earthPortrait);
    syncLunarSurface(settings.display.lunarSurface);
    invalidate();
  });
  const report = mountReport(app, captureReport);
  const dialogs = mountWorkbenchDialogs(app, {
    'app-settings': settings.prepareOpening,
    'app-report': report.prepareOpening,
  }, () => {
    workspace.refreshDialogs();
    invalidate();
  });
  zone = createTimeZone(settings.display.timeZone);
  const dateText = (tMs: number) => formatDate(tMs, zone);
  const dateTimeText = (tMs: number, seconds = false) => formatDateTime(tMs, seconds, zone);
  const announce = (message: string) => {
    status.textContent = message;
  };
  let pickerWasOpen = false;
  const workspace = mountWorkspace(app, () => {
    const pickerOpen = workspace.isOpen('sites');
    if (pickerOpen && !pickerWasOpen) {
      globeProgress = reducedMotion ? 1 : 0;
      pickedNote = '';
      for (const pin of pins.values()) pin.hidden = true;
    }
    pickerWasOpen = pickerOpen;
    invalidate();
  }, dialogs);
  pickerWasOpen = workspace.isOpen('sites');
  mountOverflowLabels(app);

  // ----- site list, globe pins, site B menu -----
  const pins = new Map<string, HTMLButtonElement>();
  // One formatter for every coordinate on screen: N/S and E/W (L/O in Portuguese).
  const coordinates = (lat: number, lon: number) => formatCoordinate(lat, lon);
  // A custom point already carries its coordinates in its name.
  const describeSite = (site: SiteData) => site.kind === 'custom' ? coordinateLabel(site) : `${coordinates(site.latDeg, site.lonDeg)}. ${coordinateLabel(site)}`;
  const pinNote = (site: SiteData) => site.kind === 'custom' ? `${site.name}. ${describeSite(site)}.` : `${site.name}: ${describeSite(site)}.`;
  const defaultGlobeNote = () => t('Lit side at the time shown, without terrain shadows. The side facing the Earth is up. Amber is the selected site.');
  const emptyPointNote = (lat: number, lon: number) => t('{coordinates}: no listed site at this point.', { coordinates: coordinates(lat, lon) });

  function sizeGlobeLegend(): void {
    // Each candidate wraps at the actual dock width and shares the visible note's grid cell.
    const notes = [defaultGlobeNote(), emptyPointNote(-90, 360), emptyPointNote(90, 360), ...registry.all().map(pinNote)];
    globeNoteSizing.replaceChildren(...notes.map((note) => {
      const measurer = document.createElement('p');
      measurer.className = 'globe-note';
      measurer.textContent = note;
      return measurer;
    }));
  }
  sizeGlobeLegend();

  function renderSites(): void {
    siteList.replaceChildren();
    globePins.replaceChildren();
    siteBSelect.replaceChildren();
    pins.clear();
    for (const site of registry.all()) renderSite(site);
    sizeGlobeLegend();
    if (state.compare) siteBSelect.value = state.compare.site.id;
  }
  function renderSite(site: SiteData): void {
    const label = document.createElement('label');
    label.className = 'site-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'site';
    input.value = site.id;
    input.checked = site.id === state.site.id;
    input.addEventListener('change', () => selectSite(site));
    const name = document.createElement('span');
    name.className = 'site-name';
    name.textContent = site.name;
    const meta = document.createElement('span');
    meta.className = 'site-meta';
    label.append(input, name, meta);
    siteList.append(label);

    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = site.kind === 'custom' ? 'pin is-custom' : 'pin';
    pin.hidden = true;
    pin.title = site.name;
    const translate = () => {
      meta.textContent = describeSite(site);
      pin.setAttribute('aria-label', t('Select {site}', { site: site.name }));
    };
    translate();
    pin.addEventListener('click', () => selectSite(site));
    // Hovering or focusing a pin names it in the note beside the globe.
    const describe = () => {
      pickedNote = pinNote(site);
      invalidate();
    };
    const forget = () => {
      pickedNote = '';
      invalidate();
    };
    pin.addEventListener('pointerenter', describe);
    pin.addEventListener('focus', describe);
    pin.addEventListener('pointerleave', forget);
    pin.addEventListener('blur', forget);
    globePins.append(pin);
    pins.set(site.id, pin);

    const option = document.createElement('option');
    option.value = site.id;
    option.textContent = site.name;
    siteBSelect.append(option);
  }
  renderSites();

  function setSite(site: SiteData): void {
    if (site.id !== CUSTOM_SITE_ID) {
      cancelCustomTerrain();
    }
    switchStartedAt = performance.now();
    const built = !cache.has(site.id);
    state.site = site;
    cache.get(site.id);
    if (built) perf.cacheBuildMs[site.id] = Math.round(performance.now() - switchStartedAt);
    if (state.compare?.sameSite) state.compare.site = site;
    state.featured = false;
    pickedNote = '';
    timelineKey = '';
    for (const input of siteList.querySelectorAll<HTMLInputElement>('input')) input.checked = input.value === site.id;
    const custom = registry.resolve(CUSTOM_SITE_ID);
    if (custom) writeCustomPoint(storage, { latDeg: custom.latDeg, lonDeg: custom.lonDeg, selected: site.id === CUSTOM_SITE_ID });
    announce(t('Showing {site}', { site: site.name }));
    invalidate();
  }

  function setTime(tMs: number, featured = false): void {
    state.tMs = clampTime(tMs);
    state.followNow = false;
    state.featured = featured;
    invalidate();
  }

  // ----- custom point (stage 5) -----
  function cancelCustomTerrain(): void {
    terrain.cancel();
    terrainNote = '';
  }

  function selectSite(site: SiteData): void {
    if (site.id === CUSTOM_SITE_ID && !customTerrain && !terrainNote && hasTerrainCoverage(site.latDeg)) {
      setCustomPoint(site.latDeg, site.lonDeg, { select: true });
      return;
    }
    setSite(site);
  }

  /** Put a (new version of the) custom point in the registry and refresh everything that depends on it. */
  function installCustomSite(site: SiteData): void {
    registry.add(site);
    engine = makeEngine(registry.all());
    cache.forget(CUSTOM_SITE_ID);
    if (state.site.id === CUSTOM_SITE_ID) state.site = site;
    if (state.compare?.site.id === CUSTOM_SITE_ID) state.compare.site = site;
    renderSites();
    timelineKey = '';
    invalidate();
  }

  /**
   * Show any point of the Moon. It appears at once with a flat horizon ("geometric only");
   * inside the south polar cap the real horizon is then computed in a Web Worker and swapped in.
   */
  function setCustomPoint(latDeg: number, lonDeg: number, options: { select: boolean }): void {
    cancelCustomTerrain();
    customTerrain = undefined;
    const flat = makeCustomSite(latDeg, lonDeg);
    installCustomSite(flat);
    if (options.select) setSite(flat);
    else writeCustomPoint(storage, { latDeg, lonDeg: flat.lonDeg, selected: state.site.id === CUSTOM_SITE_ID });
    if (!hasTerrainCoverage(latDeg)) return;
    terrainNote = t('Preparing the terrain model for this point.');
    let announcedStage = '';
    terrain
      .horizon(latDeg, flat.lonDeg, (p) => {
        const percent = Math.floor(p.fraction * 100);
        terrainNote = p.stage === 'download'
          ? t('Downloading the terrain model (29\u00a0MB): {percent}%. You can keep using the app.', { percent })
          : t('Computing the horizon of this point: {percent}%.', { percent });
        // Screen readers hear each stage once, not every percent.
        if (p.stage !== announcedStage) {
          announcedStage = p.stage;
          announce(t(p.stage === 'download' ? 'Downloading the terrain model, 29 megabytes' : 'Computing the horizon of the custom point'));
        }
        invalidate();
      })
      .then((computed) => {
        terrainNote = '';
        customTerrain = computed;
        installCustomSite(makeCustomSite(latDeg, flat.lonDeg, computed));
        announce(t('The horizon of the custom point now follows the reduced terrain model'));
      })
      .catch((error: unknown) => {
        if (error instanceof SupersededError) return;
        console.error(error);
        terrainNote = t('The terrain model could not be loaded, so this point stays geometric only. Check the connection and choose the point again.');
        invalidate();
      });
  }

  /** The globe reports the latitude and longitude under a click: a listed site nearby, or a new custom point. */
  function pickPoint(latDeg: number, lonDeg: number): void {
    const site = nearestSite(registry.all().filter((s) => s.kind !== 'custom'), latDeg, lonDeg, PICK_TOLERANCE_DEG);
    if (site) setSite(site);
    else setCustomPoint(latDeg, lonDeg, { select: true });
  }

  pointForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const parsed = parseCoordinate(pointLat.value, pointLon.value);
    const wrongField = 'error' in parsed ? parsed.field : null;
    pointLat.setAttribute('aria-invalid', String(wrongField === 'lat'));
    pointLon.setAttribute('aria-invalid', String(wrongField === 'lon'));
    if ('error' in parsed) {
      pointError.textContent = t(parsed.error);
      (wrongField === 'lat' ? pointLat : pointLon).focus();
      return;
    }
    pointError.textContent = '';
    setCustomPoint(parsed.latDeg, parsed.lonDeg, { select: true });
  });

  // ----- comparison -----
  function setCompare(next: CompareState | null): void {
    compareStartedAt = performance.now();
    if (next && !state.compare) state.aimB = state.aim;
    state.compare = next;
    if (next) {
      const built = !cache.has(next.site.id);
      cache.get(next.site.id);
      if (built) perf.cacheBuildMs[next.site.id] = Math.round(performance.now() - compareStartedAt);
      state.featured = false;
    }
    timelineKey = '';
    invalidate();
  }
  // A delay counts civil days in the reference time zone from the fixed landing, not from the clock.
  const compareOffset = (compare: CompareState) => compare.delay ? delayOffset(compare.landingMs, compare.delay, zone) : 0;
  const compareTimes = (compare: CompareState) => comparisonTimes(compare.landingMs, compareOffset(compare), state.tMs, endMs);
  const scenarioBTime = (compare: CompareState) => clampTime(compareTimes(compare).viewB);
  const effectiveExaggeration = () => (state.compare ? Math.min(state.exaggeration, COMPARE_EXAGGERATION) : state.exaggeration);

  function captureReport(): ReportSnapshot {
    const comparison = state.compare;
    const frame = skyFraming();
    const scene = (key: 'A' | 'B', site: SiteData, requestedAtMs: number, aim: SkyAim): ReportSnapshot['scenarios'][number] => ({
      key, site, requestedAtMs, aim, sky: engine.skyAt(site.id, clampTime(requestedAtMs)), windows: cache.get(site.id),
      coordinates: coordinates(site.latDeg, site.lonDeg), terrainNote: coordinateLabel(site),
    });
    const scenarios = [scene('A', state.site, state.tMs, state.aim)];
    if (comparison) {
      const times = compareTimes(comparison);
      scenarios[0].landingMs = times.landingA;
      scenarios.push({ ...scene('B', comparison.site, state.tMs + compareOffset(comparison), state.aimB), landingMs: times.landingB });
    }
    return {
      scenarios, zone, coverage: engine.coverage, mission: state.mission,
      horizontalFovDeg: frame.hFovDeg,
      verticalFovDeg: frame.hFovDeg * frame.height / (Math.max(1, frame.width) * frame.exaggeration),
      exaggeration: frame.exaggeration,
    };
  }
  const offsetPhrase = (delay: Delay | null) => {
    if (delay === 'day') return t('1 day after A');
    if (delay === 'week') return t('1 week after A');
    if (delay === 'lunarCycle') return t('1 lunar cycle after A');
    return t('same landing time as A');
  };

  const compareCells = new Map<string, { heading: HTMLElement; a: HTMLElement; b: HTMLElement; d: HTMLElement }>();
  function compareRow(key: string, label: string) {
    let cells = compareCells.get(key);
    if (!cells) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      cells = { heading: th, a: document.createElement('td'), b: document.createElement('td'), d: document.createElement('td') };
      tr.append(th, cells.a, cells.b, cells.d);
      compareBody.append(tr);
      compareCells.set(key, cells);
    }
    setText(cells.heading, label);
    return cells;
  }

  function updateCompareDom(): void {
    const compare = state.compare;
    app.classList.toggle('is-comparing', compare !== null);
    comparePanel.toggleAttribute('hidden', compare === null);
    bandA.hidden = compare === null;
    bandB.hidden = compare === null;
    compareToggle.setAttribute('aria-pressed', String(compare !== null && !compare.sameSite));
    setText(compareToggle, t(compare !== null && !compare.sameSite ? 'Close comparison' : 'Compare sites'));
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-delay]')) {
      const active = compare !== null && compare.sameSite && compare.delay === button.dataset.delay;
      button.setAttribute('aria-pressed', String(active));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mission]')) {
      button.setAttribute('aria-pressed', String(button.dataset.mission === state.mission));
    }
    if (!compare) return;

    if (document.activeElement !== siteBSelect) siteBSelect.value = compare.site.id;
    const times = compareTimes(compare);
    // Landing, delay and mission length only: the animation clock is not an input.
    const summary = comparisonSummary(
      cache.get(state.site.id), cache.get(compare.site.id), compare.landingMs, compareOffset(compare), state.mission, endMs, zone,
    );
    const { a, b } = summary;
    setText(text.cmpHeadline, summary.headline);
    for (const row of summary.rows) {
      const cells = compareRow(row.key, row.label);
      setText(cells.a, hoursText(row.a));
      setText(cells.b, hoursText(row.b));
      setText(cells.d, deltaText(row.delta));
      cells.a.classList.toggle('is-better', row.better === 'a');
      cells.b.classList.toggle('is-better', row.better === 'b');
      cells.d.classList.toggle('is-gain', row.better === 'b');
      cells.d.classList.toggle('is-loss', row.better === 'a');
    }
    const pastEnd = times.bPastEnd;
    const dataEnd = dateText(endMs);
    const duration = state.mission === 'cycle' ? t('one lunar cycle') : t('{days} days', { days: state.mission });
    let note = t('Counted from each landing over {duration}; playing the animation does not change these numbers. The better value is underlined.', { duration });
    if (pastEnd) note += ' ' + t('B would land after the data ends, so it is held at {date}.', { date: dataEnd });
    else if (a.truncated || b.truncated) {
      const message = a.truncated && b.truncated ? 'The data ends on {date}, so both windows are cut short.'
        : a.truncated ? "The data ends on {date}, so A's window is cut short." : "The data ends on {date}, so B's window is cut short.";
      note += ' ' + t(message, { date: dataEnd });
    }
    setText(text.cmpNote, note);

    const shown = t('Showing {elapsed}', { elapsed: formatElapsed(times.elapsedMs) });
    const badge = (site: SiteData) => (site.kind === 'custom' ? ` · ${coordinateLabel(site)}` : '');
    const landingA = t('Landing {date}', { date: dateTimeText(times.landingA) });
    const landingB = `${t('Landing {date}', { date: dateTimeText(times.landingB) })}, ${offsetPhrase(compare.delay)}`;
    setText(bandLines[0][0], state.site.name);
    setText(bandLines[0][1], `${landingA} · ${shown}${badge(state.site)}`);
    setText(bandLines[1][0], compare.site.name);
    setText(bandLines[1][1], `${landingB} · ${shown}${badge(compare.site)}`);
    setText(text.cmpSiteA, state.site.name);
    setText(text.cmpSiteB, compare.site.name);
    setText(text.cmpLandingA, `${landingA}${badge(state.site)}`);
    setText(text.cmpLandingB, `${landingB}${badge(compare.site)}`);
    setLandingButton.disabled = state.tMs === compare.landingMs;
  }

  // ----- layout -----
  function measureSkyCaptions(canvasBounds = skyCanvas.getBoundingClientRect()): void {
    for (const [band, label] of [['a', bandA], ['b', bandB]] as const) {
      const { x, y, width, height } = label.getBoundingClientRect();
      skyCaptions[band] = width && height ? { x: x - canvasBounds.x, y: y - canvasBounds.y, width, height } : undefined;
    }
  }

  function measure(): void {
    const skyBox = skyCanvas.getBoundingClientRect();
    skySize = { width: skyBox.width, height: skyBox.height };
    measureSkyCaptions(skyBox);
    const tlBox = timelineCanvas.getBoundingClientRect();
    timelineSize = { width: tlBox.width, height: tlBox.height };
    globeSize = globeCanvas.getBoundingClientRect().width;
    compassSize = compassCanvas.getBoundingClientRect().width;
    timelineKey = '';
    invalidate();
  }
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(skyCanvas);
  resizeObserver.observe(timelineCanvas);
  resizeObserver.observe(globeCanvas);
  resizeObserver.observe(compassCanvas);
  const captionObserver = new ResizeObserver(() => {
    measureSkyCaptions();
    dirty = true;
  });
  captionObserver.observe(bandA);
  captionObserver.observe(bandB);
  measure();

  const sideBySide = () => {
    if (!state.compare) return false;
    const shortMobileSky = app.hasAttribute('data-mobile-workspace') && skySize.height < 105;
    const minimum = shortMobileSky ? 250 : 320 + 140 * Math.max(0, theme.fontScale - 1);
    return skySize.width >= minimum && skySize.width >= skySize.height * 1.6;
  };
  const selectedSkyFov = () => Math.round(state.focus?.autoFov ?? workspace.skyFovDeg);
  function visibleSkyFov(now: number): number {
    if (state.focus?.autoFov !== undefined) return state.focus.autoFov;
    const target = workspace.skyFovDeg;
    if (!zoomTransition || zoomTransition.to !== target) return target;
    const progress = Math.min(1, Math.max(0, (now - zoomTransition.startedAt) / TYPED_ZOOM_MS));
    // Interpolate by relative magnification so the same gesture feels similar at either end of the scale.
    const { from } = zoomTransition;
    return from * (target / from) ** (1 - (1 - progress) ** 3);
  }
  const skyFraming = (split = sideBySide(), now = performance.now()): SkyFraming => ({
    width: split ? skySize.width / 2 : skySize.width,
    height: state.compare && !split ? skySize.height / 2 : skySize.height,
    hFovDeg: visibleSkyFov(now),
    exaggeration: state.verticalScale,
    discScale: effectiveExaggeration(),
  });
  function rulerAt(event: MouseEvent): RulerHit | null {
    const bounds = skyCanvas.getBoundingClientRect();
    let x = event.clientX - bounds.left;
    let y = event.clientY - bounds.top;
    if (x < 0 || x >= bounds.width || y < 0 || y >= bounds.height) return null;
    const split = sideBySide();
    const { width, height } = skyFraming(split);
    const second = state.compare !== null && (split ? x >= width : y >= height);
    const band = second ? 'b' : 'a';
    const caption = state.compare ? skyCaptions[band] : undefined;
    if (caption && x >= caption.x && x < caption.x + caption.width && y >= caption.y && y < caption.y + caption.height) {
      return null;
    }
    if (second && split) x -= width;
    if (second && !split) y -= height;
    const axis = skyRulerAt(x, y, width, height, SKY_INSETS);
    return axis ? { axis, band } : null;
  }

  const sameRuler = (a: RulerHit | null, b: RulerHit | null) => a?.axis === b?.axis && a?.band === b?.band;
  const lockedRuler = () => skyDrag ? skyDrag.ruler : wheelRuler;
  const displayedRuler = () => lockedRuler() ?? (skyDrag ? null : hoveredRuler);

  function updateRuler(): void {
    const hit = displayedRuler();
    skyCanvas.dataset.ruler = hit?.axis ?? '';
    dirty = true;
  }

  // ----- timeline range -----
  function centerRange(): void {
    if (state.range === 'all') {
      state.rangeStartMs = startMs;
      return;
    }
    const days = Number(state.range);
    const span = zone.addDays(state.tMs, days) - state.tMs;
    const latestStart = zone.addDays(endMs, -days);
    state.rangeStartMs = Math.round(Math.min(Math.max(state.tMs - span * 0.08, startMs), latestStart));
  }

  function ensureRange(): TimelineRange {
    if (state.range === 'all') return { startMs, spanMs: endMs - startMs };
    const days = Number(state.range);
    let rangeEnd = Math.min(endMs, zone.addDays(state.rangeStartMs, days));
    if (state.tMs < state.rangeStartMs || state.tMs > rangeEnd) {
      centerRange();
      rangeEnd = Math.min(endMs, zone.addDays(state.rangeStartMs, days));
    }
    return { startMs: state.rangeStartMs, spanMs: rangeEnd - state.rangeStartMs };
  }

  // ----- text -----
  const untilText = (body: Body, c: Countdown, b: BodyState) => {
    const isSun = body === 'sun';
    const dataEnd = dateText(endMs);
    const none = t('None before {date}', { date: dataEnd });
    if (c.visible) {
      const share = Math.round(b.visibleFraction * 100);
      const note = share >= 100
        ? t(isSun ? 'Sun fully clear of the terrain' : 'Earth fully clear of the terrain')
        : t(isSun ? "{share}% of the Sun's disc clear of the terrain" : "{share}% of the Earth's disc clear of the terrain", { share });
      return c.msUntilSet === null
        ? { label: t(isSun ? 'Sunset' : 'Earthset'), value: none, note: t('{note}. It stays up past the end of the data.', { note }), quiet: true }
        : { label: t(isSun ? 'Sunset in' : 'Earthset in'), value: formatCountdown(c.msUntilSet), note, quiet: false };
    }
    const note = t(isSun ? 'Sun is behind the terrain' : 'Earth is behind the terrain');
    return c.msUntilRise === null
      ? { label: t(isSun ? 'Sunrise' : 'Earthrise'), value: none, note: t('{note} until the data ends.', { note }), quiet: true }
      : { label: t(isSun ? 'Sunrise in' : 'Earthrise in'), value: formatCountdown(c.msUntilRise), note, quiet: false };
  };

  function setText(node: HTMLElement, value: string): void {
    if (node.textContent !== value) node.textContent = value;
  }

  function updateDom(sun: BodyState, earth: BodyState): void {
    const site = state.site;
    setText(text.siteTitle, site.name);
    const experimentalNote = lunarSurface && site.horizon.source === 'geometric'
      ? ` ${t('Experimental relief is visual only at this point; readings use the geometric horizon.')}` : '';
    const siteKind = `${coordinateLabel(site)}. ${t(site.program ?? '')}${experimentalNote}`;
    setText(text.siteKind, siteKind);
    setText(text.siteProvenance, siteKind);
    setText(text.clock, dateTimeText(state.tMs, true));
    const nowAvailable = liveClock(Date.now(), engine.coverage).available;
    text.clockMode.hidden = !state.followNow || !state.playing;
    if (!text.clockMode.hidden) {
      setText(text.clockMode, t(nowAvailable ? 'Real time' : 'Current time outside data coverage'));
    }
    for (const select of rangeSelects) {
      if (select.value !== state.range) select.value = state.range;
    }
    setText(text.readings, t(state.compare ? 'Sky readings (A)' : 'Sky readings'));

    const counters: Array<[Body, BodyState, HTMLElement, HTMLElement, HTMLElement]> = [
      ['sun', sun, text.sunLabel, text.sunValue, text.sunNote],
      ['earth', earth, text.earthLabel, text.earthValue, text.earthNote],
    ];
    for (const [body, bodyState, label, value, note] of counters) {
      const t = untilText(body, cache.countdown(site.id, body, state.tMs), bodyState);
      setText(label, t.label);
      setText(value, t.value);
      setText(note, t.note);
      value.parentElement!.classList.toggle('is-quiet', t.quiet);
    }

    const cells: Array<[string, BodyState]> = [
      ['sun', sun],
      ['earth', earth],
    ];
    for (const [key, b] of cells) {
      setText(el(`r-${key}-el`), `${decimal(b.elDeg, 2)}°`);
      setText(el(`r-${key}-az`), `${b.azDeg.toFixed(0)}° ${cardinal(b.azDeg)}`);
      setText(el(`r-${key}-hz`), `${decimal(b.horizonDeg, 2)}°`);
      setText(el(`r-${key}-fr`), `${Math.round(b.visibleFraction * 100)}%`);
      setText(el(`r-${key}-clearance`), `${b.marginDeg >= 0.005 ? '+' : ''}${decimal(b.marginDeg, 2)}°`);
      setText(el(`r-${key}-diameter`), `${decimal(b.angularRadiusDeg * 2, 2)}°`);
    }

    if (document.activeElement !== whenInput) whenInput.value = toInputValue(state.tMs, true, zone);
    if (Number(speedSelect.value) !== state.speed) speedSelect.value = String(state.speed);
    setText(playButton, t(state.playing ? 'Pause' : 'Play'));

    sunriseButton.disabled = nextStart(cache.get(site.id).sun, state.tMs) === null;
    nowButton.disabled = !nowAvailable;
    featuredButton.disabled = featuredSunrise === null;

    text.featured.hidden = !state.featured;
    if (state.featured && featuredSunrise !== null) {
      setText(text.featured, t('Featured moment: sunrise at the IM-2 site, {date}', { date: dateText(featuredSunrise) }));
    }

    const shown = effectiveExaggeration();
    const drawn = state.verticalScale;
    setText(
      text.scale,
      lunarSurface && shown !== 1
        ? t('Terrain at true scale, discs at {scale}×', { scale: shown })
        : drawn < shown - 0.05
        ? t('High Sun or Earth: heights at {height}× to keep it in view, discs at {scale}×', { height: decimal(drawn, 1), scale: shown })
        : shown !== 1 ? t('Terrain and discs at {scale}× scale', { scale: shown }) : t('Terrain and discs at true scale'),
    );
    setText(terrainStatus, terrainNote);
    terrainStatus.hidden = terrainNote === '';
    setText(scaleToggle, state.exaggeration !== 1 ? t(lunarSurface ? 'Show discs at true scale' : 'Show true scale')
      : t(lunarSurface ? 'Enlarge discs {scale}×' : 'Enlarge {scale}×', { scale: state.compare ? COMPARE_EXAGGERATION : EXAGGERATION }));
    const fov = selectedSkyFov();
    const fovText = String(fov);
    for (const { trigger, input } of fovEditors) {
      setText(trigger, fovText);
      const label = t('Edit horizontal field of view, {degrees} degrees', { degrees: fov });
      if (trigger.getAttribute('aria-label') !== label) trigger.setAttribute('aria-label', label);
      if (input !== fovDraft && input.value !== fovText) input.value = fovText;
    }
    for (const button of zoomButtons) {
      const limit = button.dataset.skyZoom === 'in' ? MIN_SKY_FOV : MAX_SKY_FOV;
      button.setAttribute('aria-disabled', String(fov === limit));
    }

    for (const button of focusButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.focus === state.focus?.mode));
    }
    const aimDescription = t('Camera azimuth {az}°, elevation {el}°.', {
      az: Math.round(state.aim.azDeg) % 360, el: Math.round(state.aim.elDeg),
    });
    if (skyCanvas.getAttribute('aria-description') !== aimDescription) skyCanvas.setAttribute('aria-description', aimDescription);
    timelineCanvas.setAttribute('aria-valuemin', String(startMs));
    timelineCanvas.setAttribute('aria-valuemax', String(endMs));
    timelineCanvas.setAttribute('aria-valuenow', String(Math.round(state.tMs)));
    timelineCanvas.setAttribute('aria-valuetext', dateTimeText(state.tMs, true));

    updateCompareDom();
  }

  // ----- globe -----
  function drawGlobePanel(): void {
    const view = globeViewAt(globeProgress, globeSize);
    drawGlobe(globeCanvas, globeSize, view, subSolarPoint(state.tMs), globeProgress, lunarSurface?.globe);
    const center = globeSize / 2;
    const panelRadius = center - 6;
    for (const site of registry.all()) {
      const pin = pins.get(site.id);
      if (!pin) continue;
      const p = projectGlobe(site.latDeg, site.lonDeg, view);
      const inside = p.visible && (p.x - center) ** 2 + (p.y - center) ** 2 <= panelRadius ** 2;
      pin.hidden = !inside;
      // A moving pin can cross another site under the pointer while the globe turns.
      pin.disabled = globeProgress < 1;
      pin.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      pin.classList.toggle('is-a', site.id === state.site.id);
      pin.classList.toggle('is-b', state.compare !== null && site.id === state.compare.site.id && site.id !== state.site.id);
    }
    setText(globeNote, pickedNote || defaultGlobeNote());
  }

  globeCanvas.addEventListener('click', (event) => {
    if (globeProgress < 1) return;
    const box = globeCanvas.getBoundingClientRect();
    const point = unprojectGlobe(event.clientX - box.left, event.clientY - box.top, globeViewAt(1, box.width));
    if (point) pickPoint(point.latDeg, point.lonDeg);
  });

  // ----- frame -----
  let lastFrame = performance.now();
  let fpsWindowStart = lastFrame;
  let fpsFrames = 0;

  function loop(now: number): void {
    requestAnimationFrame(loop);
    frame(now);
  }

  function drawBand(
    ctx: CanvasRenderingContext2D,
    { left, top }: { left: number; top: number },
    site: SiteData,
    sky: SkyState,
    view: SkyViewport,
    band: RulerHit['band'],
    pointer?: SkyPointer,
  ) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, view.width, view.height);
    ctx.clip();
    ctx.translate(left, top);
    const display = settings.display;
    const caption = state.compare ? skyCaptions[band] : undefined;
    const position = pointer && { x: pointer.x - left, y: pointer.y - top };
    const cursor = position && position.x >= 0 && position.x < view.width && position.y >= 0 && position.y < view.height
      ? position : undefined;
    drawSky(ctx, {
      view,
      site,
      sky,
      safe: SKY_INSETS,
      caption: caption && { ...caption, x: caption.x - left, y: caption.y - top },
      rulerHighlights: rulerHighlights[band],
      showStars: display.stars,
      showHorizonGuide: display.horizonGuide,
      showOffscreenDetails: display.offscreenBodyDetails,
      showInViewDetails: display.inViewBodyDetails,
      showBodyLabels: display.bodyLabels,
      permanentEarthOutline: display.earthOutline,
      guides: display,
      pointer: cursor,
      earthPortrait: earthPortrait && ((diameter) => earthPortrait?.disc(band, site, sky, diameter)),
      solarLightQuality: display.solarLightQuality,
      terrainAppearance: lunarSurface?.appearance(site, band, display.lunarLighting
        ? {
          timeMs: sky.tMs, sun: subSolarPoint(sky.tMs), body: sky.sun,
          lightQuality: display.solarLightQuality, shadowQuality: display.lunarShadowQuality,
        } : undefined),
    });
    ctx.restore();
    if (!skyTechnical.hidden) {
      const { readings, scale } = skyGuideReadout(view, sky, display);
      if (state.compare) {
        if (readings) setText(skyTechnicalText[band], `${band.toUpperCase()} · ${readings}`);
        if (band === 'a') setText(skyTechnicalScale, scale);
      } else {
        setText(skyTechnicalText.a, readings ? `${readings} · ${scale}` : scale);
      }
    }
    return cursor && { band, reading: skyPointerReading(cursor, view, site.horizon), approximate: site.horizon.approximate };
  }

  function updateCursorDisplay(sample: ReturnType<typeof drawBand>): void {
    const reading = sample?.reading;
    const signed = (angle: number | undefined, approximate = false) => {
      if (angle === undefined) return '—';
      const rounded = Math.round(angle * 10) / 10;
      return `${approximate ? '≈' : ''}${rounded > 0 ? '+' : ''}${decimal(rounded, 1)}°`;
    };
    setText(cursorFields.band, state.compare && sample ? ` ${sample.band.toUpperCase()}` : '');
    const az = reading ? (Math.round(reading.azDeg * 10) % 3600) / 10 : undefined;
    setText(cursorFields.az, az === undefined ? '—' : `${decimal(az, 1)}°`);
    setText(cursorFields.el, signed(reading?.elDeg));
    setText(cursorFields.horizon, signed(reading?.horizonDeg, sample?.approximate));
    setText(cursorFields.margin, signed(reading?.marginDeg, sample?.approximate));
  }

  function frame(now: number, benchmark = false): void {
    const dt = frameDelta(now, lastFrame);
    const rawDt = now - lastFrame;
    lastFrame = Math.max(lastFrame, now);
    // Whatever happened before, never ask the engine for a time outside the data.
    state.tMs = clampTime(state.tMs);

    if (state.playing || benchmark) {
      const previousTime = state.tMs;
      if (state.followNow && !benchmark) {
        const clock = liveClock(Date.now(), engine.coverage);
        state.tMs = clock.tMs;
        if (clock.available !== liveAvailable) {
          liveAvailable = clock.available;
          domDueAt = 0;
          dirty = true;
        }
      } else {
        const clock = advanceClock(state.tMs, dt, state.speed, engine.coverage);
        state.tMs = clock.tMs;
        if (clock.wrapped && !benchmark) {
          announce(t('Playback returned to the start of the data, {date}', { date: dateText(startMs) }));
          domDueAt = 0;
        }
      }
      dirty ||= state.tMs !== previousTime || benchmark;
      fpsFrames++;
      perf.frames++;
      if (perf.frames > 5) perf.worstFrameMs = Math.max(perf.worstFrameMs, Math.round(rawDt));
      if (now - fpsWindowStart >= 1000) {
        perf.fps = Math.round((fpsFrames * 1000) / (now - fpsWindowStart));
        fpsFrames = 0;
        fpsWindowStart = now;
      }
    } else {
      fpsFrames = 0;
      fpsWindowStart = now;
    }
    if (!dirty || skySize.width === 0 || skySize.height === 0) return;
    const workStart = performance.now();

    const activeRuler = displayedRuler();
    const highlightStep = reducedMotion ? 1 : dt / RULER_HIGHLIGHT_MS;
    let rulersMoving = false;
    for (const band of ['a', 'b'] as const) {
      for (const axis of ['azimuth', 'elevation'] as const) {
        const highlighted = activeRuler?.band === band && activeRuler.axis === axis;
        const previous = rulerHighlights[band][axis];
        const next = highlighted ? Math.min(1, previous + highlightStep) : Math.max(0, previous - highlightStep);
        rulerHighlights[band][axis] = next;
        rulersMoving ||= next !== Number(highlighted);
      }
    }

    const compare = state.compare;
    const split = sideBySide();
    if (zoomTransition && (now - zoomTransition.startedAt >= TYPED_ZOOM_MS || zoomTransition.to !== workspace.skyFovDeg)) {
      zoomTransition = null;
    }
    const skyA = engine.skyAt(state.site.id, state.tMs);
    const offsetMs = compare ? compareOffset(compare) : 0;
    const skyB = compare ? engine.skyAt(compare.site.id, scenarioBTime(compare)) : null;
    // High Sun (away from the poles the Sun and Earth climb to 60-90 degrees): reduce the vertical
    // enlargement toward true scale so the highest body still fits; the scale text says so.
    let scaleMoving = false;
    {
      const probe = skyFraming(split, now);
      const highest = Math.max(skyA.sun.elDeg, skyA.earth.elDeg, skyB ? skyB.sun.elDeg : -90, skyB ? skyB.earth.elDeg : -90);
      const target = lunarSurface ? 1 : Math.max(1, fitVerticalScale(effectiveExaggeration(), highest + 1.5, probe.height * 0.8, probe.width / probe.hFovDeg));
      const previous = state.verticalScale;
      state.verticalScale = reducedMotion || Math.abs(target - previous) < 0.004
        ? target : previous + (target - previous) * (1 - Math.exp(-dt / 260));
      scaleMoving = state.verticalScale !== target;
    }
    const framing = skyFraming(split, now);
    const { width: bandWidth, height } = framing;

    if (state.focus) {
      const { mode, transition } = state.focus;
      const progress = transition ? (now - transition.startedAt) / transition.duration : 1;
      let targetA: SkyAim;
      let targetB: SkyAim | undefined;
      if (mode === 'both') {
        const pairA = frameSkyPair(skyA, framing);
        const pairB = skyB && frameSkyPair(skyB, framing);
        const desired = Math.max(pairA.fovDeg, pairB ? pairB.fovDeg : 0);
        framing.hFovDeg = transition
          ? transition.fromFov * (desired / transition.fromFov) ** easeFocusProgress(progress)
          : desired;
        state.focus.autoFov = framing.hFovDeg;
        targetA = pairA.aim;
        targetB = pairB ? pairB.aim : undefined;
      } else {
        targetA = skyA[mode];
        targetB = skyB?.[mode];
      }
      state.aim = transition ? easeSkyAim(transition.fromA, targetA, progress) : targetA;
      if (targetB) {
        state.aimB = transition ? easeSkyAim(transition.fromB, targetB, progress) : targetB;
      }
      if (transition && progress >= 1) {
        state.focus.transition = undefined;
        domDueAt = 0;
      }
    }

    lunarSurface?.updateSites(state.site, compare?.site,
      settings.display.lunarLighting && settings.display.solarLightQuality === 'realistic');
    skyTechnical.toggleAttribute('hidden', !settings.display.technicalReadout && !settings.display.angularGrid);
    skyTechnicalText.a.toggleAttribute('hidden', !!compare && !settings.display.technicalReadout);
    skyTechnicalText.b.toggleAttribute('hidden', !compare || !settings.display.technicalReadout);
    skyTechnicalScale.toggleAttribute('hidden', !compare);
    skyCursor.hidden = !settings.display.cursorReadout;
    if (skyStage.classList.contains('is-side-by-side') !== split) {
      skyStage.classList.toggle('is-side-by-side', split);
      measureSkyCaptions();
    }
    if (!skyStage.inert) {
      const skyCtx = fitCanvas(skyCanvas, skySize.width, skySize.height);
      let pointer: SkyPointer | undefined;
      if (!skyCursor.hidden && skyPointer) {
        const { left, top } = skyCanvas.getBoundingClientRect();
        pointer = { x: skyPointer.x - left, y: skyPointer.y - top };
      }
      let cursorSample = drawBand(skyCtx, { left: 0, top: 0 }, state.site, skyA, aimSkyViewport(framing, state.aim), 'a', pointer);
      if (compare && skyB) {
        const second = { left: split ? bandWidth : 0, top: split ? 0 : height };
        const sampleB = drawBand(skyCtx, second, compare.site, skyB, aimSkyViewport(framing, state.aimB), 'b', pointer);
        cursorSample ??= sampleB;
        skyCtx.fillStyle = canvasInk(0.3);
        if (split) skyCtx.fillRect(Math.round(bandWidth) - 0.5, 0, 1, height);
        else skyCtx.fillRect(0, Math.round(height) - 0.5, bandWidth, 1);
      }
      if (!skyCursor.hidden) updateCursorDisplay(cursorSample);
    }
    if (workspace.isOpen('view') && compassSize > 0) {
      drawCompass(
        fitCanvas(compassCanvas, compassSize, compassSize), compassSize, state.site, skyA, state.aim.azDeg, framing.hFovDeg,
        compassElevationMax(Math.max(skyA.sun.elDeg, skyA.earth.elDeg)),
      );
    }

    // Timeline: lanes are drawn once per site/range/size, only the marker moves every frame.
    const windowsA = cache.get(state.site.id);
    const sunLabel = t('Sun');
    const earthLabel = t('Earth');
    const lanes: TimelineLane[] = compare
      ? [
          { label: `A ${sunLabel}`, color: theme.sun, labelColor: theme.sunLabel, windows: windowsA.sun, shiftMs: 0 },
          { label: `A ${earthLabel}`, color: theme.earth, labelColor: theme.earthLabel, windows: windowsA.earth, shiftMs: 0 },
          { label: `B ${sunLabel}`, color: theme.sun, labelColor: theme.sunLabel, windows: cache.get(compare.site.id).sun, shiftMs: -offsetMs },
          { label: `B ${earthLabel}`, color: theme.earth, labelColor: theme.earthLabel, windows: cache.get(compare.site.id).earth, shiftMs: -offsetMs },
        ]
      : [
          { label: sunLabel, color: theme.sun, labelColor: theme.sunLabel, windows: windowsA.sun, shiftMs: 0 },
          { label: earthLabel, color: theme.earth, labelColor: theme.earthLabel, windows: windowsA.earth, shiftMs: 0 },
        ];
    const range = ensureRange();
    const { width: tlW, height: tlH } = timelineSize;
    if (tlW > 0 && tlH > 0) {
      const key = `${state.site.id}|${compare ? `${compare.site.id}|${offsetMs}` : ''}|${range.startMs}|${range.spanMs}|${tlW}|${tlH}|${settings.display.theme}|${theme.fontScale}`;
      if (key !== timelineKey) {
        drawTimelineBase(fitCanvas(baseTimeline, tlW, tlH), tlW, tlH, lanes, range, engine.coverage, zone, state.range === '1');
        timelineKey = key;
      }
      const ctx = fitCanvas(timelineCanvas, tlW, tlH);
      ctx.clearRect(0, 0, tlW, tlH);
      ctx.drawImage(baseTimeline, 0, 0, tlW, tlH);
      // The mission window starts at the fixed landing, not at the marker.
      const mission = compare && {
        startMs: compare.landingMs,
        spanMs: state.mission === 'cycle' ? LUNAR_CYCLE_MS : zone.addDays(compare.landingMs, missionDays(state.mission)) - compare.landingMs,
      };
      drawTimelineMarker(ctx, state.tMs, range, tlW, tlH, lanes.length, mission || undefined);
    }

    // Site picker globe: only while it is open, and no more often than the text.
    let globeMoving = false;
    if (workspace.isOpen('sites') && globeSize > 0) {
      if (globeProgress < 1) {
        globeProgress = Math.min(1, globeProgress + dt / GLOBE_OPEN_MS);
        globeMoving = globeProgress < 1;
        drawGlobePanel();
      } else if (now >= globeDueAt) {
        drawGlobePanel();
        globeDueAt = now + 100;
      }
    }

    if (now >= domDueAt) {
      updateDom(skyA.sun, skyA.earth);
      domDueAt = now + 100;
    }
    if (switchStartedAt) {
      perf.lastSiteSwitchMs = Math.round(performance.now() - switchStartedAt);
      switchStartedAt = 0;
    }
    if (compareStartedAt) {
      perf.lastCompareOpenMs = Math.round(performance.now() - compareStartedAt);
      compareStartedAt = 0;
    }
    dirty = rulersMoving || globeMoving || zoomTransition !== null || state.focus?.transition !== undefined || scaleMoving;
    const work = performance.now() - workStart;
    perf.workFrames++;
    perf.avgWorkMs += (work - perf.avgWorkMs) / Math.min(perf.workFrames, 120);
    if (perf.workFrames > 5) perf.maxWorkMs = Math.max(perf.maxWorkMs, work);
  }

  // ----- Explorer / Planner: the "Why?" notes -----
  const whyToggle = el<HTMLButtonElement>('why-toggle');
  const whyNotes = el<HTMLElement>('why-notes');
  const whyList = el<HTMLElement>('why-notes-list');
  const whyDialog = el<HTMLDialogElement>('why-dialog');
  const whyDialogContent = el('why-dialog-content');
  const mobileExplorer = () => app.hasAttribute('data-mobile-workspace');
  function placeWhyNotes(): void {
    if (mobileExplorer()) {
      whyDialogContent.append(whyList);
      whyNotes.hidden = true;
      whyToggle.removeAttribute('aria-pressed');
      whyToggle.setAttribute('aria-haspopup', 'dialog');
      whyToggle.setAttribute('aria-controls', 'why-dialog');
      return;
    }
    if (whyDialog.open) whyDialog.close();
    whyNotes.append(whyList);
    const on = readWhyNotes(storage);
    whyToggle.removeAttribute('aria-haspopup');
    whyToggle.setAttribute('aria-controls', 'why-notes');
    whyToggle.setAttribute('aria-pressed', String(on));
    whyNotes.hidden = !on;
  }

  function renderWhyNotes(): void {
    placeWhyNotes();
    // Each note is a question that opens to its answer, so the notes never hide much of the sky.
    // Only the first one starts open; opened notes stay open across language changes.
    const opened = new Set([...whyList.querySelectorAll<HTMLDetailsElement>('details[open]')].map((d) => d.dataset.note));
    const firstRender = whyList.childElementCount === 0;
    whyList.replaceChildren(...WHY_NOTES.map((note, index) => {
      const card = document.createElement('details');
      card.className = 'why-note';
      card.dataset.note = note.key;
      card.name = 'explorer-notes';
      card.open = firstRender ? index === 0 : opened.has(note.key);
      const heading = document.createElement('summary');
      heading.textContent = t(note.title);
      const body = document.createElement('p');
      body.textContent = t(note.text);
      card.append(heading, body);
      return card;
    }));
  }
  whyToggle.addEventListener('click', () => {
    if (mobileExplorer()) {
      whyDialog.showModal();
      return;
    }
    const on = !readWhyNotes(storage);
    writeWhyNotes(storage, on);
    renderWhyNotes();
    announce(t(on ? 'Explorer mode: Why? notes shown' : 'Planner mode: Why? notes hidden'));
  });
  window.addEventListener('storage', (event) => {
    if (event.key === 'lunar-compass.why-notes') renderWhyNotes();
  });
  onLanguageChange(renderWhyNotes);
  renderWhyNotes();
  new MutationObserver(placeWhyNotes).observe(app, { attributes: true, attributeFilter: ['data-mobile-workspace'] });

  // ----- controls -----
  const resetDialog = el<HTMLDialogElement>('workspace-reset-dialog');
  el('workspace-reset').addEventListener('click', () => {
    resetDialog.returnValue = '';
    resetDialog.showModal();
  });
  resetDialog.addEventListener('close', () => {
    if (resetDialog.returnValue !== 'restore') return;
    workspace.reset();
    zoomTransition = null;
    viewTool.focus({ preventScroll: true });
    state.focus = null;
    state.aim = state.aimB = DEFAULT_SKY_AIM;
    state.exaggeration = EXAGGERATION;
    state.range = '30';
    state.rangeStartMs = startMs;
    state.mission = '14';
    if (state.compare) setCompare(null);
    setSite(defaultSite);
    announce(t('Workspace defaults restored'));
  });

  playButton.disabled = false;
  playButton.addEventListener('click', () => {
    if (state.followNow && state.playing) {
      state.tMs = liveClock(Date.now(), engine.coverage).tMs;
      state.followNow = false;
    }
    state.playing = !state.playing;
    announce(t(state.playing ? 'Playing' : 'Paused'));
    invalidate();
  });
  speedSelect.addEventListener('change', () => {
    state.speed = Number(speedSelect.value);
    if (state.followNow && state.speed !== REAL_TIME_SPEED) {
      state.tMs = liveClock(Date.now(), engine.coverage).tMs;
      state.followNow = false;
    }
    invalidate();
  });
  whenInput.addEventListener('change', () => {
    const wallTime = whenInput.value;
    const selectedTime = fromInputValue(wallTime, zone, state.tMs);
    if (selectedTime === null) return;
    if (selectedTime < startMs || selectedTime > endMs) announce(t('Data covers {start} to {end}. Moved to the nearest date.', {
      start: dateText(startMs), end: dateText(endMs),
    }));
    else if (toInputValue(selectedTime, wallTime.length > 16, zone) !== wallTime.slice(0, 19)) {
      announce(t('This local time is skipped. Moved forward to {date}.', { date: dateTimeText(selectedTime, true) }));
    }
    setTime(selectedTime);
    whenInput.value = toInputValue(state.tMs, true, zone);
  });
  featuredButton.addEventListener('click', () => {
    if (featuredSunrise === null) return;
    if (state.site.id !== FEATURED_SITE) setSite(resolveSite(FEATURED_SITE));
    if (state.followNow && !reducedMotion) state.speed = DAY;
    setTime(featuredStart, state.compare === null);
  });
  nowButton.addEventListener('click', () => {
    const clock = liveClock(Date.now(), engine.coverage);
    setTime(clock.tMs);
    state.followNow = true;
    state.speed = REAL_TIME_SPEED;
    announce(t('Showing now, {date}', { date: dateTimeText(state.tMs, true) }));
  });
  sunriseButton.addEventListener('click', () => {
    const rise = nextStart(cache.get(state.site.id).sun, state.tMs);
    if (rise === null) return;
    setTime(rise);
    announce(t('Next sunrise, {date}', { date: dateTimeText(rise) }));
  });
  scaleToggle.addEventListener('click', () => {
    state.exaggeration = state.exaggeration === 1 ? EXAGGERATION : 1;
    invalidate();
  });
  function setSkyFov(degrees: number): boolean {
    if (!workspace.setSkyFov(degrees)) return false;
    announce(t('Horizontal field of view: {degrees} degrees', { degrees }));
    return true;
  }

  function releasePairFocus(): void {
    if (state.focus?.mode !== 'both') return;
    const degrees = selectedSkyFov();
    state.focus = null;
    workspace.setSkyFov(degrees);
  }

  function commitSkyFov(input: HTMLInputElement, animate = true): void {
    if (input !== fovDraft) return;
    fovDraft = null;
    const previous = selectedSkyFov();
    const degrees = parseSkyFov(input.value, previous);
    const from = visibleSkyFov(performance.now());
    input.value = String(degrees);
    if (degrees === previous) return;
    releasePairFocus();
    if (setSkyFov(degrees)) {
      zoomTransition = animate && !reducedMotion ? { from, to: degrees, startedAt: performance.now() } : null;
    }
  }

  function endFovEdit({ trigger, input }: (typeof fovEditors)[number], restoreFocus: boolean): void {
    if (input.hidden) return;
    trigger.hidden = false;
    input.hidden = true;
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  for (const editor of fovEditors) {
    const { trigger, input } = editor;
    trigger.addEventListener('click', () => {
      input.value = String(selectedSkyFov());
      input.hidden = false;
      trigger.hidden = true;
      input.focus({ preventScroll: true });
    });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('beforeinput', (event) => {
      if (event.inputType === 'insertText' && /\D/.test(event.data ?? '')) event.preventDefault();
    });
    input.addEventListener('input', () => {
      fovDraft = input;
      if (/\D/.test(input.value)) input.value = String(parseSkyFov(input.value, selectedSkyFov()));
    });
    input.addEventListener('blur', () => {
      commitSkyFov(input);
      endFovEdit(editor, false);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      commitSkyFov(input);
      endFovEdit(editor, true);
    });
  }

  function zoomSky(direction: 'in' | 'out'): void {
    if (fovDraft) commitSkyFov(fovDraft, false);
    for (const editor of fovEditors) endFovEdit(editor, false);
    if (zoomTransition) {
      zoomTransition = null;
      dirty = true;
    }
    const current = selectedSkyFov();
    const next = stepSkyFov(current, direction);
    if (next !== current) {
      releasePairFocus();
      setSkyFov(next);
    }
  }
  for (const button of zoomButtons) {
    button.addEventListener('click', () => zoomSky(button.dataset.skyZoom === 'in' ? 'in' : 'out'));
  }
  // Accumulate small trackpad deltas into one step, while a mouse notch can zoom immediately.
  let wheelDistance = 0;
  let lastWheelAt = 0;
  let lastWheelRuler: RulerHit | null = null;
  skyStage.addEventListener('wheel', (event) => {
    const deltaMode = event.deltaMode;
    if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    const hit = event.target === skyCanvas ? rulerAt(event) : null;
    if (wheelRuler && !sameRuler(wheelRuler, hit)) {
      wheelRuler = null;
      updateRuler();
    }
    const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : deltaMode === WheelEvent.DOM_DELTA_PAGE ? 60 : 1;
    const distance = event.deltaY * unit;
    if (event.timeStamp - lastWheelAt > 180 || wheelDistance * distance < 0 || !sameRuler(lastWheelRuler, hit)) wheelDistance = 0;
    lastWheelAt = event.timeStamp;
    lastWheelRuler = hit;
    wheelDistance += distance;
    if (Math.abs(wheelDistance) < 50) return;
    if (hit) {
      const step = Math.min(5, visibleSkyFov(performance.now()) / 10) * -Math.sign(wheelDistance);
      wheelRuler = hit;
      updateRuler();
      aimFreely((aim) => hit.axis === 'azimuth'
        ? moveSkyAim(aim, step, 0)
        : moveSkyAim(aim, 0, step / state.verticalScale));
    } else {
      zoomSky(wheelDistance < 0 ? 'in' : 'out');
    }
    wheelDistance = 0;
  }, { passive: false });
  for (const button of focusButtons) {
    button.addEventListener('click', () => {
      const mode = button.dataset.focus as FocusMode;
      if (mode === state.focus?.mode) return;
      const now = performance.now();
      const fromFov = visibleSkyFov(now);
      if (mode === 'both') zoomTransition = null;
      else releasePairFocus();
      const sky = engine.skyAt(state.site.id, state.tMs);
      const framing = skyFraming(sideBySide(), now);
      const aimAt = (scene: SkyState) => mode === 'both' ? frameSkyPair(scene, framing).aim : scene[mode];
      const fromA = state.aim;
      const fromB = state.compare ? state.aimB : fromA;
      let duration = focusDurationMs(fromA, aimAt(sky));
      if (state.compare && !reducedMotion) {
        const skyB = engine.skyAt(state.compare.site.id, scenarioBTime(state.compare));
        duration = Math.max(duration, focusDurationMs(fromB, aimAt(skyB)));
      }
      state.focus = {
        mode,
        autoFov: mode === 'both' ? fromFov : undefined,
        transition: reducedMotion ? undefined : { startedAt: now, duration, fromA, fromB, fromFov },
      };
      invalidate();
    });
  }
  for (const select of rangeSelects) {
    select.addEventListener('change', () => {
      state.range = select.value as RangeChoice;
      centerRange();
      invalidate();
    });
  }

  /** Capture the landing without changing the playback state or the clock mode. */
  function landingNow(): number {
    return state.playing && state.followNow ? liveClock(Date.now(), engine.coverage).tMs : state.tMs;
  }
  setLandingButton.addEventListener('click', () => {
    if (!state.compare) return;
    state.compare.landingMs = state.tMs;
    announce(t('Landing set to {date}', { date: dateTimeText(state.tMs) }));
    timelineKey = '';
    invalidate();
  });

  compareToggle.addEventListener('click', () => {
    if (state.compare && !state.compare.sameSite) {
      setCompare(null);
      announce(t('Comparison closed'));
      return;
    }
    const rival = resolveSite(state.site.id === DEFAULT_RIVAL ? FEATURED_SITE : DEFAULT_RIVAL);
    setCompare({ site: rival, delay: null, sameSite: false, landingMs: state.compare?.landingMs ?? landingNow() });
    announce(t('Comparing {site} with {rival}', { site: state.site.name, rival: rival.name }));
  });
  closeComparison.addEventListener('click', () => {
    setCompare(null);
    compareToggle.focus();
    announce(t('Comparison closed'));
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-delay]')) {
    button.addEventListener('click', () => {
      const delay = button.dataset.delay as Delay;
      if (state.compare?.sameSite && state.compare.delay === delay) {
        setCompare(null);
        announce(t('Delay comparison closed'));
        return;
      }
      const landingMs = state.compare?.landingMs ?? landingNow();
      setCompare({ site: state.site, delay, sameSite: true, landingMs });
      announce(
        landingMs + delayOffset(landingMs, delay, zone) > endMs
          ? t('The delayed landing is past the end of the data, {date}', { date: dateText(endMs) })
          : t('Comparing {site} now and {delay} later', { site: state.site.name, delay: button.textContent!.trim().slice(1) }),
      );
    });
  }
  siteBSelect.addEventListener('change', () => {
    if (!state.compare) return;
    const site = resolveSite(siteBSelect.value);
    setCompare({ site, delay: state.compare.delay, sameSite: false, landingMs: state.compare.landingMs });
    announce(t('Scenario B is now {site}', { site: site.name }));
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mission]')) {
    button.addEventListener('click', () => {
      state.mission = button.dataset.mission as MissionLength;
      invalidate();
    });
  }

  // Look around: drag the sky, or use the arrow keys while it has focus.
  function aimFreely(move: (aim: SkyAim) => SkyAim): void {
    releasePairFocus();
    state.focus = null;
    state.aim = move(state.aim);
    state.aimB = move(state.aimB);
    invalidate();
  }

  skyCanvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const hit = rulerAt(event);
    skyDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, ruler: hit };
    wheelRuler = null;
    hoveredRuler = hit;
    updateRuler();
    skyCanvas.setPointerCapture(event.pointerId);
  });
  function trackSkyPointer(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    skyPointer = { x: event.clientX, y: event.clientY };
    if (settings.display.cursorReadout) dirty = true;
  }
  skyCanvas.addEventListener('pointerenter', trackSkyPointer);
  skyCanvas.addEventListener('pointermove', (event) => {
    trackSkyPointer(event);
    if (!skyDrag) {
      const hit = event.pointerType === 'mouse' ? rulerAt(event) : null;
      if (sameRuler(hit, hoveredRuler) && (!wheelRuler || sameRuler(hit, wheelRuler))) return;
      hoveredRuler = hit;
      if (!sameRuler(wheelRuler, hit)) wheelRuler = null;
      updateRuler();
      return;
    }
    if (skyDrag.pointerId !== event.pointerId) return;
    const dx = skyDrag.ruler?.axis === 'elevation' ? 0 : event.clientX - skyDrag.x;
    const dy = skyDrag.ruler?.axis === 'azimuth' ? 0 : event.clientY - skyDrag.y;
    if (!dx && !dy) return;
    if (Math.hypot(dx, dy) < 2 && state.focus) return;
    const framing = skyFraming();
    if (framing.width <= 0) return;
    aimFreely((aim) => dragSkyAim(aim, dx, dy, framing));
    skyDrag.x = event.clientX;
    skyDrag.y = event.clientY;
  });
  skyCanvas.addEventListener('pointerleave', () => {
    skyPointer = undefined;
    hoveredRuler = wheelRuler = null;
    updateRuler();
  });
  const endDrag = (event: PointerEvent) => {
    if (skyDrag?.pointerId !== event.pointerId) return;
    skyDrag = null;
    hoveredRuler = event.type === 'pointerup' && event.pointerType === 'mouse' ? rulerAt(event) : null;
    updateRuler();
  };
  skyCanvas.addEventListener('pointerup', endDrag);
  skyCanvas.addEventListener('pointercancel', endDrag);
  skyCanvas.addEventListener('lostpointercapture', endDrag);
  skyCanvas.addEventListener('keydown', (event) => {
    const step = Math.min(5, visibleSkyFov(performance.now()) / 10);
    const elevationStep = step / state.verticalScale;
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0],
      ArrowUp: [0, elevationStep], ArrowDown: [0, -elevationStep],
    };
    const delta = steps[event.key];
    if (!delta) return;
    event.preventDefault();
    aimFreely((aim) => moveSkyAim(aim, ...delta));
  });

  // Scrub by elapsed hours, civil days, or a lunar cycle.
  let scrubbing = false;
  const scrubTo = (clientX: number) => {
    const box = timelineCanvas.getBoundingClientRect();
    setTime(xToTime(clientX - box.left, ensureRange(), box.width));
  };
  timelineCanvas.addEventListener('pointerdown', (event) => {
    scrubbing = true;
    timelineCanvas.setPointerCapture(event.pointerId);
    scrubTo(event.clientX);
  });
  timelineCanvas.addEventListener('pointermove', (event) => {
    if (scrubbing) scrubTo(event.clientX);
  });
  const endScrub = () => {
    scrubbing = false;
  };
  timelineCanvas.addEventListener('pointerup', endScrub);
  timelineCanvas.addEventListener('pointercancel', endScrub);
  timelineCanvas.addEventListener('keydown', (event) => {
    const shiftDay = (direction: number) => event.shiftKey ? zone.addDays(state.tMs, direction) : state.tMs + direction * HOUR;
    const destinations: Record<string, () => number> = {
      ArrowLeft: () => shiftDay(-1),
      ArrowRight: () => shiftDay(1),
      PageDown: () => state.tMs - LUNAR_CYCLE_MS,
      PageUp: () => state.tMs + LUNAR_CYCLE_MS,
      Home: () => startMs,
      End: () => endMs,
    };
    const destination = destinations[event.key];
    if (!destination) return;
    event.preventDefault();
    setTime(destination());
  });

  function updateTimeZoneLabels(): void {
    const name = timeZoneName(zone.id);
    el('when-label').textContent = t('Date and time ({zone})', { zone: name });
    whenInput.min = toInputValue(startMs, true, zone);
    whenInput.max = toInputValue(endMs, true, zone);
    el('about-time-zone').textContent = t('The reference time zone is {zone}.', { zone: name });
    el('about-coverage').textContent = t('Data covers {start} to {end}', { start: dateTimeText(startMs), end: dateTimeText(endMs) });
  }
  updateTimeZoneLabels();
  const savedCustomPoint = readCustomPoint(storage);
  if (savedCustomPoint) {
    // Restore the point to the picker and comparison options while starting at the first catalog site.
    setCustomPoint(savedCustomPoint.latDeg, savedCustomPoint.lonDeg, { select: false });
  }
  onLanguageChange(() => {
    updateTimeZoneLabels();
    const custom = registry.resolve(CUSTOM_SITE_ID);
    if (custom) installCustomSite(makeCustomSite(custom.latDeg, custom.lonDeg, customTerrain));
    else renderSites();
    timelineKey = '';
    pickedNote = '';
    invalidate();
  });
  document.fonts?.ready.then(() => {
    timelineKey = '';
    invalidate();
  });

  // Prepare the other sites in small pieces while the page is idle, so switching is instant.
  const pending: Array<[string, Body]> = registry
    .all()
    .filter((s) => s.id !== state.site.id && s.kind !== 'custom' && !cache.has(s.id))
    .flatMap((s) => [
      [s.id, 'sun'],
      [s.id, 'earth'],
    ] as Array<[string, Body]>);
  const warmNext = () => {
    const next = pending.shift();
    if (!next) return;
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    const work = () => {
      cache.prepare(next[0], next[1]);
      setTimeout(warmNext, 350);
    };
    if (idle) idle(work, { timeout: 2000 });
    else work();
  };
  setTimeout(warmNext, 2500);

  // Debug hooks for measuring without depending on the browser's frame pacing
  // (a hidden or background tab is throttled to very few frames per second).
  Object.assign(perf, {
    step: () => frame(performance.now()),
    pickPoint,
    setCustomPoint,
    // Draws `frames` animation frames and times each one. It yields to the browser between
    // frames, as real animation does; drawing hundreds of frames in one go makes the canvas
    // backend stall on its own queue and reports pauses that never happen in use.
    benchmark: async (frames = 600) => {
      const startedAt = state.tMs;
      const realLastFrame = lastFrame;
      let total = 0;
      let worst = 0;
      for (let i = 0; i < frames; i++) {
        const t0 = performance.now();
        frame(lastFrame + 1000 / 60, true);
        const ms = performance.now() - t0;
        total += ms;
        if (i > 5) worst = Math.max(worst, ms);
        await new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve();
          channel.port2.postMessage(0);
        });
      }
      state.tMs = startedAt;
      lastFrame = realLastFrame;
      invalidate();
      return { frames, avgMsPerFrame: +(total / frames).toFixed(2), worstMsPerFrame: +worst.toFixed(2) };
    },
  });

  frame(performance.now());
  return () => {
    mountTour(app);
    syncEarthPortrait(settings.display.earthPortrait);
    syncLunarSurface(settings.display.lunarSurface);
    requestAnimationFrame(loop);
  };
}

const STARTUP_KEY = 'lunar-compass.startup-complete';
const MIN_STARTUP_MS = 2000;

async function boot(): Promise<void> {
  const app = el('app');
  const splash = el('app-loading');
  const pageReady = document.readyState === 'complete'
    ? Promise.resolve() : new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }));
  try {
    initializeLanguage();
    restoreAppearance();
    const [data] = await Promise.all([
      loadAppData(),
      pageReady,
      document.fonts.load('400 13px "Sora Variable"', 'Lunar Compass — Início da missão'),
    ]);
    if (document.documentElement.hasAttribute('data-startup-error')) throw new Error('A required page asset failed to load');
    const activate = start(data);
    await document.fonts.ready;

    let completedBefore = false;
    try {
      completedBefore = localStorage.getItem(STARTUP_KEY) === 'true';
    } catch {
      // A browser with storage disabled uses the first-visit behavior.
    }
    if (!completedBefore || downloadedAppData()) {
      const started = performance.getEntriesByName('lunar-compass-startup', 'mark')[0]?.startTime ?? 0;
      const remaining = MIN_STARTUP_MS - (performance.now() - started);
      if (remaining > 0) await new Promise<void>((resolve) => setTimeout(resolve, remaining));
    }

    app.inert = false;
    app.removeAttribute('aria-busy');
    splash.hidden = true;
    activate();
    try {
      localStorage.setItem(STARTUP_KEY, 'true');
    } catch {
      // The application can still run without persistent storage.
    }
  } catch (error) {
    console.error(error);
    app.inert = true;
    app.setAttribute('aria-busy', 'true');
    splash.hidden = false;
    document.documentElement.setAttribute('data-startup-error', '');
  }
}

void boot();
