/**
 * Graphics presets. Budgets mirror docs/phase1-proposal.md section 4.
 * Shared so the server and tools can reference the same numbers later.
 */

export type PresetName = 'potato' | 'low' | 'medium' | 'high';

/** 0 means "no cap" (render on every animation frame). */
export type FpsCap = 0 | 30 | 60;

export interface PerformanceBudget {
  readonly drawCalls: number;
  readonly triangles: number;
  readonly textureMB: number;
}

export interface GraphicsPreset {
  readonly name: PresetName;
  readonly label: string;
  /** Fraction of the (capped) device pixel ratio to render at. Upper bound for dynamic resolution. */
  readonly renderScale: number;
  /** Lowest render scale dynamic resolution may drop to. */
  readonly minRenderScale: number;
  /** Cap applied to window.devicePixelRatio before render scale. */
  readonly maxPixelRatio: number;
  /** Meters. Sets fog end, camera far plane and chunk culling distance. */
  readonly drawDistance: number;
  /** Dynamic point lights in addition to the player's lantern. */
  readonly extraLights: number;
  readonly fpsCap: FpsCap;
  readonly budget: PerformanceBudget;
}

export const GRAPHICS_PRESETS: Readonly<Record<PresetName, GraphicsPreset>> = {
  potato: {
    name: 'potato',
    label: 'Potato',
    renderScale: 0.6,
    minRenderScale: 0.4,
    maxPixelRatio: 1,
    drawDistance: 20,
    extraLights: 0,
    fpsCap: 30,
    budget: { drawCalls: 50, triangles: 30_000, textureMB: 16 },
  },
  low: {
    name: 'low',
    label: 'Low',
    renderScale: 0.75,
    minRenderScale: 0.5,
    maxPixelRatio: 1,
    drawDistance: 35,
    extraLights: 1,
    fpsCap: 30,
    budget: { drawCalls: 100, triangles: 75_000, textureMB: 32 },
  },
  medium: {
    name: 'medium',
    label: 'Medium',
    renderScale: 1,
    minRenderScale: 0.6,
    maxPixelRatio: 1,
    drawDistance: 50,
    extraLights: 3,
    fpsCap: 60,
    budget: { drawCalls: 150, triangles: 150_000, textureMB: 64 },
  },
  high: {
    name: 'high',
    label: 'High',
    renderScale: 1,
    minRenderScale: 0.75,
    maxPixelRatio: 1.5,
    drawDistance: 70,
    extraLights: 5,
    fpsCap: 60,
    budget: { drawCalls: 250, triangles: 300_000, textureMB: 96 },
  },
};

export const PRESET_ORDER: readonly PresetName[] = ['potato', 'low', 'medium', 'high'];

export function isPresetName(value: unknown): value is PresetName {
  return typeof value === 'string' && (PRESET_ORDER as readonly string[]).includes(value);
}

export function isFpsCap(value: unknown): value is FpsCap {
  return value === 0 || value === 30 || value === 60;
}
