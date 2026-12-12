import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  DEFAULT_BINDINGS,
  buildCodeLookup,
  keyLabel,
  rebind,
  sanitizeBindings,
} from '../client/src/input/bindings';

describe('rebind', () => {
  it('assigns a free key', () => {
    const b = rebind({ ...DEFAULT_BINDINGS }, 'jump', 'KeyJ');
    expect(b.jump).toBe('KeyJ');
  });

  it('swaps when the key is already used, so no key is bound twice', () => {
    const b = rebind({ ...DEFAULT_BINDINGS }, 'moveForward', 'KeyS');
    expect(b.moveForward).toBe('KeyS');
    expect(b.moveBack).toBe('KeyW');
    const codes = ACTIONS.map((a) => b[a]);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('refuses reserved keys', () => {
    const b = rebind({ ...DEFAULT_BINDINGS }, 'jump', 'Escape');
    expect(b.jump).toBe(DEFAULT_BINDINGS.jump);
  });

  it('does not mutate its input', () => {
    const original = { ...DEFAULT_BINDINGS };
    rebind(original, 'jump', 'KeyJ');
    expect(original.jump).toBe(DEFAULT_BINDINGS.jump);
  });
});

describe('sanitizeBindings', () => {
  it('returns defaults for garbage', () => {
    expect(sanitizeBindings(null)).toEqual(DEFAULT_BINDINGS);
    expect(sanitizeBindings('nope')).toEqual(DEFAULT_BINDINGS);
    expect(sanitizeBindings({ jump: 42 })).toEqual(DEFAULT_BINDINGS);
  });

  it('restores a saved layout including swaps', () => {
    const saved = { ...DEFAULT_BINDINGS, moveForward: 'KeyS', moveBack: 'KeyW', jump: 'KeyJ' };
    expect(sanitizeBindings(saved)).toEqual(saved);
  });

  it('resolves duplicate keys in corrupted data', () => {
    const b = sanitizeBindings({ moveForward: 'KeyQ', moveBack: 'KeyQ' });
    const codes = ACTIONS.map((a) => b[a]);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('buildCodeLookup', () => {
  it('maps every bound code back to its action', () => {
    const lookup = buildCodeLookup({ ...DEFAULT_BINDINGS });
    for (const action of ACTIONS) expect(lookup.get(DEFAULT_BINDINGS[action])).toBe(action);
  });
});

describe('keyLabel', () => {
  it('formats common codes', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Digit3')).toBe('3');
    expect(keyLabel('ShiftLeft')).toBe('Left Shift');
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('NumpadAdd')).toBe('NumpadAdd');
  });
});
