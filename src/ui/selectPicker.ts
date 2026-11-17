/** Size the native picker before it opens so it can scroll below its control. */
export function mountSelectPickers(app: HTMLElement): void {
  if (!CSS.supports('appearance: base-select') || !CSS.supports('selector(select::picker(select))')) return;

  function sizePicker(event: Event): void {
    if (!(event.target instanceof Element)) return;
    const select = event.target.closest('select');
    if (!select || select.matches(':open')) return;
    const rect = select.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const height = viewport?.height ?? window.innerHeight;
    const above = rect.top - top - 16;
    const below = top + height - rect.bottom - 16;
    // Prefer space for at least two options below before using the larger side.
    const available = below >= 74 ? below : Math.max(above, below);
    select.style.setProperty('--picker-space', `${Math.max(0, Math.floor(available))}px`);
  }

  app.addEventListener('pointerdown', sizePicker, true);
  app.addEventListener('keydown', sizePicker, true);
}
