// Colors used by the canvas renderers. The CSS custom properties in styles.css carry the same values.
export const theme = {
  sky: '#000208',
  ink: '#070b16',
  terrainTop: '#182033',
  terrainBottom: '#04060b',
  ridge: 'rgba(150, 166, 204, 0.42)',
  sun: '#ffb347',
  sunCore: '#fff4dc',
  earth: '#4f9dff',
  earthLight: '#a9d0ff',
  text: '#e9edf5',
  muted: '#8791a8',
  faint: 'rgba(233, 237, 245, 0.16)',
  hidden: '#5c6680',
  font: '"Sora Variable", "Sora", system-ui, sans-serif',
};

export const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** "NE" for 40 deg, "N" for 350 deg. */
export function cardinal(azDeg: number): string {
  return CARDINALS[Math.round((((azDeg % 360) + 360) % 360) / 45) % 8];
}
