import { GRAPHICS_PRESETS, PRESET_ORDER, type FpsCap } from '@shared/config/graphicsPresets';
import {
  ACTIONS,
  ACTION_LABELS,
  DEFAULT_BINDINGS,
  keyLabel,
  rebind,
  type Action,
} from '../input/bindings';
import type { Input } from '../input/Input';
import {
  LIMITS,
  effectiveDrawDistance,
  effectiveFpsCap,
  type Settings,
} from '../settings/Settings';
import { el } from './dom';

export interface SettingsPanelCallbacks {
  onChange(): void;
  onPlay(): void;
  onRunBenchmark(): void;
}

/**
 * Pause menu + settings. Shown whenever the mouse is not captured.
 * Mutates the shared Settings object, then calls onChange().
 */
export class SettingsPanel {
  readonly root: HTMLElement;
  private readonly status = el('p', { className: 'status' });
  private readonly presetButtons = new Map<string, HTMLButtonElement>();
  private readonly drawDistance = rangeInput(LIMITS.drawDistance.min, LIMITS.drawDistance.max, 5);
  private readonly drawDistanceValue = el('span', { className: 'value' });
  private readonly fpsCap = el('select');
  private readonly dynamicResolution = el('input', { type: 'checkbox' });
  private readonly showPerf = el('input', { type: 'checkbox' });
  private readonly sensitivity = rangeInput(
    LIMITS.mouseSensitivity.min,
    LIMITS.mouseSensitivity.max,
    0.05,
  );
  private readonly sensitivityValue = el('span', { className: 'value' });
  private readonly invertY = el('input', { type: 'checkbox' });
  private readonly turnSpeed = rangeInput(
    LIMITS.keyboardTurnSpeed.min,
    LIMITS.keyboardTurnSpeed.max,
    0.1,
  );
  private readonly turnSpeedValue = el('span', { className: 'value' });
  private readonly bindingButtons = new Map<Action, HTMLButtonElement>();
  private capturing: Action | null = null;

