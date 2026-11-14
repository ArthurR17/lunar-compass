// Lunar Compass — main screen (stage 3): the sky window, the two countdowns and the timeline.
import '@fontsource-variable/sora';
import './styles.css';
import { loadEngine, LUNAR_CYCLE_MS, type Body, type BodyState, type Countdown, type Engine } from './engine/index';
import { createWindowCache, findFeaturedMoment, nextStart } from './app/windowCache';
import { chooseLookAz, easeAngle, pixelsPerDegree, wrapDeg180, type SkyViewport } from './app/projection';
import { formatCountdown, formatUtc, formatUtcDate, fromInputValue, toInputValue } from './app/format';
import { coordinateLabel } from './app/siteLabels';
import { drawSky } from './ui/skyCanvas';
import { drawCompass } from './ui/compassCanvas';
import { drawTimelineBase, drawTimelineMarker, xToTime, type TimelineRange } from './ui/timelineCanvas';
import { cardinal } from './ui/theme';

const DEFAULT_SITE = 'im2-mons-mouton';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The featured opening starts this long before the sunrise, so the Sun is seen coming out. */
const FEATURED_LEAD_MS = 12 * HOUR;
const EXAGGERATION = 3;
const COMPASS_SIZE = 148;

type LookMode = 'auto' | 'sun' | 'earth' | 'manual';
type RangeChoice = '30' | '90' | 'all';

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

