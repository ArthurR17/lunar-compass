// Lunar Compass — main screen: the sky window, countdowns, timeline, site picker with globe,
// side-by-side comparison of two scenarios and "delay mission".
import '@fontsource-variable/sora';
import './styles.css';
import { LUNAR_CYCLE_MS, type Body, type BodyState, type Countdown, type SiteData, type SkyState } from './engine/index';
import { loadAppData, type AppData } from './app/loadData';
import { createWindowCache, findFeaturedMoment, nextStart } from './app/windowCache';
import { advanceClock, frameDelta } from './app/clock';
import { chooseLookAz, easeAngle, pixelsPerDegree, wrapDeg180 } from './app/projection';
import { formatCountdown, formatUtc, formatUtcDate, fromInputValue, toInputValue } from './app/format';
import { coordinateLabel } from './app/siteLabels';
import {
  createSiteRegistry,
  decodeLink,
  DELAY_MS,
  diffRows,
  encodeLink,
  headline,
  missionDays,
  summarizeFromWindows,
  type Delay,
  type MissionLength,
} from './app/scenarios';
import { globeViewAt, nearestSite, projectGlobe, unprojectGlobe } from './app/globe';
import { drawSky } from './ui/skyCanvas';
import { drawCompass } from './ui/compassCanvas';
import { drawGlobe } from './ui/globeCanvas';
import { drawTimelineBase, drawTimelineMarker, timelineHeight, xToTime, type TimelineLane, type TimelineRange } from './ui/timelineCanvas';
import { cardinal, theme } from './ui/theme';

const DEFAULT_SITE = 'im2-mons-mouton';
/** Opened as scenario B by "Compare sites" (about 25 km from the default site). */
const DEFAULT_RIVAL = 'nobile-rim-1';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The featured opening starts this long before the sunrise, so the Sun is seen coming out. */
const FEATURED_LEAD_MS = 12 * HOUR;
const EXAGGERATION = 3;
/** Two stacked skies are half as tall, so the enlargement is capped while comparing. */
const COMPARE_EXAGGERATION = 2;
const COMPASS_SIZE = 148;
const GLOBE_SIZE = 276;
const GLOBE_OPEN_MS = 1600;
/** A click on the globe selects a site when it lands within this many degrees of it. */
const PICK_TOLERANCE_DEG = 0.6;

