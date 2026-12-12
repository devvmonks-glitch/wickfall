import {
  GRAPHICS_PRESETS,
  isFpsCap,
  isPresetName,
  type FpsCap,
  type PresetName,
} from '@shared/config/graphicsPresets';
import { DEFAULT_BINDINGS, sanitizeBindings, type Bindings } from '../input/bindings';

export interface Settings {
  preset: PresetName;
  /** null = use the preset's draw distance */
  drawDistanceOverride: number | null;
  /** null = use the preset's FPS cap */
  fpsCapOverride: FpsCap | null;
  dynamicResolution: boolean;
  showPerfOverlay: boolean;
  mouseSensitivity: number;
  invertY: boolean;
  /** Radians per second for keyboard turning (arrow keys). */
  keyboardTurnSpeed: number;
  /** 0..1 */
  masterVolume: number;
  bindings: Bindings;
}

export const SETTINGS_STORAGE_KEY = 'wickfall.settings.v1';

export const LIMITS = {
  drawDistance: { min: 10, max: 100 },
  mouseSensitivity: { min: 0.1, max: 3 },
  keyboardTurnSpeed: { min: 0.5, max: 4 },
  masterVolume: { min: 0, max: 1 },
} as const;

export function defaultSettings(): Settings {
  return {
    preset: 'low',
    drawDistanceOverride: null,
    fpsCapOverride: null,
    dynamicResolution: true,
    showPerfOverlay: true,
    mouseSensitivity: 1,
    invertY: false,
    keyboardTurnSpeed: 2,
    masterVolume: 0.7,
    bindings: { ...DEFAULT_BINDINGS },
  };
}

export function effectiveDrawDistance(s: Settings): number {
  return s.drawDistanceOverride ?? GRAPHICS_PRESETS[s.preset].drawDistance;
}

export function effectiveFpsCap(s: Settings): FpsCap {
  return s.fpsCapOverride ?? GRAPHICS_PRESETS[s.preset].fpsCap;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** Reads settings, validating every field. Corrupt or missing data falls back to defaults. */
export function loadSettings(storage: StorageLike | null): Settings {
  const defaults = defaultSettings();
  let raw: unknown = null;
  try {
    const text = storage?.getItem(SETTINGS_STORAGE_KEY);
    raw = text ? JSON.parse(text) : null;
  } catch {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return defaults;
  const r = raw as Record<string, unknown>;

  return {
    preset: isPresetName(r.preset) ? r.preset : defaults.preset,
    drawDistanceOverride:
      r.drawDistanceOverride === null
        ? null
        : numberIn(r.drawDistanceOverride, LIMITS.drawDistance, null),
    fpsCapOverride: isFpsCap(r.fpsCapOverride) ? r.fpsCapOverride : null,
    dynamicResolution: bool(r.dynamicResolution, defaults.dynamicResolution),
    showPerfOverlay: bool(r.showPerfOverlay, defaults.showPerfOverlay),
    mouseSensitivity:
      numberIn(r.mouseSensitivity, LIMITS.mouseSensitivity, null) ?? defaults.mouseSensitivity,
    invertY: bool(r.invertY, defaults.invertY),
    keyboardTurnSpeed:
      numberIn(r.keyboardTurnSpeed, LIMITS.keyboardTurnSpeed, null) ?? defaults.keyboardTurnSpeed,
    masterVolume: numberIn(r.masterVolume, LIMITS.masterVolume, null) ?? defaults.masterVolume,
    bindings: sanitizeBindings(r.bindings),
  };
}

export function saveSettings(storage: StorageLike | null, settings: Settings): void {
  try {
    storage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage full or blocked (e.g. some managed/incognito profiles): settings just won't persist.
  }
}

/** localStorage can throw on access in locked-down browsers. */
export function browserStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function numberIn(
  v: unknown,
  range: { readonly min: number; readonly max: number },
  fallback: number | null,
): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= range.min && v <= range.max
    ? v
    : fallback;
}