function start(engine: Engine): void {
  const cache = createWindowCache(engine);
  const { startMs, endMs } = engine.coverage;
  const clampTime = (t: number) => Math.min(endMs, Math.max(startMs, t));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const overlayLayout = window.matchMedia('(min-width: 1021px)');

  const featuredSunrise = findFeaturedMoment(cache.get(DEFAULT_SITE), startMs);
  const featuredStart = featuredSunrise === null ? startMs : clampTime(featuredSunrise - FEATURED_LEAD_MS);

  const state = {
    siteId: DEFAULT_SITE,
    // With reduced motion nothing plays by itself, so open after the sunrise with both bodies up.
    tMs: reducedMotion && featuredSunrise !== null ? clampTime(featuredSunrise + 6 * HOUR) : featuredStart,
    playing: !reducedMotion,
    speed: DAY, // simulated milliseconds per real second
    lookMode: 'auto' as LookMode,
    lookAz: 0,
    exaggeration: EXAGGERATION,
    range: '30' as RangeChoice,
    rangeStartMs: startMs,
    featured: featuredSunrise !== null,
  };

  // A link can carry a scenario: ?site=haworth&t=2027-03-01T12:00 (UTC). It opens paused on it.
  const params = new URLSearchParams(location.search);
  const urlSite = params.get('site');
  const urlTime = fromInputValue(params.get('t') ?? '');
  if (urlSite && engine.sites.some((s) => s.id === urlSite)) {
    state.siteId = urlSite;
    state.featured = false;
  }
  if (urlTime !== null) {
    state.tMs = clampTime(urlTime);
    state.playing = false;
    state.featured = false;
  }
  let urlTimer = 0;
  const syncUrl = () => {
    window.clearTimeout(urlTimer);
    urlTimer = window.setTimeout(() => {
      const query = new URLSearchParams({ site: state.siteId, t: toInputValue(state.tMs) });
      history.replaceState(null, '', `?${query}`);
    }, 300);
  };

  // Numbers the stage report asks for; read them from the browser console.
  const perf = {
    fps: 0,
    worstFrameMs: 0,
    frames: 0,
    /** Time spent computing and drawing one frame (independent of how often the browser asks for frames). */
    avgWorkMs: 0,
    maxWorkMs: 0,
    workFrames: 0,
    lastSiteSwitchMs: 0,
    cacheBuildMs: {} as Record<string, number>,
  };
  (window as unknown as { lunarCompassPerf: typeof perf }).lunarCompassPerf = perf;

  // ----- elements -----
  const app = el<HTMLElement>('app');
  const skyCanvas = el<HTMLCanvasElement>('sky');
  const compassCanvas = el<HTMLCanvasElement>('compass');
  const timelineCanvas = el<HTMLCanvasElement>('timeline');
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
  };
  const baseTimeline = document.createElement('canvas');

  let dirty = true;
  let snapLook = true;
  let domDueAt = 0;
  let timelineKey = '';
  let switchStartedAt = 0;
  let skySize = { width: 0, height: 0 };
  let timelineSize = { width: 0, height: 0 };
  let dockHeight = 0;
  let skyTop = 0;
  const invalidate = () => {
    dirty = true;
    domDueAt = 0;
  };
  const announce = (message: string) => {
    status.textContent = message;
  };

  // ----- site list -----
  for (const site of engine.sites) {
    const label = document.createElement('label');
    label.className = 'site-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'site';
    input.value = site.id;
    input.checked = site.id === state.siteId;
    input.addEventListener('change', () => setSite(site.id));
    // Clicking the already-selected site still closes the list.
    input.addEventListener('click', () => {
      sitesDetails.open = false;
    });
    const name = document.createElement('span');
    name.className = 'site-name';
    name.textContent = site.name;
    const meta = document.createElement('span');
    meta.className = 'site-meta';
    meta.textContent = `${Math.abs(site.latDeg).toFixed(2)}° S, ${site.lonDeg.toFixed(2)}° E. ${coordinateLabel(site)}`;
    label.append(input, name, meta);
    siteList.append(label);
  }
  sitesDetails.open = false;

  function currentSite() {
    return engine.sites.find((s) => s.id === state.siteId)!;
  }

  function setSite(siteId: string): void {
    switchStartedAt = performance.now();
    const built = !cache.has(siteId);
    state.siteId = siteId;
    cache.get(siteId);
    if (built) perf.cacheBuildMs[siteId] = Math.round(performance.now() - switchStartedAt);
    state.featured = false;
    snapLook = state.lookMode !== 'manual';
    timelineKey = '';
    for (const input of siteList.querySelectorAll<HTMLInputElement>('input')) input.checked = input.value === siteId;
    announce(`Showing ${currentSite().name}`);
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

  // ----- layout -----
  function measure(): void {
    const skyBox = skyCanvas.getBoundingClientRect();
    skySize = { width: skyBox.width, height: skyBox.height };
    const tlBox = timelineCanvas.getBoundingClientRect();
    timelineSize = { width: tlBox.width, height: tlBox.height };
    dockHeight = overlayLayout.matches ? dock.getBoundingClientRect().height : 0;
    // Keep the elevation ruler clear of the title block in the top-left corner.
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

  function viewport(): SkyViewport {
    const { width, height } = skySize;
    const free = height - dockHeight;
    return {
      width,
      height,
      lookAzDeg: state.lookAz,
      hFovDeg: width >= 1000 ? 140 : width >= 600 ? 120 : 96,
      horizonY: free * 0.76,
      exaggeration: state.exaggeration,
    };
  }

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
    const site = currentSite();
    setText(text.siteTitle, site.name);
    setText(text.siteKind, `${coordinateLabel(site)}. ${site.program ?? ''}`);
    setText(text.clock, formatUtc(state.tMs));

    const counters: Array<[Body, BodyState, HTMLElement, HTMLElement, HTMLElement]> = [
      ['sun', sun, text.sunLabel, text.sunValue, text.sunNote],
      ['earth', earth, text.earthLabel, text.earthValue, text.earthNote],
    ];
    for (const [body, bodyState, label, value, note] of counters) {
      const t = untilText(body, cache.countdown(state.siteId, body, state.tMs), bodyState);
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

    const nextSunrise = nextStart(cache.get(state.siteId).sun, state.tMs);
    sunriseButton.disabled = nextSunrise === null;
    nowButton.disabled = Date.now() < startMs || Date.now() > endMs;
    featuredButton.disabled = featuredSunrise === null;

    text.featured.hidden = !state.featured;
    if (state.featured && featuredSunrise !== null) {
      setText(text.featured, `Featured moment: sunrise at the IM-2 site, ${formatUtcDate(featuredSunrise)}`);
    }

    const exaggerated = state.exaggeration !== 1;
    setText(
      text.scale,
      exaggerated
        ? `Disc sizes and terrain heights are drawn ${state.exaggeration}× larger. Directions and rise and set times are exact.`
        : 'True scale: the Sun is about half a degree wide, the Earth about two.',
    );
    setText(scaleToggle, exaggerated ? 'Show true scale' : `Enlarge ${EXAGGERATION}×`);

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
  }

  // ----- frame -----
  let lastFrame = performance.now();
  let fpsWindowStart = lastFrame;
  let fpsFrames = 0;

  function loop(now: number): void {
    requestAnimationFrame(loop);
    frame(now);
  }

  function frame(now: number): void {
    const dt = Math.min(100, now - lastFrame);
    const rawDt = now - lastFrame;
    lastFrame = now;

    if (state.playing) {
      state.tMs += (dt / 1000) * state.speed;
      if (state.tMs >= endMs) {
        state.tMs = endMs;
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

    const site = currentSite();
    const sky = engine.skyAt(state.siteId, state.tMs);
    const view = viewport();

    // Where the window faces.
    let settling = false;
    if (state.lookMode !== 'manual') {
      const target =
        state.lookMode === 'sun'
          ? sky.sun.azDeg
          : state.lookMode === 'earth'
            ? sky.earth.azDeg
            : chooseLookAz(sky.sun.azDeg, sky.earth.azDeg, view.hFovDeg, 22);
      if (snapLook || reducedMotion) state.lookAz = target;
      else {
        state.lookAz = easeAngle(state.lookAz, target, 1 - Math.exp(-dt / 320));
        settling = Math.abs(wrapDeg180(target - state.lookAz)) > 0.05;
      }
      view.lookAzDeg = state.lookAz;
    }
    snapLook = false;

    drawSky(fitCanvas(skyCanvas, view.width, view.height), {
      view,
      site,
      sky,
      safe: { left: 0, right: 0, top: skyTop, bottom: dockHeight },
    });
    drawCompass(fitCanvas(compassCanvas, COMPASS_SIZE, COMPASS_SIZE), COMPASS_SIZE, site, sky, state.lookAz, view.hFovDeg);

    // Timeline: lanes are drawn once per site/range/size, only the marker moves every frame.
    const range = ensureRange();
    const { width: tlW, height: tlH } = timelineSize;
    if (tlW > 0) {
      const key = `${state.siteId}|${range.startMs}|${range.spanMs}|${tlW}|${tlH}`;
      if (key !== timelineKey) {
        drawTimelineBase(fitCanvas(baseTimeline, tlW, tlH), { width: tlW, height: tlH }, cache.get(state.siteId), range, engine.coverage);
        timelineKey = key;
      }
      const ctx = fitCanvas(timelineCanvas, tlW, tlH);
      ctx.clearRect(0, 0, tlW, tlH);
      ctx.drawImage(baseTimeline, 0, 0, tlW, tlH);
      drawTimelineMarker(ctx, state.tMs, range, tlW);
    }

    if (now >= domDueAt) {
      updateDom(sky.sun, sky.earth);
      domDueAt = now + 100;
    }
    if (switchStartedAt) {
      perf.lastSiteSwitchMs = Math.round(performance.now() - switchStartedAt);
      switchStartedAt = 0;
    }
    dirty = state.playing || settling;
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
    if (state.siteId !== DEFAULT_SITE) setSite(DEFAULT_SITE);
    snapLook = state.lookMode !== 'manual';
    setTime(featuredStart, { keepPlaying: true, featured: true });
    if (!reducedMotion) state.playing = true;
  });
  nowButton.addEventListener('click', () => {
    snapLook = state.lookMode !== 'manual';
    setTime(Date.now());
    announce(`Showing now, ${formatUtc(state.tMs)}`);
  });
  sunriseButton.addEventListener('click', () => {
    const rise = nextStart(cache.get(state.siteId).sun, state.tMs);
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

  // Look around: drag the sky, or use the arrow keys while it has focus.
  let dragX: number | null = null;
  skyCanvas.addEventListener('pointerdown', (event) => {
    dragX = event.clientX;
    skyCanvas.setPointerCapture(event.pointerId);
  });
  skyCanvas.addEventListener('pointermove', (event) => {
    if (dragX === null) return;
    const dx = event.clientX - dragX;
    if (Math.abs(dx) < 2 && state.lookMode !== 'manual') return;
    state.lookMode = 'manual';
    state.lookAz = (((state.lookAz - dx / pixelsPerDegree(viewport())) % 360) + 360) % 360;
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
    state.lookAz = (((state.lookAz + (event.key === 'ArrowRight' ? 5 : -5)) % 360) + 360) % 360;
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
  const pending: Array<[string, Body]> = engine.sites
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
    benchmark: (frames = 600) => {
      const wasPlaying = state.playing;
      const startedAt = state.tMs;
      state.playing = true;
      let total = 0;
      let worst = 0;
      for (let i = 0; i < frames; i++) {
        const t0 = performance.now();
        frame(lastFrame + 1000 / 60);
        const ms = performance.now() - t0;
        total += ms;
        if (i > 5) worst = Math.max(worst, ms);
      }
      state.playing = wasPlaying;
      state.tMs = startedAt;
      invalidate();
      return { frames, avgMsPerFrame: +(total / frames).toFixed(2), worstMsPerFrame: +worst.toFixed(2) };
    },
  });

  requestAnimationFrame(loop);
}

loadEngine()
  .then(start)
  .catch((error: unknown) => {
    console.error(error);
    const box = document.createElement('div');
    box.className = 'load-error';
    box.setAttribute('role', 'alert');
    box.textContent = 'Lunar Compass could not load its data files. Check the connection and reload the page.';
    document.getElementById('app')?.append(box);
  });