type LookMode = 'auto' | 'sun' | 'earth' | 'manual';
type RangeChoice = '30' | '90' | 'all';
interface CompareState {
  site: SiteData;
  /** Scenario B lands this long after scenario A. */
  offsetMs: number;
  /** True for "delay mission": B is always the same site as A. */
  sameSite: boolean;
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

const wrap360 = (deg: number) => ((deg % 360) + 360) % 360;
const hoursText = (h: number) => `${Math.round(h)} h`;
const deltaText = (h: number) => {
  const r = Math.round(h);
  return r === 0 ? '0 h' : `${r > 0 ? '+' : '−'}${Math.abs(r)} h`;
};

function start({ engine, subSolarPoint }: AppData): void {
  const cache = createWindowCache(engine);
  // The one place sites are looked up. A custom point added to the registry later behaves like any other site.
  const registry = createSiteRegistry(engine.sites);
  const resolveSite = (id: string): SiteData => {
    const site = registry.resolve(id);
    if (!site) throw new Error(`Unknown site "${id}"`);
    return site;
  };
  const { startMs, endMs } = engine.coverage;
  const clampTime = (t: number) => Math.min(endMs, Math.max(startMs, t));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const overlayLayout = window.matchMedia('(min-width: 1021px)');

  const featuredSunrise = findFeaturedMoment(cache.get(DEFAULT_SITE), startMs);
  const featuredStart = featuredSunrise === null ? startMs : clampTime(featuredSunrise - FEATURED_LEAD_MS);

  const state = {
    site: resolveSite(DEFAULT_SITE),
    // With reduced motion nothing plays by itself, so open after the sunrise with both bodies up.
    tMs: reducedMotion && featuredSunrise !== null ? clampTime(featuredSunrise + 6 * HOUR) : featuredStart,
    playing: !reducedMotion,
    speed: DAY, // simulated milliseconds per real second
    lookMode: 'auto' as LookMode,
    lookAz: 0,
    lookAzB: 0,
    exaggeration: EXAGGERATION,
    range: '30' as RangeChoice,
    rangeStartMs: startMs,
    featured: featuredSunrise !== null,
    compare: null as CompareState | null,
    mission: '14' as MissionLength,
  };

  // A link can carry a scenario or a comparison, e.g. ?site=haworth&t=2027-03-01T12:00&vs=nobile-rim-1&dt=0&days=14
  const link = decodeLink(location.search, registry);
  if (link.site) {
    state.site = link.site;
    state.featured = false;
  }
  if (link.tMs !== null) {
    state.tMs = clampTime(link.tMs);
    state.playing = false;
    state.featured = false;
  }
  if (link.compare) {
    state.compare = { ...link.compare, sameSite: link.compare.site.id === state.site.id && link.compare.offsetMs !== 0 };
    state.mission = link.mission;
    state.featured = false;
  }
  let urlTimer = 0;
  const syncUrl = () => {
    window.clearTimeout(urlTimer);
    urlTimer = window.setTimeout(() => {
      history.replaceState(null, '', `?${encodeLink({ site: state.site, tMs: state.tMs, compare: state.compare, mission: state.mission })}`);
    }, 300);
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
  const skyCanvas = el<HTMLCanvasElement>('sky');
  const compassCanvas = el<HTMLCanvasElement>('compass');
  const timelineCanvas = el<HTMLCanvasElement>('timeline');
  const globeCanvas = el<HTMLCanvasElement>('globe');
  const globePins = el<HTMLElement>('globe-pins');
  const globeNote = el<HTMLElement>('globe-note');
  const dock = el<HTMLElement>('dock');
  const rail = document.querySelector<HTMLElement>('.rail')!;
  const brand = document.querySelector<HTMLElement>('.brand')!;
  const sitesDetails = el<HTMLDetailsElement>('sites-details');
  const siteList = el<HTMLElement>('site-list');
  const playButton = el<HTMLButtonElement>('play');
  const speedSelect = el<HTMLSelectElement>('speed');
  const whenInput = el<HTMLInputElement>('when');
  const sunriseButton = el<HTMLButtonElement>('go-sunrise');
  const nowButton = el<HTMLButtonElement>('go-now');
  const featuredButton = el<HTMLButtonElement>('go-featured');
  const scaleToggle = el<HTMLButtonElement>('scale-toggle');
  const compareToggle = el<HTMLButtonElement>('compare-toggle');
  const comparePanel = el<HTMLElement>('compare');
  const compareBody = el<HTMLElement>('cmp-body');
  const siteBSelect = el<HTMLSelectElement>('site-b');
  const bandA = el<HTMLElement>('band-a');
  const bandB = el<HTMLElement>('band-b');
  const status = el<HTMLElement>('status');
  const text = {
    siteTitle: el('site-title'),
    siteKind: el('site-kind'),
    featured: el('featured'),
    clock: el('clock'),
    scale: el('scale-text'),
    sunLabel: el('c-sun-label'),
    sunValue: el('c-sun-value'),
    sunNote: el('c-sun-note'),
    earthLabel: el('c-earth-label'),
    earthValue: el('c-earth-value'),
    earthNote: el('c-earth-note'),
    cmpHeadline: el('cmp-headline'),
    cmpNote: el('cmp-note'),
  };
  const baseTimeline = document.createElement('canvas');

  let dirty = true;
  let snapLook = true;
  let domDueAt = 0;
  let timelineKey = '';
  let timelineLanes = 0;
  let switchStartedAt = 0;
  let compareStartedAt = 0;
  let skySize = { width: 0, height: 0 };
  let timelineSize = { width: 0, height: 0 };
  let dockHeight = 0;
  let skyTop = 0;
  let globeProgress = 1;
  let globeDueAt = 0;
  let pickedNote = '';
  const invalidate = () => {
    dirty = true;
    domDueAt = 0;
    globeDueAt = 0;
  };
  const announce = (message: string) => {
    status.textContent = message;
  };
  const closePicker = () => {
    sitesDetails.open = false;
  };

  // ----- site list, globe pins, site B menu -----
  const pins = new Map<string, HTMLButtonElement>();
  for (const site of registry.all()) {
    const label = document.createElement('label');
    label.className = 'site-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'site';
    input.value = site.id;
    input.checked = site.id === state.site.id;
    input.addEventListener('change', () => setSite(site));
    // Clicking the already-selected site still closes the picker.
    input.addEventListener('click', closePicker);
    const name = document.createElement('span');
    name.className = 'site-name';
    name.textContent = site.name;
    const meta = document.createElement('span');
    meta.className = 'site-meta';
    meta.textContent = `${Math.abs(site.latDeg).toFixed(2)}° S, ${site.lonDeg.toFixed(2)}° E. ${coordinateLabel(site)}`;
    label.append(input, name, meta);
    siteList.append(label);

    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'pin';
    pin.title = site.name;
    pin.setAttribute('aria-label', `Select ${site.name}`);
    pin.addEventListener('click', () => {
      setSite(site);
      closePicker();
    });
    // Hovering or focusing a pin names it in the note beside the globe.
    const describe = () => {
      pickedNote = `${site.name}: ${Math.abs(site.latDeg).toFixed(2)}° S, ${site.lonDeg.toFixed(2)}° E. ${coordinateLabel(site)}.`;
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
  sitesDetails.open = false;

  function setSite(site: SiteData): void {
    switchStartedAt = performance.now();
    const built = !cache.has(site.id);
    state.site = site;
    cache.get(site.id);
    if (built) perf.cacheBuildMs[site.id] = Math.round(performance.now() - switchStartedAt);
    if (state.compare?.sameSite) state.compare.site = site;
    state.featured = false;
    pickedNote = '';
    snapLook = state.lookMode !== 'manual';
    timelineKey = '';
    for (const input of siteList.querySelectorAll<HTMLInputElement>('input')) input.checked = input.value === site.id;
    announce(`Showing ${site.name}`);
    syncUrl();
    invalidate();
  }

  function setTime(tMs: number, options: { keepPlaying?: boolean; featured?: boolean } = {}): void {
    state.tMs = clampTime(tMs);
    if (!options.keepPlaying) state.playing = false;
    state.featured = options.featured ?? false;
    syncUrl();
    invalidate();
  }

  /** The globe reports the latitude and longitude under a click; for now only listed sites react. */
  function pickPoint(latDeg: number, lonDeg: number): void {
    const site = nearestSite(registry.all(), latDeg, lonDeg, PICK_TOLERANCE_DEG);
    if (site) {
      setSite(site);
      closePicker();
      return;
    }
    pickedNote = `${Math.abs(latDeg).toFixed(2)}° ${latDeg < 0 ? 'S' : 'N'}, ${lonDeg.toFixed(2)}° E: no listed site at this point.`;
    invalidate();
  }

  // ----- comparison -----
  function setCompare(next: CompareState | null): void {
    compareStartedAt = performance.now();
    state.compare = next;
    if (next) {
      const built = !cache.has(next.site.id);
      cache.get(next.site.id);
      if (built) perf.cacheBuildMs[next.site.id] = Math.round(performance.now() - compareStartedAt);
      state.featured = false;
    }
    snapLook = state.lookMode !== 'manual';
    timelineKey = '';
    syncUrl();
    invalidate();
  }
  const scenarioBTime = () => Math.min(endMs, state.tMs + (state.compare?.offsetMs ?? 0));
  const effectiveExaggeration = () => (state.compare ? Math.min(state.exaggeration, COMPARE_EXAGGERATION) : state.exaggeration);
  const offsetPhrase = (offsetMs: number) => {
    if (offsetMs === 0) return 'same landing time as A';
    if (offsetMs === DELAY_MS.day) return '1 day after A';
    if (offsetMs === DELAY_MS.week) return '1 week after A';
    if (offsetMs === DELAY_MS.lunarCycle) return '1 lunar cycle after A';
    return `${(offsetMs / DAY).toFixed(1)} days after A`;
  };

  function bandLabel(node: HTMLElement, letter: string, title: string, detail: string): void {
    if (node.childElementCount === 0) {
      const badge = document.createElement('span');
      badge.className = 'band-letter';
      const name = document.createElement('span');
      const small = document.createElement('small');
      node.append(badge, name, small);
    }
    const [badge, name, small] = Array.from(node.children) as HTMLElement[];
    setText(badge, letter);
    setText(name, title);
    setText(small, detail);
  }

  const compareCells = new Map<string, { a: HTMLElement; b: HTMLElement; d: HTMLElement }>();
  function compareRow(key: string, label: string) {
    let cells = compareCells.get(key);
    if (!cells) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = label;
      cells = { a: document.createElement('td'), b: document.createElement('td'), d: document.createElement('td') };
      tr.append(th, cells.a, cells.b, cells.d);
      compareBody.append(tr);
      compareCells.set(key, cells);
    }
    return cells;
  }

  function updateCompareDom(): void {
    const compare = state.compare;
    app.classList.toggle('is-comparing', compare !== null);
    comparePanel.hidden = compare === null;
    bandA.hidden = compare === null;
    bandB.hidden = compare === null;
    compareToggle.setAttribute('aria-pressed', String(compare !== null && !compare.sameSite));
    setText(compareToggle, compare !== null && !compare.sameSite ? 'Close comparison' : 'Compare sites');
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-delay]')) {
      const active = compare !== null && compare.sameSite && compare.offsetMs === DELAY_MS[button.dataset.delay as Delay];
      button.setAttribute('aria-pressed', String(active));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mission]')) {
      button.setAttribute('aria-pressed', String(button.dataset.mission === state.mission));
    }
    if (!compare) return;

    if (document.activeElement !== siteBSelect) siteBSelect.value = compare.site.id;
    const tB = scenarioBTime();
    const days = missionDays(state.mission);
    const a = summarizeFromWindows(cache.get(state.site.id), state.tMs, days, endMs);
    const b = summarizeFromWindows(cache.get(compare.site.id), tB, days, endMs);
    const rows = diffRows(a, b);
    setText(text.cmpHeadline, headline(rows, state.mission));
    for (const row of rows) {
      const cells = compareRow(row.key, row.label);
      setText(cells.a, hoursText(row.a));
      setText(cells.b, hoursText(row.b));
      setText(cells.d, deltaText(row.delta));
      cells.a.classList.toggle('is-better', row.better === 'a');
      cells.b.classList.toggle('is-better', row.better === 'b');
      cells.d.classList.toggle('is-gain', row.better === 'b');
      cells.d.classList.toggle('is-loss', row.better === 'a');
    }
    const pastEnd = state.tMs + compare.offsetMs > endMs;
    const dataEnd = formatUtcDate(endMs);
    let note = `Hours counted from each landing time over ${state.mission === 'cycle' ? 'one lunar cycle' : `${state.mission} days`}. The better value is underlined.`;
    if (pastEnd) note += ` B would land after the data ends, so it is held at ${dataEnd}.`;
    else if (a.truncated || b.truncated) note += ` The data ends on ${dataEnd}, so ${a.truncated && b.truncated ? 'both windows are' : a.truncated ? "A's window is" : "B's window is"} cut short.`;
    setText(text.cmpNote, note);

    bandLabel(bandA, 'A', state.site.name, `Landing ${formatUtc(state.tMs)}`);
    bandLabel(bandB, 'B', compare.site.name, `Landing ${formatUtc(tB)}, ${offsetPhrase(compare.offsetMs)}`);
    const bandHeight = (skySize.height - dockHeight) / 2;
    bandA.style.top = '16px';
    bandB.style.top = `${Math.round(bandHeight + 12)}px`;
  }

