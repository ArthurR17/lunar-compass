import { getLanguage } from '../app/i18n';

export type ThemeChoice = 'dark' | 'light';

const dark = {
  chrome: '#141820',
  sky: '#000208',
  ink: '#070b16',
  terrainTop: '#182033',
  terrainBottom: '#04060b',
  ridge: 'rgba(150, 166, 204, 0.42)',
  litRidge: '255, 190, 100',
  stars: '#cfd8ee',
  sun: '#ffb347',
  sunLabel: '#ffb347',
  sunCore: '#fff4dc',
  earth: '#4f9dff',
  earthCore: '#a9d0ff',
  earthLabel: '#a9d0ff',
  text: '#e9edf5',
  muted: '#8791a8',
  axisRgb: [233, 237, 245],
  axisActiveRgb: [169, 208, 255],
  elevationOpacity: 0.55,
  azimuthOpacity: 0.85,
  horizonGuideOpacity: 0.13,
  grid: 'rgba(171, 196, 229, 0.19)',
  bearing: 'rgba(171, 210, 255, 0.58)',
  compassGround: '#2a3550',
  compassFieldOpacity: 0.09,
  compassLevelOpacity: 0.28,
  compassRimOpacity: 0.35,
  globeRim: 'rgba(233, 237, 245, 0.3)',
  globeLit: [182, 188, 202] as [number, number, number],
  globeDark: [20, 25, 38] as [number, number, number],
  globeLimbFloor: 0.72,
  globeGridRgb: [233, 237, 245] as [number, number, number],
  globeGridBoost: 1,
  globeLabelFill: '#edf1f7',
  globeLabelStroke: '#192736',
  track: 'rgba(233, 237, 245, 0.07)',
};

const light: typeof dark = {
  chrome: '#e7edf2',
  sky: '#dfe8ef',
  ink: '#edf3f7',
  terrainTop: '#bacbd9',
  terrainBottom: '#a5b7c7',
  ridge: '#4d6479',
  litRidge: '123, 65, 16',
  stars: '#536e85',
  sun: '#8e4b0d',
  sunLabel: '#633300',
  sunCore: '#fff0cb',
  earth: '#276094',
  earthCore: '#b6d6fa',
  earthLabel: '#143f6a',
  text: '#1a2a3a',
  muted: '#263d51',
  axisRgb: [27, 47, 67],
  axisActiveRgb: [18, 73, 114],
  elevationOpacity: 0.97,
  azimuthOpacity: 0.98,
  horizonGuideOpacity: 0.27,
  grid: 'rgba(35, 62, 84, 0.23)',
  bearing: 'rgba(20, 74, 116, 0.68)',
  compassGround: '#aebfce',
  compassFieldOpacity: 0.11,
  compassLevelOpacity: 0.42,
  compassRimOpacity: 0.52,
  globeRim: '#60788d',
  globeLit: [236, 241, 247],
  globeDark: [138, 156, 174],
  globeLimbFloor: 0.84,
  globeGridRgb: [27, 47, 67],
  globeGridBoost: 1.5,
  globeLabelFill: '#1a2a3a',
  globeLabelStroke: '#eef3f7',
  track: 'rgba(33, 63, 88, 0.11)',
};

// Keep the renderers on the same palette even when settings change during playback.
export const theme = {
  ...dark,
  font: '"Sora Variable", "Sora", system-ui, sans-serif',
  fontScale: 1,
};

export function canvasFont(weight: number, size: number, maxSize = Infinity): string {
  return `${weight} ${Math.min(maxSize, size * theme.fontScale)}px ${theme.font}`;
}

export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (root.dataset.theme === choice) return;
  Object.assign(theme, choice === 'light' ? light : dark);
  root.dataset.theme = choice;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', theme.chrome);
}

export function canvasInk(opacity: number): string {
  return `rgba(${theme.axisRgb.join(', ')}, ${opacity})`;
}

export const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const CARDINALS_PT = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];

export function cardinalLabel(index: number): string {
  return (getLanguage() === 'pt-BR' ? CARDINALS_PT : CARDINALS)[index];
}

/** "NE" for 40 deg, "N" for 350 deg. */
export function cardinal(azDeg: number): string {
  return cardinalLabel(Math.round((((azDeg % 360) + 360) % 360) / 45) % 8);
}
