import { getDefaultLanguage, getLanguage, onLanguageChange, setLanguage, t, type Language } from '../app/i18n';
import { timeZoneName } from '../app/format';
import { readRenderQuality, type RenderQuality } from '../app/renderQuality';
import { BRASILIA_TIME_ZONE, DEFAULT_TIME_ZONE, readTimeZone, supportedTimeZones } from '../app/timeZone';
import { applyTheme, theme as palette, type ThemeChoice } from './theme';

const STORAGE_KEY = 'lunar-compass.display';
const searchText = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

const FONT_SCALES = { small: 0.88, normal: 1, large: 1.16, extra: 1.35 } as const;
type FontSize = keyof typeof FONT_SCALES;

function readFontSize(value: unknown): FontSize {
  return typeof value === 'string' && Object.hasOwn(FONT_SCALES, value) ? value as FontSize : 'normal';
}

function applyFontSize(size: FontSize): void {
  const scale = FONT_SCALES[size];
  const root = document.documentElement;
  palette.fontScale = scale * (parseFloat(getComputedStyle(root).fontSize) / 16);
  root.dataset.fontSize = size;
  root.style.setProperty('--font-scale', String(scale));
}

const DEFAULT_DISPLAY = {
  theme: 'dark' as ThemeChoice,
  fontSize: 'normal' as FontSize,
  accent: 'blue' as 'blue' | 'amber' | 'silver',
  toolLabels: true,
  stars: true,
  horizonGuide: true,
  offscreenBodyDetails: false,
  inViewBodyDetails: true,
  angularGrid: false,
  cardinalGuides: false,
  intermediateCardinals: false,
  azimuthDegrees: false,
  cameraReticle: false,
  technicalReadout: false,
  cursorReadout: false,
  earthPortrait: false,
  earthOutline: false,
  lunarSurface: false,
  lunarLighting: false,
  lunarShadowQuality: 'normal' as RenderQuality,
  solarLightQuality: 'normal' as RenderQuality,
  bodyLabels: true,
  timeZone: DEFAULT_TIME_ZONE,
};

type DisplayPreferences = typeof DEFAULT_DISPLAY;
type DisplayToggle = { [Key in keyof DisplayPreferences]: DisplayPreferences[Key] extends boolean ? Key : never }[keyof DisplayPreferences];

function readDisplay(): DisplayPreferences {
  try {
    const saved: Partial<DisplayPreferences> | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    const accent = saved?.accent;
    return {
      theme: saved?.theme === 'light' ? 'light' : 'dark',
      fontSize: readFontSize(saved?.fontSize),
      accent: accent === 'amber' || accent === 'silver' ? accent : DEFAULT_DISPLAY.accent,
      toolLabels: saved?.toolLabels !== false,
      stars: saved?.stars !== false,
      horizonGuide: saved?.horizonGuide !== false,
      offscreenBodyDetails: saved?.offscreenBodyDetails === true,
      inViewBodyDetails: saved?.inViewBodyDetails !== false,
      angularGrid: saved?.angularGrid === true,
      cardinalGuides: saved?.cardinalGuides === true,
      intermediateCardinals: saved?.intermediateCardinals === true,
      azimuthDegrees: saved?.azimuthDegrees === true,
      cameraReticle: saved?.cameraReticle === true,
      technicalReadout: saved?.technicalReadout === true,
      cursorReadout: saved?.cursorReadout === true,
      earthPortrait: saved?.earthPortrait === true,
      earthOutline: saved?.earthOutline === true,
      lunarSurface: saved?.lunarSurface === true,
      lunarLighting: saved?.lunarLighting === true,
      lunarShadowQuality: readRenderQuality(saved?.lunarShadowQuality),
      solarLightQuality: readRenderQuality(saved?.solarLightQuality),
      bodyLabels: saved?.bodyLabels !== false,
      timeZone: readTimeZone(saved?.timeZone),
    };
  } catch {
    return { ...DEFAULT_DISPLAY };
  }
}

export function restoreAppearance(): void {
  const display = readDisplay();
  applyTheme(display.theme);
  applyFontSize(display.fontSize);
}