  // ----- layout -----
  function measure(): void {
    const skyBox = skyCanvas.getBoundingClientRect();
    skySize = { width: skyBox.width, height: skyBox.height };
    const tlBox = timelineCanvas.getBoundingClientRect();
    timelineSize = { width: tlBox.width, height: tlBox.height };
    dockHeight = overlayLayout.matches ? dock.getBoundingClientRect().height : 0;
    // Keep the elevation ruler and the band label clear of the title block in the top-left corner.
    const titleBlock = (overlayLayout.matches ? rail : brand).getBoundingClientRect();
    skyTop = titleBlock.bottom - skyBox.top + 10;
    app.style.setProperty('--dock-h', `${Math.round(dockHeight)}px`);
    timelineKey = '';
    invalidate();
  }
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(skyCanvas);
  resizeObserver.observe(dock);
  resizeObserver.observe(timelineCanvas);
  resizeObserver.observe(rail);
  resizeObserver.observe(brand);
  overlayLayout.addEventListener('change', measure);
  measure();

  const horizontalFov = () => (skySize.width >= 1000 ? 140 : skySize.width >= 600 ? 120 : 96);

  // ----- timeline range -----
  function rangeSpan(): number {
    return state.range === 'all' ? endMs - startMs : Number(state.range) * DAY;
  }
  function ensureRange(): TimelineRange {
    const spanMs = rangeSpan();
    if (state.range === 'all') state.rangeStartMs = startMs;
    else if (state.tMs < state.rangeStartMs || state.tMs > state.rangeStartMs + spanMs) {
      state.rangeStartMs = Math.min(Math.max(state.tMs - spanMs * 0.08, startMs), endMs - spanMs);
    }
    return { startMs: state.rangeStartMs, spanMs };
  }

