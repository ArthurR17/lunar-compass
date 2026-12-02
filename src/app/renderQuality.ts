export type RenderQuality = 'light' | 'normal' | 'realistic';

export const SHADOW_QUALITY = {
  light: { size: 1024, directionSteps: 512, filter: 0 },
  normal: { size: 2048, directionSteps: 1024, filter: 1 },
  realistic: { size: 4096, directionSteps: 4096, filter: 2 },
} as const satisfies Record<RenderQuality, { size: number; directionSteps: number; filter: number }>;

export function readRenderQuality(value: unknown): RenderQuality {
  return value === 'light' || value === 'realistic' ? value : 'normal';
}

/** Radius in meters per meter of travel along the central solar ray. */
export function solarDiscSlope(angularRadiusDeg: number): number {
  return Math.tan(angularRadiusDeg * (Math.PI / 180));
}

export function relativeSolarIrradiance(rangeKm: number): number {
  return (149_597_870.7 / rangeKm) ** 2;
}
