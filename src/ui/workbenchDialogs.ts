export function mountWorkbenchDialogs(app: HTMLElement, prepare: Record<string, () => void>, onChange: () => void) {
  const sky = app.querySelector<HTMLElement>('.sky-stage')!;
  const panes = Object.entries(prepare).map(([id, prepareOpen]) => {
    const dialog = app.querySelector<HTMLDialogElement>(`#${id}`)!;
    const opener = app.querySelector<HTMLButtonElement>(`[aria-controls="${id}"]`)!;
    const button = dialog.querySelector<HTMLButtonElement>('.settings-close')!;
    return { dialog, opener, button, home: dialog.parentElement!, prepareOpen };
  });
  type Pane = (typeof panes)[number];
  let active: Pane | undefined;
  let docked = false;

  function dismiss(pane: Pane): void {
    pane.dialog.close();
    pane.opener.setAttribute('aria-expanded', 'false');
    active = undefined;
  }

  function close(restoreFocus = true): void {
    if (!active) return;
    const pane = active;
    dismiss(pane);
    sky.inert = false;
    onChange();
    if (restoreFocus) pane.opener.focus({ preventScroll: true });
  }

  for (const pane of panes) {
    const { opener, dialog, button, prepareOpen } = pane;
    opener.addEventListener('click', () => {
      if (active === pane) {
        close();
        return;
      }
      if (active) dismiss(active);
      prepareOpen();
      opener.focus({ preventScroll: true });
      active = pane;
      sky.inert = !docked;
      dialog.show();
      opener.setAttribute('aria-expanded', 'true');
      onChange();
      const initial = !docked ? dialog.querySelector<HTMLElement>('[data-dialog-focus]') : null;
      (initial ?? button).focus({ preventScroll: true });
    });
    button.addEventListener('click', () => close());
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close();
    });
  }

  return {
    get open() { return active !== undefined; },
    close,
    dock(host?: HTMLElement): void {
      docked = !!host;
      sky.inert = !!active && !docked;
      for (const { dialog, home } of panes) {
        const destination = host ?? home;
        if (dialog.parentElement === destination) continue;
        const focus = dialog.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
        destination.append(dialog);
        focus?.focus({ preventScroll: true });
      }
    },
  };
}