  constructor(
    private readonly settings: Settings,
    private readonly input: Input,
    private readonly callbacks: SettingsPanelCallbacks,
  ) {
    const presetRow = el('div', { className: 'button-row' });
    for (const name of PRESET_ORDER) {
      const button = el('button', {
        className: 'preset',
        textContent: GRAPHICS_PRESETS[name].label,
        onclick: () => {
          this.settings.preset = name;
          this.settings.drawDistanceOverride = null;
          this.settings.fpsCapOverride = null;
          this.changed();
        },
      });
      this.presetButtons.set(name, button);
      presetRow.append(button);
    }

    for (const [value, label] of [
      ['30', '30 FPS'],
      ['60', '60 FPS'],
      ['0', 'Unlimited'],
    ] as const) {
      this.fpsCap.append(el('option', { value, textContent: label }));
    }

    this.drawDistance.oninput = () => {
      this.settings.drawDistanceOverride = Number(this.drawDistance.value);
      this.changed();
    };
    this.fpsCap.onchange = () => {
      this.settings.fpsCapOverride = Number(this.fpsCap.value) as FpsCap;
      this.changed();
    };
    this.dynamicResolution.onchange = () => {
      this.settings.dynamicResolution = this.dynamicResolution.checked;
      this.changed();
    };
    this.showPerf.onchange = () => {
      this.settings.showPerfOverlay = this.showPerf.checked;
      this.changed();
    };
    this.sensitivity.oninput = () => {
      this.settings.mouseSensitivity = Number(this.sensitivity.value);
      this.changed();
    };
    this.invertY.onchange = () => {
      this.settings.invertY = this.invertY.checked;
      this.changed();
    };
    this.turnSpeed.oninput = () => {
      this.settings.keyboardTurnSpeed = Number(this.turnSpeed.value);
      this.changed();
    };

    const bindingList = el('div', { className: 'bindings' });
    for (const action of ACTIONS) {
      const button = el('button', {
        className: 'key',
        onclick: () => void this.captureBinding(action),
      });
      this.bindingButtons.set(action, button);
      bindingList.append(el('label', {}, [ACTION_LABELS[action]]), button);
    }

    this.root = el('div', { className: 'panel', id: 'settings-panel' }, [
      el('h1', { textContent: 'WICKFALL' }),
      el('p', { className: 'subtitle', textContent: 'Phase 2 test scene — not the game yet' }),
      el('button', {
        className: 'play',
        textContent: 'Play',
        onclick: () => this.callbacks.onPlay(),
      }),
      this.status,
      el('h2', { textContent: 'Graphics' }),
      presetRow,
      row('Render distance', this.drawDistance, this.drawDistanceValue),
      row('Frame rate cap', this.fpsCap),
      row('Dynamic resolution', this.dynamicResolution),
      row('Performance stats', this.showPerf),
      el('h2', { textContent: 'Controls' }),
      row('Mouse / trackpad sensitivity', this.sensitivity, this.sensitivityValue),
      row('Invert look up/down', this.invertY),
      row('Keyboard turn speed', this.turnSpeed, this.turnSpeedValue),
      bindingList,
      el('button', {
        className: 'secondary',
        textContent: 'Reset key bindings',
        onclick: () => {
          this.settings.bindings = { ...DEFAULT_BINDINGS };
          this.changed();
        },
      }),
      el('h2', { textContent: 'Tools' }),
      el('button', {
        className: 'secondary',
        textContent: 'Run 60-second benchmark',
        onclick: () => this.callbacks.onRunBenchmark(),
      }),
      el('p', {
        className: 'hint',
        textContent:
          'Click Play to capture the mouse. WASD to move, Space to jump, arrow keys to turn without a mouse. Esc pauses.',
      }),
    ]);
    this.sync();
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (visible) this.sync();
  }

  setStatus(message: string): void {
    this.status.textContent = message;
  }

  /** Copies current settings into the form controls. */
  sync(): void {
    for (const [name, button] of this.presetButtons) {
      button.classList.toggle('active', name === this.settings.preset);
    }
    const dd = effectiveDrawDistance(this.settings);
    this.drawDistance.value = String(dd);
    this.drawDistanceValue.textContent = `${dd} m`;
    this.fpsCap.value = String(effectiveFpsCap(this.settings));
    this.dynamicResolution.checked = this.settings.dynamicResolution;
    this.showPerf.checked = this.settings.showPerfOverlay;
    this.sensitivity.value = String(this.settings.mouseSensitivity);
    this.sensitivityValue.textContent = this.settings.mouseSensitivity.toFixed(2);
    this.invertY.checked = this.settings.invertY;
    this.turnSpeed.value = String(this.settings.keyboardTurnSpeed);
    this.turnSpeedValue.textContent = this.settings.keyboardTurnSpeed.toFixed(1);
    for (const [action, button] of this.bindingButtons) {
      button.textContent =
        this.capturing === action ? 'Press a key… (Esc cancels)' : keyLabel(this.settings.bindings[action]);
      button.classList.toggle('capturing', this.capturing === action);
    }
  }

  private async captureBinding(action: Action): Promise<void> {
    this.capturing = action;
    this.sync();
    const code = await this.input.captureNextKey();
    if (this.capturing !== action) return; // a different capture replaced this one
    this.capturing = null;
    if (code) this.settings.bindings = rebind(this.settings.bindings, action, code);
    this.changed();
  }

  private changed(): void {
    this.callbacks.onChange();
    this.sync();
  }
}

function rangeInput(min: number, max: number, step: number): HTMLInputElement {
  return el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
}

function row(label: string, ...controls: HTMLElement[]): HTMLElement {
  return el('div', { className: 'row' }, [el('label', { textContent: label }), ...controls]);
}
