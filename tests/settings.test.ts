import { describe, expect, it } from 'vitest';
import { GRAPHICS_PRESETS, PRESET_ORDER } from '../shared/config/graphicsPresets';
import {
  SETTINGS_STORAGE_KEY,
  defaultSettings,
  effectiveDrawDistance,
  effectiveFpsCap,
  loadSettings,
  saveSettings,
} from '../client/src/settings/Settings';

function memoryStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SETTINGS_STORAGE_KEY, initial);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe('loadSettings', () => {
  it('returns defaults with no storage or no data', () => {
    expect(loadSettings(null)).toEqual(defaultSettings());
    expect(loadSettings(memoryStorage())).toEqual(defaultSettings());
  });

  it('returns defaults for corrupt JSON', () => {
    expect(loadSettings(memoryStorage('{not json'))).toEqual(defaultSettings());
  });

  it('keeps valid fields and replaces invalid ones', () => {
    const s = loadSettings(
      memoryStorage(
        JSON.stringify({ preset: 'potato', mouseSensitivity: 99, invertY: true, fpsCapOverride: 45 }),
      ),
    );
    expect(s.preset).toBe('potato');
    expect(s.invertY).toBe(true);
    expect(s.mouseSensitivity).toBe(defaultSettings().mouseSensitivity);
    expect(s.fpsCapOverride).toBeNull();
  });

  it('round-trips through save', () => {
    const storage = memoryStorage();
    const s = defaultSettings();
    s.preset = 'high';
    s.drawDistanceOverride = 40;
    s.fpsCapOverride = 0;
    s.bindings.jump = 'KeyJ';
    saveSettings(storage, s);
    expect(loadSettings(storage)).toEqual(s);
  });
});

describe('effective values', () => {
  it('fall back to the preset when no override is set', () => {
    const s = defaultSettings();
    s.preset = 'medium';
    expect(effectiveDrawDistance(s)).toBe(GRAPHICS_PRESETS.medium.drawDistance);
    expect(effectiveFpsCap(s)).toBe(GRAPHICS_PRESETS.medium.fpsCap);
    s.drawDistanceOverride = 15;
    expect(effectiveDrawDistance(s)).toBe(15);
  });
});

describe('graphics presets', () => {
  it('get more expensive from potato to high', () => {
    for (let i = 1; i < PRESET_ORDER.length; i++) {
      const lower = GRAPHICS_PRESETS[PRESET_ORDER[i - 1]];
      const higher = GRAPHICS_PRESETS[PRESET_ORDER[i]];
      expect(higher.budget.drawCalls).toBeGreaterThan(lower.budget.drawCalls);
      expect(higher.budget.triangles).toBeGreaterThan(lower.budget.triangles);
      expect(higher.drawDistance).toBeGreaterThan(lower.drawDistance);
      expect(higher.renderScale).toBeGreaterThanOrEqual(lower.renderScale);
    }
  });

  it('never let dynamic resolution go above the preset scale', () => {
    for (const name of PRESET_ORDER) {
      const p = GRAPHICS_PRESETS[name];
      expect(p.minRenderScale).toBeLessThanOrEqual(p.renderScale);
    }
  });
});
