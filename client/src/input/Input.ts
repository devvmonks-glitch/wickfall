import { buildCodeLookup, type Action, type Bindings } from './bindings';

/**
 * Keyboard + pointer-lock mouse input mapped to actions.
 * Call `endFrame()` once per processed frame to clear one-shot presses and mouse deltas.
 */
export class Input {
  /** Mouse movement accumulated since the last endFrame(), in CSS pixels. Only while pointer-locked. */
  mouseDX = 0;
  mouseDY = 0;

  private readonly held = new Set<Action>();
  private readonly pressed = new Set<Action>();
  private lookup: Map<string, Action>;
  private captureResolve: ((code: string | null) => void) | null = null;
  private readonly lockListeners: Array<(locked: boolean) => void> = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    bindings: Bindings,
  ) {
    this.lookup = buildCodeLookup(bindings);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearHeld);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  setBindings(bindings: Bindings): void {
    this.lookup = buildCodeLookup(bindings);
    this.clearHeld();
  }

  isDown(action: Action): boolean {
    return this.held.has(action);
  }

  /** True only on the first frame after the key went down. */
  wasPressed(action: Action): boolean {
    return this.pressed.has(action);
  }

  endFrame(): void {
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  /**
   * Must be called from a user gesture (click). Chrome also refuses a re-lock for about a second
   * after the user pressed Escape; the returned promise resolves false in that case.
   */
  async requestPointerLock(): Promise<boolean> {
    try {
      await this.canvas.requestPointerLock();
      return true;
    } catch {
      return false;
    }
  }

  onPointerLock(listener: (locked: boolean) => void): void {
    this.lockListeners.push(listener);
  }

  /** Resolves with the next pressed key code, or null if the user pressed Escape. */
  captureNextKey(): Promise<string | null> {
    this.captureResolve?.(null);
    return new Promise((resolve) => {
      this.captureResolve = resolve;
    });
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.captureResolve) {
      e.preventDefault();
      const resolve = this.captureResolve;
      this.captureResolve = null;
      resolve(e.code === 'Escape' ? null : e.code);
      return;
    }
    if (isFormField(e.target)) return;
    const action = this.lookup.get(e.code);
    if (!action) return;
    // While playing, stop Space from scrolling / clicking focused buttons, etc.
    if (this.pointerLocked || action === 'togglePerf') e.preventDefault();
    if (!e.repeat) this.pressed.add(action);
    this.held.add(action);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const action = this.lookup.get(e.code);
    if (action) this.held.delete(action);
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked) return;
    this.mouseDX += e.movementX;
    this.mouseDY += e.movementY;
  };

  private readonly onPointerLockChange = (): void => {
    const locked = this.pointerLocked;
    if (locked && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (!locked) this.clearHeld();
    for (const listener of this.lockListeners) listener(locked);
  };

  /** Prevents stuck keys when the window loses focus mid-press. */
  private readonly clearHeld = (): void => {
    this.held.clear();
    this.pressed.clear();
  };
}

function isFormField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  );
}