export function mountSettings(app: HTMLElement, onChange: () => void) {
  const dialog = app.querySelector<HTMLDialogElement>('#app-settings')!;
  const search = dialog.querySelector<HTMLInputElement>('#settings-search')!;
  const results = dialog.querySelector<HTMLElement>('#settings-results')!;
  const empty = dialog.querySelector<HTMLElement>('#settings-empty')!;
  const content = dialog.querySelector<HTMLElement>('.settings-content')!;
  const categories = [...dialog.querySelectorAll<HTMLButtonElement>('[data-settings-category]')];
  const groups = [...dialog.querySelectorAll<HTMLElement>('[data-settings-group]')].map((group) => {
    const heading = group.querySelector('h3')!;
    const rows = [...group.querySelectorAll<HTMLElement>('[data-setting]')].map((row) => ({
      row,
      key: row.dataset.setting as keyof DisplayPreferences | 'language',
    }));
    return { group, name: group.dataset.settingsGroup, heading, rows };
  });

  const accent = dialog.querySelector<HTMLSelectElement>('#display-accent')!;
  const theme = dialog.querySelector<HTMLSelectElement>('#display-theme')!;
  const fontSize = dialog.querySelector<HTMLSelectElement>('#display-font-size')!;
  const language = dialog.querySelector<HTMLSelectElement>('#display-language')!;
  const timeZone = dialog.querySelector<HTMLSelectElement>('#display-time-zone')!;
  const zoneSearch = dialog.querySelector<HTMLInputElement>('#time-zone-search')!;
  const zoneEmpty = dialog.querySelector<HTMLElement>('#time-zone-empty')!;
  const lunarLighting = dialog.querySelector<HTMLInputElement>('#display-lunar-lighting')!;
  const shadowQuality = dialog.querySelector<HTMLSelectElement>('#display-lunar-shadow-quality')!;
  const lightQuality = dialog.querySelector<HTMLSelectElement>('#display-solar-light-quality')!;
  const zones = supportedTimeZones();
  const switches = groups.flatMap(({ rows }) => rows.flatMap(({ row, key }) => {
    const input = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
    return input && key !== 'language' && typeof DEFAULT_DISPLAY[key] === 'boolean' ? [{ key: key as DisplayToggle, input }] : [];
  }));
  let display = readDisplay();
  let category = 'all';

  function filter(): void {
    const words = searchText(search.value).trim().split(/\s+/).filter(Boolean);
    const terms = words.filter((word) => word !== '@modified' && word !== '@alterado');
    const modifiedOnly = words.length !== terms.length;
    let count = 0;
    for (const { group, name, heading, rows } of groups) {
      let visible = 0;
      for (const { row, key } of rows) {
        const modified = key === 'language' ? getLanguage() !== getDefaultLanguage() : display[key] !== DEFAULT_DISPLAY[key];
        const copy = key === 'timeZone'
          ? `${row.querySelector('label')!.textContent} ${row.querySelector('p')!.textContent}` : row.textContent;
        const text = searchText(`${heading.textContent} ${copy}`);
        row.toggleAttribute('data-modified', modified);
        row.hidden = (category !== 'all' && category !== name) || (modifiedOnly && !modified) ||
          !terms.every((term) => text.includes(term));
        if (!row.hidden) visible++;
      }
      group.hidden = visible === 0;
      count += visible;
    }
    for (const button of categories) {
      if (button.dataset.settingsCategory === category) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    empty.hidden = count > 0;
    results.textContent = words.length ? t(count === 1 ? '{count} setting found.' : '{count} settings found.', { count }) : '';
  }

  function apply(): void {
    applyTheme(display.theme);
    applyFontSize(display.fontSize);
    document.documentElement.dataset.accent = display.accent;
    app.toggleAttribute('data-hide-tool-labels', !display.toolLabels);
    accent.value = display.accent;
    theme.value = display.theme;
    fontSize.value = display.fontSize;
    language.value = getLanguage();
    if (timeZone.value !== display.timeZone) filterTimeZones();
    for (const { key, input } of switches) input.checked = display[key];
    lunarLighting.disabled = !display.lunarSurface;
    shadowQuality.disabled = !display.lunarSurface || !display.lunarLighting;
    shadowQuality.value = display.lunarShadowQuality;
    lightQuality.value = display.solarLightQuality;
    filter();
  }

  function filterTimeZones(): void {
    const normalized = (text: string) => searchText(text).replace(/[/_]/g, ' ').replaceAll('−', '-');
    const terms = normalized(zoneSearch.value).trim().split(/\s+/).filter(Boolean);
    const choices = [...new Set([...zones, display.timeZone])].map((id) => {
      const name = timeZoneName(id);
      const label = id === BRASILIA_TIME_ZONE ? `${name} — ${id}` : name;
      return { id, label };
    });
    const matches = choices.filter(({ id, label }) => terms.every((term) => normalized(`${id} ${label}`).includes(term)));
    const visible = matches.some(({ id }) => id === display.timeZone)
      ? matches : [choices.find(({ id }) => id === display.timeZone)!, ...matches];
    timeZone.replaceChildren(...visible.map(({ id, label }) => new Option(label, id, false, id === display.timeZone)));
    zoneEmpty.hidden = matches.length > 0;
  }

  dialog.addEventListener('change', (event) => {
    if (event.target === language) {
      search.value = '';
      category = 'appearance';
      setLanguage(language.value as Language);
      return;
    }
    if (event.target === zoneSearch) return;
    display.accent = accent.value as DisplayPreferences['accent'];
    display.theme = theme.value === 'light' ? 'light' : 'dark';
    display.fontSize = readFontSize(fontSize.value);
    if (event.target === timeZone) display.timeZone = readTimeZone(timeZone.value);
    if (event.target === shadowQuality && !shadowQuality.disabled) display.lunarShadowQuality = readRenderQuality(shadowQuality.value);
    if (event.target === lightQuality) display.solarLightQuality = readRenderQuality(lightQuality.value);
    for (const { key, input } of switches) {
      if (!input.disabled) display[key] = input.checked;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(display));
    } catch {
      // Keep the changes available for this visit when storage is blocked.
    }
    apply();
    onChange();
  });
  zoneSearch.addEventListener('input', filterTimeZones);

  function prepareOpening(): void {
    category = 'all';
    search.value = '';
    if (zoneSearch.value) {
      zoneSearch.value = '';
      filterTimeZones();
    }
    filter();
  }
  dialog.addEventListener('toggle', () => { if (dialog.open) content.scrollTop = 0; });
  search.addEventListener('input', () => {
    category = 'all';
    filter();
    content.scrollTop = 0;
  });
  for (const button of categories) {
    button.addEventListener('click', () => {
      category = button.dataset.settingsCategory!;
      filter();
      content.scrollTop = 0;
    });
  }
  window.addEventListener('storage', (event) => {
    if (event.storageArea !== localStorage || (event.key !== STORAGE_KEY && event.key !== null)) return;
    display = readDisplay();
    apply();
    onChange();
  });
  onLanguageChange(() => { filterTimeZones(); apply(); });

  apply();
  return {
    get display(): Readonly<DisplayPreferences> { return display; },
    prepareOpening,
  };
}