  // ----- text -----
  const untilText = (body: Body, c: Countdown, b: BodyState) => {
    const isSun = body === 'sun';
    const name = isSun ? 'Sun' : 'Earth';
    const setWord = isSun ? 'Sunset' : 'Earthset';
    const riseWord = isSun ? 'Sunrise' : 'Earthrise';
    const dataEnd = formatUtcDate(endMs);
    if (c.visible) {
      const share = Math.round(b.visibleFraction * 100);
      const note = share >= 100 ? `${name} fully clear of the terrain` : `${share}% of the ${name}'s disc clear of the terrain`;
      return c.msUntilSet === null
        ? { label: `${setWord}`, value: `None before ${dataEnd}`, note: `${note}. It stays up past the end of the data.`, quiet: true }
        : { label: `${setWord} in`, value: formatCountdown(c.msUntilSet), note, quiet: false };
    }
    const note = `${name} is behind the terrain`;
    return c.msUntilRise === null
      ? { label: `${riseWord}`, value: `None before ${dataEnd}`, note: `${note} until the data ends.`, quiet: true }
      : { label: `${riseWord} in`, value: formatCountdown(c.msUntilRise), note, quiet: false };
  };

  function setText(node: HTMLElement, value: string): void {
    if (node.textContent !== value) node.textContent = value;
  }

