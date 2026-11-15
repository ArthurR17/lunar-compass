import { version } from '../../package.json';
import { onLanguageChange, t } from '../app/i18n';

const TOUR_KEY = 'lunar-compass.tour-offered';
const STEPS = [
  {
    target: '[data-panel-toggle="sites"]',
    title: 'Choose a landing site',
    detail: 'Open Sites to explore the lunar south pole. Pick a location on the globe or from the list, or type any latitude and longitude to see the sky from a custom point.',
  },
  {
    target: '.sky-zoom-overlay',
    fallback: '[data-panel-toggle="view"]',
    title: 'Explore the sky',
    detail: 'Drag the sky to look around and zoom in with the wheel or the zoom buttons. Open View to follow the Sun or Earth automatically.',
  },
  {
    target: '#time-controls',
    title: 'Read the timeline',
    detail: 'Drag the time marker to explore a different date. Amber bars show when the Sun is above the terrain. Blue bars do the same for Earth.',
  },
  {
    target: '#countdowns',
    fallback: '[data-panel-toggle="view"]',
    title: 'Check what changes next',
    detail: 'The footer shows how long until the Sun or Earth rises or sets. Open Readings for the current elevation and clearance above terrain.',
    fallbackDetail: 'Open View and turn on Event countdowns. The footer will show how long until the Sun and Earth rise or set.',
  },
  {
    target: '[data-panel-toggle="mission"]',
    title: 'Compare mission scenarios',
    detail: 'Use Mission to compare landing sites or test a delay. The landing time is fixed when you open a comparison, so the hours of sunlight and direct-to-Earth visibility do not change while the sky plays.',
  },
];

