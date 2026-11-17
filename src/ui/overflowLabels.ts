const PAUSE_MS = 2000;
const PIXELS_PER_SECOND = 20;

export function mountOverflowLabels(app: HTMLElement): void {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const labels = new Map<Element, () => void>();
  const resize = new ResizeObserver((entries) => {
    for (const { target } of entries) labels.get(target)?.();
  });

  for (const label of app.querySelectorAll<HTMLElement>('.overflow-label')) {
    const line = label.firstElementChild as HTMLElement;
    let animation: Animation | undefined;
    let distance = 0;
    const update = () => {
      const available = label.clientWidth;
      const overflow = available > 0 && !reducedMotion.matches ? Math.max(0, line.offsetWidth - available) : 0;
      if (overflow === distance) return;
      animation?.cancel();
      distance = overflow;
      if (!distance) return;

      const duration = PAUSE_MS * 2 + distance * 1000 / PIXELS_PER_SECOND;
      const end = `translateX(${-distance}px)`;
      animation = line.animate([
        { transform: 'translateX(0)', offset: 0 },
        { transform: 'translateX(0)', offset: PAUSE_MS / duration },
        { transform: end, offset: 1 - PAUSE_MS / duration },
        { transform: end, offset: 1 },
      ], { duration, iterations: Infinity });
    };
    labels.set(label, update);
    labels.set(line, update);
    resize.observe(label);
    resize.observe(line);
    reducedMotion.addEventListener('change', update);
  }
}