  function updateDom(sun: BodyState, earth: BodyState): void {
    const site = state.site;
    setText(text.siteTitle, site.name);
    setText(text.siteKind, `${coordinateLabel(site)}. ${site.program ?? ''}`);
    setText(text.clock, formatUtc(state.tMs));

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
      setText(el(`r-${key}-el`), `${b.elDeg.toFixed(2)}°`);
      setText(el(`r-${key}-az`), `${b.azDeg.toFixed(0)}° ${cardinal(b.azDeg)}`);
      setText(el(`r-${key}-hz`), `${b.horizonDeg.toFixed(2)}°`);
      setText(el(`r-${key}-fr`), `${Math.round(b.visibleFraction * 100)}%`);
    }

    if (document.activeElement !== whenInput) whenInput.value = toInputValue(state.tMs);
    setText(playButton, state.playing ? 'Pause' : 'Play');
    playButton.disabled = !state.playing && state.tMs >= endMs;

    sunriseButton.disabled = nextStart(cache.get(site.id).sun, state.tMs) === null;
    nowButton.disabled = Date.now() < startMs || Date.now() > endMs;
    featuredButton.disabled = featuredSunrise === null;

    text.featured.hidden = !state.featured;
    if (state.featured && featuredSunrise !== null) {
      setText(text.featured, `Featured moment: sunrise at the IM-2 site, ${formatUtcDate(featuredSunrise)}`);
    }