function firstVisit(): boolean {
  try {
    if (localStorage.getItem(TOUR_KEY)) return false;
    localStorage.setItem(TOUR_KEY, 'true');
  } catch {
    // The welcome stays available when the browser blocks storage.
  }
  return true;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
type Box = { x: number; y: number; width: number; height: number };
type Move = { element: HTMLElement; from: Box; to: Box };
const SQUARE = 28;

function boxStyle(box: Box) {
  return { transform: `translate(${box.x}px, ${box.y}px)`, width: `${box.width}px`, height: `${box.height}px` };
}

function squareAt(box: Box): Box {
  return { x: box.x + (box.width - SQUARE) / 2, y: box.y + (box.height - SQUARE) / 2, width: SQUARE, height: SQUARE };
}

export function mountTour(app: HTMLElement): void {
  const el = <T extends HTMLElement>(id: string) => app.querySelector<T>(`#${id}`)!;
  const welcome = el<HTMLDialogElement>('tour-welcome');
  const help = el<HTMLDialogElement>('app-help');
  const helpToggle = el<HTMLButtonElement>('help-toggle');
  const sky = app.querySelector<HTMLElement>('.sky-stage')!;
  const tour = el<HTMLDialogElement>('quick-tour');
  const undo = el<HTMLButtonElement>('tour-undo');
  const next = el<HTMLButtonElement>('tour-next');
  const spotlight = el('tour-spotlight');
  const arrow = el('tour-arrow');
  const popover = el('tour-popover');
  const panel = el('tour-panel');
  const skip = el<HTMLButtonElement>('tour-skip');
  const progress = el('tour-step');
  const title = el('tour-title');
  const description = el('tour-description');
  const typed = el('tour-typed');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let step = 0;
  let target: HTMLElement;
  let typingFrame = 0;
  let moving = false;
  let sequence = 0;
  let animations: Animation[] = [];
  const resize = new ResizeObserver(positionTour);

  const translateHelp = () => { el('help-version').textContent = t('Version {version}', { version }); };
  translateHelp();

  function layout() {
    const { clientWidth: width, clientHeight: height } = tour;
    const rect = target.getBoundingClientRect();
    const left = Math.max(2, rect.left - 4);
    const right = Math.min(width - 2, rect.right + 4);
    const top = Math.max(2, rect.top - 4);
    const bottom = Math.min(height - 2, rect.bottom + 4);
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const cardWidth = panel.offsetWidth + 2;
    const cardHeight = panel.offsetHeight + 2;
    const margin = 12;
    const gap = 24;
    const positions = [
      { side: 'right', x: right + gap, y: cy - cardHeight / 2, room: width - right - gap - margin - cardWidth },
      { side: 'below', x: cx - cardWidth / 2, y: bottom + gap, room: height - bottom - gap - margin - cardHeight },
      { side: 'left', x: left - gap - cardWidth, y: cy - cardHeight / 2, room: left - gap - margin - cardWidth },
      { side: 'above', x: cx - cardWidth / 2, y: top - gap - cardHeight, room: top - gap - margin - cardHeight },
    ];
    const position = positions.find(({ room }) => room >= 0) ??
      positions.reduce((best, candidate) => candidate.room > best.room ? candidate : best);
    const x = clamp(position.x, margin, width - cardWidth - margin);
    const y = clamp(position.y, margin, height - cardHeight - margin);
    const anchor = {
      x: position.side === 'right' ? x : position.side === 'left' ? x + cardWidth : clamp(cx, x + 12, x + cardWidth - 12),
      y: position.side === 'below' ? y : position.side === 'above' ? y + cardHeight : clamp(cy, y + 12, y + cardHeight - 12),
    };
    const edge = {
      x: position.side === 'right' ? right : position.side === 'left' ? left : cx,
      y: position.side === 'below' ? bottom : position.side === 'above' ? top : cy,
    };
    const ax = (edge.x + anchor.x) / 2;
    const ay = (edge.y + anchor.y) / 2;
    return {
      focus: { x: left, y: top, width: right - left, height: bottom - top },
      card: { x, y, width: cardWidth, height: cardHeight },
      pointer: {
        x: ax, y: ay, angle: Math.atan2(cy - ay, cx - ax),
        fits: position.room >= 0,
      },
    };
  }

  function positionTour(): void {
    if (!tour.open || moving) return;
    const { focus, card, pointer } = layout();
    Object.assign(spotlight.style, boxStyle(focus));
    Object.assign(popover.style, boxStyle(card));
    arrow.hidden = !pointer.fits;
    arrow.style.transform = `translate(${pointer.x - 5}px, ${pointer.y - 5}px) rotate(${pointer.angle}rad)`;
  }

  function prepareStep(): string {
    const current = STEPS[step];
    target = app.querySelector<HTMLElement>(current.target)!;
    const useFallback = (target.hidden || (step === 1 && sky.inert)) && current.fallback;
    if (useFallback) {
      target = app.querySelector<HTMLElement>(useFallback)!;
    }
    const detail = t((useFallback && current.fallbackDetail) || current.detail);
    progress.textContent = t('{step} of {total}', { step: step + 1, total: STEPS.length });
    title.textContent = t(current.title);
    description.textContent = detail;
    const undoHadFocus = document.activeElement === undo;
    undo.disabled = step === 0;
    next.textContent = t(step + 1 === STEPS.length ? 'Finish' : 'Next');
    if (undo.disabled && undoHadFocus) next.focus();
    resize.disconnect();
    resize.observe(target);
    resize.observe(panel);
    return detail;
  }

  function typeDetail(detail: string): void {
    cancelAnimationFrame(typingFrame);
    if (reducedMotion.matches) {
      typed.textContent = detail;
      return;
    }
    // Invisible letters still take up their final space, so a partially typed word never changes lines.
    const layoutText = document.createDocumentFragment();
    const letters: HTMLSpanElement[] = [];
    for (const char of detail) {
      if (/\s/.test(char)) {
        layoutText.append(char);
      } else {
        const letter = document.createElement('span');
        letter.textContent = char;
        letter.setAttribute('data-pending', '');
        layoutText.append(letter);
        letters.push(letter);
      }
    }
    typed.replaceChildren(layoutText);
    const startedAt = performance.now();
    const duration = Math.min(1100, detail.length * 8);
    let visible = 0;
    const type = (now: number) => {
      const fraction = Math.min(1, (now - startedAt) / duration);
      const count = Math.floor(letters.length * fraction);
      while (visible < count) letters[visible++].removeAttribute('data-pending');
      if (fraction < 1) typingFrame = requestAnimationFrame(type);
    };
    typingFrame = requestAnimationFrame(type);
  }

  function setMoving(active: boolean): void {
    moving = active;
    tour.toggleAttribute('data-transit', active);
    panel.inert = active;
  }

  async function animateBoxes(moves: Move[], duration: number, token: number): Promise<boolean> {
    const running = moves.map(({ element, from, to }) => element.animate([boxStyle(from), boxStyle(to)], {
      duration, easing: 'cubic-bezier(0.38, 0, 0.22, 1)', fill: 'forwards',
    }));
    animations = running;
    const finished = await Promise.all(running.map((animation) => animation.finished)).then(() => true, () => false);
    if (!finished || token !== sequence) return false;
    for (const { element, to } of moves) Object.assign(element.style, boxStyle(to));
    for (const animation of running) animation.cancel();
    animations = [];
    return true;
  }

  function cancelMotion(): void {
    sequence++;
    for (const animation of animations) animation.cancel();
    animations = [];
    cancelAnimationFrame(typingFrame);
    setMoving(false);
  }

  async function moveTo(destination: number): Promise<void> {
    if (moving) return;
    if (reducedMotion.matches) {
      step = destination;
      typeDetail(prepareStep());
      positionTour();
      return;
    }

    const token = ++sequence;
    const from = layout();
    const square = squareAt(from.card);
    const focus = document.activeElement;
    const returnFocus = focus === undo || focus === next;
    if (returnFocus) tour.focus({ preventScroll: true });
    cancelAnimationFrame(typingFrame);
    setMoving(true);
    if (!await animateBoxes([{ element: popover, from: from.card, to: square }], 250, token)) return;

    step = destination;
    const detail = prepareStep();
    typed.textContent = '';
    const to = layout();
    const landing = squareAt(to.card);
    if (!await animateBoxes([
      { element: popover, from: square, to: landing },
      { element: spotlight, from: from.focus, to: to.focus },
    ], 520, token)) return;
    if (!await animateBoxes([{ element: popover, from: landing, to: to.card }], 300, token)) return;

    setMoving(false);
    positionTour();
    typeDetail(detail);
    if (returnFocus && (document.activeElement === tour || document.activeElement === document.body)) {
      (focus === undo && !undo.disabled ? undo : next).focus({ preventScroll: true });
    }
  }

  function startTour(): void {
    if (welcome.open) welcome.close();
    if (help.open) help.close();
    step = 0;
    tour.showModal();
    typeDetail(prepareStep());
    positionTour();
  }

  function closeTour(): void {
    tour.close();
    cancelMotion();
    resize.disconnect();
    helpToggle.focus({ preventScroll: true });
  }

  helpToggle.addEventListener('click', () => {
    helpToggle.focus({ preventScroll: true });
    help.showModal();
  });
  el('help-close').addEventListener('click', () => help.close());
  el('welcome-skip').addEventListener('click', () => welcome.close());
  el('welcome-start').addEventListener('click', startTour);
  el('help-start-tour').addEventListener('click', startTour);
  skip.addEventListener('click', closeTour);
  tour.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeTour();
  });
  next.addEventListener('click', () => {
    if (moving) return;
    if (step + 1 === STEPS.length) {
      closeTour();
      return;
    }
    void moveTo(step + 1);
  });
  undo.addEventListener('click', () => {
    if (step > 0) void moveTo(step - 1);
  });
  onLanguageChange(() => {
    translateHelp();
    if (!tour.open) return;
    cancelMotion();
    typeDetail(prepareStep());
    positionTour();
  });
  window.addEventListener('resize', positionTour);
  if (firstVisit()) welcome.showModal();
}
