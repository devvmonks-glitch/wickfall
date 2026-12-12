import { RULES } from '@shared/sim/rules';
import type { GameStateView, PlayerView } from '@shared/stateTypes';
import { keyLabel, type Bindings } from '../input/bindings';
import type { ConnectionStatus } from '../net/Network';
import { el } from './dom';
import { colorCss } from './profile';

const TOAST_MS = 3500;
const UPDATE_MS = 100;

/** In-game overlay. DOM is refreshed ten times a second, not every frame. */
export class Hud {
  readonly root: HTMLElement;
  private readonly timer = el('div', { className: 'hud-timer' });
  private readonly haul = el('div', { className: 'hud-haul' });
  private readonly compass = el('div', { className: 'hud-compass' });
  private readonly compassArrow = el('div', { className: 'arrow', textContent: '▲' });
  private readonly compassLabel = el('div', { className: 'label' });
  private readonly oilFill = el('div', { className: 'fill' });
  private readonly oilText = el('div', { className: 'oil-text' });
  private readonly carry = el('div', { className: 'hud-carry' });
  private readonly prompt = el('div', { className: 'hud-prompt' });
  private readonly team = el('ul', { className: 'hud-team' });
  private readonly toasts = el('div', { className: 'hud-toasts' });
  private readonly connection = el('div', { className: 'hud-connection' });
  private readonly vignette = el('div', { className: 'hud-vignette' });
  private readonly downedBanner = el('div', { className: 'hud-downed', textContent: 'Your flame is out. A teammate must share theirs (hold F beside you).' });
  private lastUpdate = 0;

  constructor() {
    this.compass.append(this.compassArrow, this.compassLabel);
    this.root = el('div', { id: 'hud', hidden: true }, [
      this.vignette,
      el('div', { className: 'hud-top' }, [this.timer, this.haul]),
      this.compass,
      el('div', { className: 'crosshair' }),
      this.team,
      this.toasts,
      this.connection,
      this.downedBanner,
      el('div', { className: 'hud-bottom' }, [
        this.prompt,
        this.carry,
        el('div', { className: 'oil-bar' }, [this.oilFill, this.oilText]),
      ]),
    ]);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  toast(text: string, colorIndex?: number): void {
    const item = el('div', { className: 'toast', textContent: text });
    if (colorIndex !== undefined) item.style.borderLeftColor = colorCss(colorIndex);
    this.toasts.prepend(item);
    while (this.toasts.childElementCount > 5) this.toasts.lastElementChild?.remove();
    window.setTimeout(() => item.remove(), TOAST_MS);
  }

  setConnection(status: ConnectionStatus, pingMs: number): void {
    const text =
      status === 'reconnecting' ? 'Connection lost — reconnecting…' : status === 'connected' ? `${Math.round(pingMs)} ms` : status;
    if (this.connection.textContent !== text) this.connection.textContent = text;
    this.connection.className = `hud-connection ${status === 'connected' ? (pingMs > 200 ? 'warn' : 'ok') : 'bad'}`;
  }

  update(now: number, state: GameStateView, localId: string, cameraYaw: number, bindings: Bindings, prompt: string): void {
    // The vignette follows oil every frame for smoothness; the rest is throttled.
    const self = state.players.get(localId);
    const oil = self?.oil ?? RULES.oilMax;
    this.vignette.style.opacity = self?.downed ? '0.95' : String(Math.max(0, (35 - oil) / 35) * 0.85);
    if (now - this.lastUpdate < UPDATE_MS) return;
    this.lastUpdate = now;

    const running = state.phase === 'run';
    this.timer.hidden = !running;
    this.haul.hidden = !running;
    this.compass.hidden = !self;
    if (running) {
      const t = Math.ceil(state.timeLeft);
      this.timer.textContent = `Tide in ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      this.timer.classList.toggle('urgent', t <= 60);
      this.haul.textContent = `Haul ${state.haul} · ${state.relicsDelivered} relics`;
    }

    if (self) {
      // Compass to the raft. Facing for a yaw is (-sin yaw, -cos yaw), so the yaw that faces the
      // raft (at the origin) from (x, z) is atan2(x, z). Yaw grows when turning left, while CSS
      // rotation grows clockwise, hence cameraYaw - toRaft.
      const toRaft = Math.atan2(self.x, self.z);
      this.compassArrow.style.transform = `rotate(${(cameraYaw - toRaft).toFixed(3)}rad)`;
      const distance = Math.hypot(self.x, self.z);
      this.compassLabel.textContent = distance <= RULES.raftRadius ? 'On the raft' : `Raft ${Math.round(distance)} m`;

      const pct = Math.max(0, Math.min(100, (self.oil / RULES.oilMax) * 100));
      this.oilFill.style.width = `${pct}%`;
      this.oilFill.classList.toggle('low', pct < 25);
      this.oilText.textContent = self.downed ? 'Out' : `Oil ${Math.ceil(self.oil)}`;
      this.downedBanner.hidden = !self.downed || !running;
      const relic = self.carrying ? state.relics.get(self.carrying) : undefined;
      this.carry.textContent = relic ? `Carrying a relic worth ${relic.value} — bring it to the raft` : '';
    }
    this.prompt.textContent = prompt.replace(/\{(\w+)\}/g, (_, action: string) => keyLabel(bindings[action as keyof Bindings] ?? action));

    const items: HTMLElement[] = [];
    state.players.forEach((p, id) => {
      if (id === localId) return;
      items.push(teamRow(p));
    });
    this.team.replaceChildren(...items);
  }
}

function teamRow(p: PlayerView): HTMLElement {
  const dot = el('span', { className: 'dot' });
  dot.style.background = colorCss(p.colorIndex);
  const bar = el('span', { className: 'mini-bar' }, [el('span', { className: 'mini-fill' })]);
  (bar.firstChild as HTMLElement).style.width = `${Math.max(0, Math.min(100, p.oil))}%`;
  const status = !p.connected ? 'reconnecting' : p.downed ? 'DOWN' : p.carrying ? 'carrying' : '';
  return el('li', { className: p.downed ? 'downed' : '' }, [dot, el('span', { textContent: p.name }), bar, el('span', { className: 'muted', textContent: status })]);
}