    const shown = effectiveExaggeration();
    setText(
      text.scale,
      shown !== 1
        ? `Disc sizes and terrain heights are drawn ${shown}× larger. Directions and rise and set times are exact.`
        : 'True scale: the Sun is about half a degree wide, the Earth about two.',
    );
    setText(scaleToggle, state.exaggeration !== 1 ? 'Show true scale' : `Enlarge ${state.compare ? COMPARE_EXAGGERATION : EXAGGERATION}×`);

    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-look]')) {
      button.setAttribute('aria-pressed', String(button.dataset.look === state.lookMode));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-range]')) {
      button.setAttribute('aria-pressed', String(button.dataset.range === state.range));
    }

    timelineCanvas.setAttribute('aria-valuemin', String(startMs));
    timelineCanvas.setAttribute('aria-valuemax', String(endMs));
    timelineCanvas.setAttribute('aria-valuenow', String(Math.round(state.tMs)));
    timelineCanvas.setAttribute('aria-valuetext', formatUtc(state.tMs));

    updateCompareDom();
  }

  // ----- globe -----
  function drawGlobePanel(): void {
    const view = globeViewAt(globeProgress, GLOBE_SIZE);
    drawGlobe(globeCanvas, GLOBE_SIZE, view, subSolarPoint(state.tMs), globeProgress);
    const panelRadius = GLOBE_SIZE / 2 - 6;
    for (const site of registry.all()) {
      const pin = pins.get(site.id);
      if (!pin) continue;
      const p = projectGlobe(site.latDeg, site.lonDeg, view);
      const inside = p.visible && (p.x - GLOBE_SIZE / 2) ** 2 + (p.y - GLOBE_SIZE / 2) ** 2 <= panelRadius ** 2;
      pin.hidden = !inside;
      pin.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      pin.classList.toggle('is-a', site.id === state.site.id);
      pin.classList.toggle('is-b', state.compare !== null && site.id === state.compare.site.id && site.id !== state.site.id);
    }
    setText(
      globeNote,
      pickedNote || 'Lit side at the time shown, without terrain shadows. The side facing the Earth is up. Amber is the selected site.',
    );
  }

  sitesDetails.addEventListener('toggle', () => {
    if (sitesDetails.open) {
      globeProgress = reducedMotion ? 1 : 0;
      pickedNote = '';
    }
    invalidate();
  });
  globeCanvas.addEventListener('click', (event) => {
    if (globeProgress < 1) return;
    const box = globeCanvas.getBoundingClientRect();
    const point = unprojectGlobe(event.clientX - box.left, event.clientY - box.top, globeViewAt(1, GLOBE_SIZE));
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

  const lookTarget = (sky: SkyState, fov: number) =>
    state.lookMode === 'sun' ? sky.sun.azDeg : state.lookMode === 'earth' ? sky.earth.azDeg : chooseLookAz(sky.sun.azDeg, sky.earth.azDeg, fov, 22);

  function drawBand(
    ctx: CanvasRenderingContext2D,
    top: number,
    height: number,
    site: SiteData,
    sky: SkyState,
    lookAzDeg: number,
    safeTop: number,
    safeBottom: number,
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, skySize.width, height);
    ctx.clip();
    ctx.translate(0, top);
    drawSky(ctx, {
      view: {
        width: skySize.width,
        height,
        lookAzDeg,
        hFovDeg: horizontalFov(),
        horizonY: (height - safeBottom) * (state.compare ? 0.72 : 0.76),
        exaggeration: effectiveExaggeration(),
      },
      site,
      sky,
      safe: { left: 0, right: 0, top: safeTop, bottom: safeBottom },
    });
    ctx.restore();
  }

  function frame(now: number): void {
    const dt = frameDelta(now, lastFrame);
    const rawDt = now - lastFrame;
    lastFrame = Math.max(lastFrame, now);
    // Whatever happened before, never ask the engine for a time outside the data.
    state.tMs = clampTime(state.tMs);

    if (state.playing) {
      const clock = advanceClock(state.tMs, dt, state.speed, engine.coverage);
      state.tMs = clock.tMs;
      if (clock.ended) {
        state.playing = false;
        announce(`Reached the end of the data, ${formatUtcDate(endMs)}`);
        domDueAt = 0;
      }
      dirty = true;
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
    if (!dirty || skySize.width === 0) return;
    const workStart = performance.now();

    const compare = state.compare;
    const fov = horizontalFov();
    const skyA = engine.skyAt(state.site.id, state.tMs);
    const skyB = compare ? engine.skyAt(compare.site.id, scenarioBTime()) : null;

    // Where each window faces.
    let settling = false;
    if (state.lookMode !== 'manual') {
      const ease = 1 - Math.exp(-dt / 320);
      const targetA = lookTarget(skyA, fov);
      const targetB = skyB ? lookTarget(skyB, fov) : targetA;
      if (snapLook || reducedMotion) {
        state.lookAz = targetA;
        state.lookAzB = targetB;
      } else {
        state.lookAz = easeAngle(state.lookAz, targetA, ease);
        state.lookAzB = easeAngle(state.lookAzB, targetB, ease);
        settling = Math.abs(wrapDeg180(targetA - state.lookAz)) > 0.05 || Math.abs(wrapDeg180(targetB - state.lookAzB)) > 0.05;
      }
    } else {
      state.lookAzB = state.lookAz;
    }
    snapLook = false;

    const skyCtx = fitCanvas(skyCanvas, skySize.width, skySize.height);
    if (compare && skyB) {
      const bandHeight = (skySize.height - dockHeight) / 2;
      skyCtx.fillStyle = theme.terrainBottom;
      skyCtx.fillRect(0, 0, skySize.width, skySize.height);
      drawBand(skyCtx, 0, bandHeight, state.site, skyA, state.lookAz, skyTop, 0);
      drawBand(skyCtx, bandHeight, bandHeight, compare.site, skyB, state.lookAzB, 8, 0);
      skyCtx.fillStyle = 'rgba(233, 237, 245, 0.3)';
      skyCtx.fillRect(0, Math.round(bandHeight) - 0.5, skySize.width, 1);
    } else {
      drawBand(skyCtx, 0, skySize.height, state.site, skyA, state.lookAz, skyTop, dockHeight);
      drawCompass(fitCanvas(compassCanvas, COMPASS_SIZE, COMPASS_SIZE), COMPASS_SIZE, state.site, skyA, state.lookAz, fov);
    }

    // Timeline: lanes are drawn once per site/range/size, only the marker moves every frame.
    const windowsA = cache.get(state.site.id);
    const lanes: TimelineLane[] = compare
      ? [
          { label: 'A Sun', color: theme.sun, labelColor: theme.sun, windows: windowsA.sun, shiftMs: 0 },
          { label: 'A Earth', color: theme.earth, labelColor: theme.earthLight, windows: windowsA.earth, shiftMs: 0 },
          { label: 'B Sun', color: theme.sun, labelColor: theme.sun, windows: cache.get(compare.site.id).sun, shiftMs: -compare.offsetMs },
          { label: 'B Earth', color: theme.earth, labelColor: theme.earthLight, windows: cache.get(compare.site.id).earth, shiftMs: -compare.offsetMs },
        ]
      : [
          { label: 'Sun', color: theme.sun, labelColor: theme.sun, windows: windowsA.sun, shiftMs: 0 },
          { label: 'Earth', color: theme.earth, labelColor: theme.earthLight, windows: windowsA.earth, shiftMs: 0 },
        ];
    if (lanes.length !== timelineLanes) {
      timelineLanes = lanes.length;
      timelineCanvas.style.height = `${timelineHeight(lanes.length)}px`;
      timelineSize = { width: timelineSize.width, height: timelineHeight(lanes.length) };
      timelineKey = '';
    }
    const range = ensureRange();
    const { width: tlW, height: tlH } = timelineSize;
    if (tlW > 0) {
      const key = `${state.site.id}|${compare ? `${compare.site.id}|${compare.offsetMs}` : ''}|${range.startMs}|${range.spanMs}|${tlW}|${tlH}`;
      if (key !== timelineKey) {
        drawTimelineBase(fitCanvas(baseTimeline, tlW, tlH), tlW, tlH, lanes, range, engine.coverage);
        timelineKey = key;
      }
      const ctx = fitCanvas(timelineCanvas, tlW, tlH);
      ctx.clearRect(0, 0, tlW, tlH);
      ctx.drawImage(baseTimeline, 0, 0, tlW, tlH);
      drawTimelineMarker(ctx, state.tMs, range, tlW, lanes.length, compare ? missionDays(state.mission) * DAY : 0);
    }

    // Site picker globe: only while it is open, and no more often than the text.
    let globeMoving = false;
    if (sitesDetails.open) {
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
    dirty = state.playing || settling || globeMoving;
    const work = performance.now() - workStart;
    perf.workFrames++;
    perf.avgWorkMs += (work - perf.avgWorkMs) / Math.min(perf.workFrames, 120);
    if (perf.workFrames > 5) perf.maxWorkMs = Math.max(perf.maxWorkMs, work);
  }

  // ----- controls -----
  playButton.addEventListener('click', () => {
    state.playing = !state.playing;
    announce(state.playing ? 'Playing' : 'Paused');
    if (!state.playing) syncUrl();
    invalidate();
  });
  speedSelect.addEventListener('change', () => {
    state.speed = Number(speedSelect.value);
  });
  whenInput.min = toInputValue(startMs);
  whenInput.max = toInputValue(endMs);
  whenInput.addEventListener('change', () => {
    const t = fromInputValue(whenInput.value);
    if (t === null) return;
    if (t < startMs || t > endMs) announce(`Data covers ${formatUtcDate(startMs)} to ${formatUtcDate(endMs)}. Moved to the nearest date.`);
    setTime(t);
    whenInput.value = toInputValue(state.tMs);
  });
  featuredButton.addEventListener('click', () => {
    if (featuredSunrise === null) return;
    if (state.site.id !== DEFAULT_SITE) setSite(resolveSite(DEFAULT_SITE));
    snapLook = state.lookMode !== 'manual';
    setTime(featuredStart, { keepPlaying: true, featured: state.compare === null });
    if (!reducedMotion) state.playing = true;
  });
  nowButton.addEventListener('click', () => {
    snapLook = state.lookMode !== 'manual';
    setTime(Date.now());
    announce(`Showing now, ${formatUtc(state.tMs)}`);
  });
  sunriseButton.addEventListener('click', () => {
    const rise = nextStart(cache.get(state.site.id).sun, state.tMs);
    if (rise === null) return;
    snapLook = state.lookMode !== 'manual';
    setTime(rise);
    announce(`Next sunrise, ${formatUtc(rise)}`);
  });
  scaleToggle.addEventListener('click', () => {
    state.exaggeration = state.exaggeration === 1 ? EXAGGERATION : 1;
    invalidate();
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-look]')) {
    button.addEventListener('click', () => {
      state.lookMode = button.dataset.look as LookMode;
      invalidate();
    });
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-range]')) {
    button.addEventListener('click', () => {
      state.range = button.dataset.range as RangeChoice;
      state.rangeStartMs = Math.min(Math.max(state.tMs - rangeSpan() * 0.08, startMs), endMs - rangeSpan());
      invalidate();
    });
  }

  compareToggle.addEventListener('click', () => {
    if (state.compare && !state.compare.sameSite) {
      setCompare(null);
      announce('Comparison closed');
      return;
    }
    const rival = resolveSite(state.site.id === DEFAULT_RIVAL ? DEFAULT_SITE : DEFAULT_RIVAL);
    setCompare({ site: rival, offsetMs: 0, sameSite: false });
    announce(`Comparing ${state.site.name} with ${rival.name}`);
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-delay]')) {
    button.addEventListener('click', () => {
      const offsetMs = DELAY_MS[button.dataset.delay as Delay];
      if (state.compare?.sameSite && state.compare.offsetMs === offsetMs) {
        setCompare(null);
        announce('Delay comparison closed');
        return;
      }
      setCompare({ site: state.site, offsetMs, sameSite: true });
      announce(
        state.tMs + offsetMs > endMs
          ? `The delayed landing is past the end of the data, ${formatUtcDate(endMs)}`
          : `Comparing ${state.site.name} now and ${button.textContent} later`,
      );
    });
  }
  siteBSelect.addEventListener('change', () => {
    if (!state.compare) return;
    const site = resolveSite(siteBSelect.value);
    setCompare({ site, offsetMs: state.compare.offsetMs, sameSite: false });
    announce(`Scenario B is now ${site.name}`);
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mission]')) {
    button.addEventListener('click', () => {
      state.mission = button.dataset.mission as MissionLength;
      syncUrl();
      invalidate();
    });
  }

  // Look around: drag the sky, or use the arrow keys while it has focus.
  let dragX: number | null = null;
  const degreesPerPixel = () => 1 / pixelsPerDegree({ width: skySize.width, height: 1, lookAzDeg: 0, hFovDeg: horizontalFov(), horizonY: 0, exaggeration: 1 });
  skyCanvas.addEventListener('pointerdown', (event) => {
    dragX = event.clientX;
    skyCanvas.setPointerCapture(event.pointerId);
  });
  skyCanvas.addEventListener('pointermove', (event) => {
    if (dragX === null) return;
    const dx = event.clientX - dragX;
    if (Math.abs(dx) < 2 && state.lookMode !== 'manual') return;
    state.lookMode = 'manual';
    state.lookAz = wrap360(state.lookAz - dx * degreesPerPixel());
    dragX = event.clientX;
    invalidate();
  });
  const endDrag = () => {
    dragX = null;
  };
  skyCanvas.addEventListener('pointerup', endDrag);
  skyCanvas.addEventListener('pointercancel', endDrag);
  skyCanvas.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    state.lookMode = 'manual';
    state.lookAz = wrap360(state.lookAz + (event.key === 'ArrowRight' ? 5 : -5));
    invalidate();
  });

  // Scrub the timeline: drag, or arrow keys (1 hour), Shift+arrow (1 day), Page Up/Down (1 lunar cycle).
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
    const steps: Record<string, number> = {
      ArrowLeft: event.shiftKey ? -DAY : -HOUR,
      ArrowRight: event.shiftKey ? DAY : HOUR,
      PageDown: -LUNAR_CYCLE_MS,
      PageUp: LUNAR_CYCLE_MS,
      Home: startMs - state.tMs,
      End: endMs - state.tMs,
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    setTime(state.tMs + step);
  });

  el('about-coverage').textContent = `${formatUtcDate(startMs)} to ${formatUtcDate(endMs)}`;
  document.fonts?.ready.then(() => {
    timelineKey = '';
    invalidate();
  });

  // Prepare the other sites in small pieces while the page is idle, so switching is instant.
  const pending: Array<[string, Body]> = registry
    .all()
    .filter((s) => s.id !== DEFAULT_SITE)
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
    // Draws `frames` animation frames and times each one. It yields to the browser between
    // frames, as real animation does; drawing hundreds of frames in one go makes the canvas
    // backend stall on its own queue and reports pauses that never happen in use.
    benchmark: async (frames = 600) => {
      const wasPlaying = state.playing;
      const startedAt = state.tMs;
      const realLastFrame = lastFrame;
      state.playing = true;
      let total = 0;
      let worst = 0;
      for (let i = 0; i < frames; i++) {
        const t0 = performance.now();
        frame(lastFrame + 1000 / 60);
        const ms = performance.now() - t0;
        total += ms;
        if (i > 5) worst = Math.max(worst, ms);
        await new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve();
          channel.port2.postMessage(0);
        });
      }
      state.playing = wasPlaying;
      state.tMs = startedAt;
      lastFrame = realLastFrame;
      invalidate();
      return { frames, avgMsPerFrame: +(total / frames).toFixed(2), worstMsPerFrame: +worst.toFixed(2) };
    },
  });

  requestAnimationFrame(loop);
}

loadAppData()
  .then(start)
  .catch((error: unknown) => {
    console.error(error);
    const box = document.createElement('div');
    box.className = 'load-error';
    box.setAttribute('role', 'alert');
    box.textContent = 'Lunar Compass could not load its data files. Check the connection and reload the page.';
    document.getElementById('app')?.append(box);
  });
