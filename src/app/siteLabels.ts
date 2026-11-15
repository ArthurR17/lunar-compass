import { t } from './i18n';
import { GEOMETRIC_LABEL, TERRAIN_MODEL_LABEL } from './customSite';

// What the coordinate of each site actually stands for. Shown next to the site name so nobody
// mistakes a region's center for an official landing point, or a custom point for a surveyed site.
const MISSION_LABELS: Record<string, string> = {
  'im2-mons-mouton': 'Intended landing site',
  'im1-malapert-a': 'Actual landing site',
};

export function coordinateLabel(site: { id: string; kind?: string; horizon?: { source: string } }): string {
  if (site.kind === 'candidate-region') return t('Region center point (LROC mosaic)');
  if (site.kind === 'custom' && site.horizon) return t(site.horizon.source === 'reduced-terrain' ? TERRAIN_MODEL_LABEL : GEOMETRIC_LABEL);
  return t(MISSION_LABELS[site.id] ?? 'Coordinates as given');
}
