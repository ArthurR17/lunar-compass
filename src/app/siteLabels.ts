import { t } from './i18n';

// What the coordinate of each site actually stands for. Shown next to the site name so nobody
// mistakes a region's center for an official landing point.
const MISSION_LABELS: Record<string, string> = {
  'im2-mons-mouton': 'Intended landing site',
  'im1-malapert-a': 'Actual landing site',
};

export function coordinateLabel(site: { id: string; kind?: string }): string {
  if (site.kind === 'candidate-region') return t('Region center point (LROC mosaic)');
  return t(MISSION_LABELS[site.id] ?? 'Coordinates as given');
}
