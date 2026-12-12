/**
 * Key bindings. Each action maps to one KeyboardEvent.code (physical key, layout independent).
 * Pure functions only, so this file is unit tested without a browser.
 */

export const ACTIONS = [
  'moveForward',
  'moveBack',
  'moveLeft',
  'moveRight',
  'sprint',
  'jump',
  'interact',
  'share',
  'turnLeft',
  'turnRight',
  'lookUp',
  'lookDown',
  'togglePerf',
] as const;

export type Action = (typeof ACTIONS)[number];
export type Bindings = Record<Action, string>;

export const ACTION_LABELS: Readonly<Record<Action, string>> = {
  moveForward: 'Move forward',
  moveBack: 'Move back',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  sprint: 'Sprint',
  jump: 'Jump',
  interact: 'Interact (pick up, drop, drink oil, ring bell)',
  share: 'Share your flame (hold)',
  turnLeft: 'Turn left (keyboard)',
  turnRight: 'Turn right (keyboard)',
  lookUp: 'Look up (keyboard)',
  lookDown: 'Look down (keyboard)',
  togglePerf: 'Toggle performance stats',
};

/**
 * Arrow keys turn the camera so trackpad users never have to aim with the pad.
 * Perf toggle is Backquote, not F3: Chromebook top-row keys send browser actions, not F-keys.
 */
export const DEFAULT_BINDINGS: Readonly<Bindings> = Object.freeze({
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  sprint: 'ShiftLeft',
  jump: 'Space',
  interact: 'KeyE',
  share: 'KeyF',
  turnLeft: 'ArrowLeft',
  turnRight: 'ArrowRight',
  lookUp: 'ArrowUp',
  lookDown: 'ArrowDown',
  togglePerf: 'Backquote',
});

/** Escape is used by the browser to release pointer lock, so it can't be bound. */
export const RESERVED_CODES: ReadonlySet<string> = new Set(['Escape']);

/**
 * Returns new bindings with `action` on `code`. If another action already used `code`,
 * that action takes over `action`'s previous key (swap), so no key is ever bound twice.
 */
export function rebind(bindings: Bindings, action: Action, code: string): Bindings {
  const next: Bindings = { ...bindings };
  if (RESERVED_CODES.has(code)) return next;
  const previous = next[action];
  for (const other of ACTIONS) {
    if (other !== action && next[other] === code) next[other] = previous;
  }
  next[action] = code;
  return next;
}

/** Builds valid bindings from untrusted data (e.g. localStorage), falling back to defaults. */
export function sanitizeBindings(raw: unknown): Bindings {
  let result: Bindings = { ...DEFAULT_BINDINGS };
  if (!raw || typeof raw !== 'object') return result;
  const record = raw as Record<string, unknown>;
  for (const action of ACTIONS) {
    const value = record[action];
    if (typeof value === 'string' && value.length > 0 && value.length <= 32) {
      result = rebind(result, action, value);
    }
  }
  return result;
}

export function buildCodeLookup(bindings: Bindings): Map<string, Action> {
  const lookup = new Map<string, Action>();
  for (const action of ACTIONS) lookup.set(bindings[action], action);
  return lookup;
}

const NAMED_KEYS: Readonly<Record<string, string>> = {
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt',
  AltRight: 'Right Alt',
  MetaLeft: 'Search',
  Space: 'Space',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Backquote: '`',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
};

/** Human-readable label for a KeyboardEvent.code. */
export function keyLabel(code: string): string {
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return NAMED_KEYS[code] ?? code;
}
