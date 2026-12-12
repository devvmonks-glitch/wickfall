import { Vector3 } from 'three';
import { GRAPHICS_PRESETS } from '@shared/config/graphicsPresets';
import type { GameEvent, InputMessage, JoinOptions } from '@shared/protocol';
import { FIXED_DT, RULES, lightRadius } from '@shared/sim/rules';
import { generateWorld, type WorldLayout } from '@shared/sim/world';
import type { GameStateView, PlayerView } from '@shared/stateTypes';
import { Sfx } from './audio/Sfx';
import { FrameStats } from './debug/FrameStats';
import { PerfOverlay, type PerfSample } from './debug/PerfOverlay';
import { Input } from './input/Input';
import { Network, type ConnectionStatus } from './net/Network';
import { Prediction } from './net/Prediction';
import { DynamicResolution } from './render/DynamicResolution';
import { EntityView } from './render/EntityView';
import { GameRenderer } from './render/GameRenderer';
import { WorldView } from './render/WorldView';
import {
  browserStorage,
  effectiveDrawDistance,
  effectiveFpsCap,
  loadSettings,
  saveSettings,
  type Settings,
} from './settings/Settings';
import { Hud } from './ui/Hud';
import { MainMenu } from './ui/MainMenu';
import { LobbyPanel, PauseMenu, ResultsPanel } from './ui/RoomPanels';
import { SettingsPanel } from './ui/SettingsPanel';

const MENU_SEED = 20261211;
const MOUSE_RADIANS_PER_PIXEL = 0.0022;
const PITCH_LIMIT = 1.45;
const EYE_HEIGHT = 1.6;
const DOWNED_EYE_HEIGHT = 0.45;
const MAX_STEPS_PER_FRAME = 5;

type Panel = 'menu' | 'settings' | 'lobby' | 'pause' | 'results' | null;

export class App {
  private readonly storage = browserStorage();
  private readonly settings: Settings = loadSettings(this.storage);
  private readonly gr: GameRenderer;
  private readonly world = new WorldView();
  private readonly entities: EntityView;
  private readonly input: Input;
  private readonly net: Network;
  private readonly prediction = new Prediction();
  private readonly sfx = new Sfx();
  private readonly hud = new Hud();
  private readonly stats = new FrameStats(240);
  private readonly perf = new PerfOverlay(this.stats);
  private readonly dynRes = new DynamicResolution();
  private readonly menu: MainMenu;
  private readonly settingsPanel: SettingsPanel;
  private readonly lobby: LobbyPanel;
  private readonly pause: PauseMenu;
  private readonly results: ResultsPanel;

  private layout: WorldLayout = generateWorld(MENU_SEED);
  private inRoom = false;
  private settingsOpen = false;
  private isPrivate: boolean | null = null;
  private yaw = 0;
  private pitch = 0;
  private accumulator = 0;
  private pendingJump = false;
  private stateDirty = false;
  private lastPhase = '';
  /** Take the server's facing on join and at each run start (it places everyone facing outward). */
  private adoptServerYaw = true;
  private lastPanelRefresh = 0;
  private time = 0;
  private readonly renderPos = new Vector3();
  private readonly perfSample: PerfSample;

  constructor(canvas: HTMLCanvasElement) {
    this.gr = new GameRenderer(canvas);
    this.entities = new EntityView(this.world.scene, this.gr.camera);
    this.world.build(this.layout);
    this.input = new Input(canvas, this.settings.bindings);
    this.net = new Network({
      onStatus: (status) => this.onStatus(status),
      onEvent: (event) => this.onGameEvent(event),
      onNotice: (text) => {
        this.hud.toast(text);
        this.sfx.notice();
      },
      onLeft: (reason) => this.onLeft(reason),
      onState: () => this.onStatePatch(),
    });

    const roomCallbacks = {
      onStart: () => {
        this.sfx.unlock();
        this.net.sendStart();
        void this.capturePointer();
      },
      onResume: () => {
        this.sfx.unlock();
        void this.capturePointer();
      },
      onSettings: () => this.openSettings(),
      onLeave: () => void this.net.leave(),
    };
    this.menu = new MainMenu({
      onQuickPlay: () => void this.join((o) => this.net.quickPlay(o), null),
      onCreate: (isPrivate) => void this.join((o) => this.net.createRoom({ ...o, private: isPrivate }), isPrivate),
      onJoinCode: (code) => void this.join((o) => this.net.joinByCode(code, o), null),
      onSettings: () => this.openSettings(),
      listRooms: () => this.net.listRooms(),
    });
    this.settingsPanel = new SettingsPanel(this.settings, this.input, {
      onChange: () => this.applySettings(),
      onBack: () => {
        this.settingsOpen = false;
        this.refreshPanels();
      },
    });
    this.lobby = new LobbyPanel(roomCallbacks);
    this.pause = new PauseMenu(roomCallbacks);
    this.results = new ResultsPanel(roomCallbacks);

    document.body.append(
      this.hud.root,
      this.perf.root,
      this.menu.root,
      this.settingsPanel.root,
      this.lobby.root,
      this.pause.root,
      this.results.root,
    );
    // Any click unlocks audio (browsers require a gesture).
    document.addEventListener('pointerdown', () => this.sfx.unlock(), { capture: true });
    canvas.addEventListener('click', () => {
      if (this.inRoom && this.currentPanel() === null && !this.input.pointerLocked) void this.capturePointer();
    });
    this.input.onPointerLock(() => this.refreshPanels());

    const preset = GRAPHICS_PRESETS[this.settings.preset];
    this.perfSample = {
      cpuMs: 0, drawCalls: 0, triangles: 0, geometries: 0, textures: 0, bufferWidth: 0, bufferHeight: 0,
      renderScale: 1, presetLabel: preset.label, fpsCap: 0, budget: preset.budget,
    };
    this.applySettings();
    this.refreshPanels();
  }

  async start(): Promise<void> {
    this.runLoop();
    if (await this.net.resumeIfPossible()) this.enterRoom(null);
    this.refreshPanels();
  }

  /** The room state, once its first full patch has arrived (fields are undefined before that). */
  private get roomState(): GameStateView | null {
    const state = this.net.state;
    return state && state.players ? state : null;
  }

  // ---------------------------------------------------------------- rooms

  private async join(connect: (options: JoinOptions) => Promise<void>, isPrivate: boolean | null): Promise<void> {
    this.sfx.unlock();
    const profile = this.menu.getProfile();
    this.menu.setBusy(true);
    this.menu.setStatus('Connecting…');
    try {
      await connect({ name: profile.name, colorIndex: profile.colorIndex });
      this.menu.setStatus('');
      this.enterRoom(isPrivate);
    } catch (error) {
      this.menu.setStatus(error instanceof Error ? error.message : String(error), true);
    } finally {
      this.menu.setBusy(false);
    }
  }

  private enterRoom(isPrivate: boolean | null): void {
    this.inRoom = true;
    this.isPrivate = isPrivate;
    this.prediction.reset();
    this.accumulator = 0;
    this.lastPhase = '';
    this.stateDirty = true;
    this.adoptServerYaw = true;
    this.hud.setVisible(true);
    this.refreshPanels();
  }

  private onLeft(reason: string): void {
    this.inRoom = false;
    this.entities.clear();
    this.prediction.reset();
    this.hud.setVisible(false);
    this.layout = generateWorld(MENU_SEED);
    this.world.build(this.layout);
    if (document.pointerLockElement) document.exitPointerLock();
    this.menu.setStatus(reason, reason !== '');
    this.refreshPanels();
  }

  private onStatus(status: ConnectionStatus): void {
    this.hud.setConnection(status, this.net.pingMs);
  }

  private onStatePatch(): void {
    const state = this.roomState;
    if (!state) return;
    this.stateDirty = true;
    if (state.seed !== this.layout.seed) {
      this.layout = generateWorld(state.seed);
      this.world.build(this.layout);
    }
    if (state.phase !== this.lastPhase) {
      const previous = this.lastPhase;
      this.lastPhase = state.phase;
      if (state.phase === 'results' && document.pointerLockElement) document.exitPointerLock();
      if (state.phase === 'run' && previous) {
        this.pause.setStatus('');
        this.adoptServerYaw = true;
      }
      this.refreshPanels();
    }
    this.entities.onPatch(state, this.net.sessionId, performance.now());
  }

  private onGameEvent(event: GameEvent): void {
    const state = this.roomState;
    const me = this.net.sessionId;
    const nameOf = (id: string) => state?.players.get(id)?.name ?? 'Someone';
    const colorOf = (id: string) => state?.players.get(id)?.colorIndex;
    switch (event.type) {
      case 'pickup':
        if (event.player === me) this.sfx.pickup();
        break;
      case 'drop':
        if (event.player === me) this.sfx.drop();
        break;
      case 'deposit':
        this.sfx.deposit();
        this.hud.toast(`${nameOf(event.player)} delivered a relic (+${event.value})`, colorOf(event.player));
        break;
      case 'refill':
        if (event.player === me) this.sfx.refill();
        break;
      case 'hit':
        if (event.player === me) {
          this.sfx.hit();
          this.hud.toast('A gloom drained your lantern!');
        }
        break;
      case 'downed':
        this.sfx.downed();
        this.hud.toast(event.player === me ? 'Your flame went out!' : `${nameOf(event.player)}’s flame went out!`, colorOf(event.player));
        break;
      case 'revived':
        this.sfx.revived();
        this.hud.toast(`${nameOf(event.by)} relit ${event.player === me ? 'your' : `${nameOf(event.player)}’s`} lantern`, colorOf(event.by));
        break;
      case 'runStart':
        this.sfx.bell();
        this.hud.toast('The dive begins. Find relics — keep your flame alive.');
        break;
      case 'runEnd':
        if (event.outcome === 'lost') this.sfx.lose();
        else this.sfx.bell();
        break;
    }
  }

  // ---------------------------------------------------------------- panels

  private currentPanel(): Panel {
    if (this.settingsOpen) return 'settings';
    if (!this.inRoom) return 'menu';
    if (this.input.pointerLocked) return null;
    const phase = this.net.state?.phase;
    if (phase === 'run') return 'pause';
    if (phase === 'results') return 'results';
    return 'lobby';
  }

  private refreshPanels(): void {
    const panel = this.currentPanel();
    this.menu.setVisible(panel === 'menu');
    this.settingsPanel.root.hidden = panel !== 'settings';
    if (panel === 'settings') this.settingsPanel.sync();
    this.lobby.root.hidden = panel !== 'lobby';
    this.pause.root.hidden = panel !== 'pause';
    this.results.root.hidden = panel !== 'results';
    this.updateRoomPanels(true);
  }

  private updateRoomPanels(force: boolean): void {
    const state = this.roomState;
    if (!state || !this.inRoom) return;
    const now = performance.now();
    if (!force && now - this.lastPanelRefresh < 250) return;
    this.lastPanelRefresh = now;
    if (!this.lobby.root.hidden) this.lobby.update(state, this.net.sessionId, this.net.room?.roomId ?? '', this.isPrivate);
    if (!this.results.root.hidden) this.results.update(state, this.net.sessionId);
  }

  private openSettings(): void {
    this.settingsOpen = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.refreshPanels();
  }

  private async capturePointer(): Promise<void> {
    const ok = await this.input.requestPointerLock();
    if (!ok) {
      const message = 'Could not capture the mouse. Wait a second, then try again.';
      this.pause.setStatus(message);
      this.lobby.setStatus(message);
    } else {
      this.pause.setStatus('');
      this.lobby.setStatus('');
    }
  }

  private applySettings(): void {
    const preset = GRAPHICS_PRESETS[this.settings.preset];
    const drawDistance = effectiveDrawDistance(this.settings);
    this.world.setDrawDistance(drawDistance);
    this.entities.setRemoteLightCount(preset.extraLights);
    this.gr.setFarPlane(drawDistance + 5);
    this.gr.setPixelRatioCap(preset.maxPixelRatio);
    this.dynRes.configure(preset.minRenderScale, preset.renderScale, this.settings.dynamicResolution);
    this.gr.setRenderScale(this.dynRes.scale);
    this.input.setBindings(this.settings.bindings);
    this.perf.setVisible(this.settings.showPerfOverlay);
    this.sfx.setVolume(this.settings.masterVolume);
    saveSettings(this.storage, this.settings);
  }

  // ---------------------------------------------------------------- loop

  private runLoop(): void {
    let lastFrame = performance.now();
    let skipNext = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) skipNext = true;
    });
    const frame = (now: number): void => {
      requestAnimationFrame(frame);
      const cap = effectiveFpsCap(this.settings);
      const elapsed = now - lastFrame;
      if (cap > 0 && elapsed < 1000 / cap - 2) return;
      lastFrame = now;
      if (skipNext) {
        skipNext = false;
        this.input.endFrame();
        return;
      }
      const dt = Math.min(elapsed, 100) / 1000;
      const cpuStart = performance.now();
      this.update(dt, now);
      this.gr.render(this.world.scene);
      const cpuMs = performance.now() - cpuStart;
      this.stats.push(elapsed);
      if (elapsed < 250 && this.dynRes.update(elapsed, 1000 / (cap || 60))) this.gr.setRenderScale(this.dynRes.scale);
      this.updatePerf(now, cpuMs, cap);
      this.input.endFrame();
    };
    requestAnimationFrame(frame);
  }

  private update(dt: number, now: number): void {
    this.time += dt;
    if (this.input.wasPressed('togglePerf')) {
      this.settings.showPerfOverlay = !this.settings.showPerfOverlay;
      this.applySettings();
    }
    const state = this.roomState;
    const self = state?.players.get(this.net.sessionId);
    if (this.inRoom && state && self) {
      this.updatePlaying(dt, now, state, self);
    } else {
      this.updateMenuCamera();
      this.world.update(dt, this.gr.camera.position, 32);
    }
  }

  private updatePlaying(dt: number, now: number, state: GameStateView, self: PlayerView): void {
    const locked = this.input.pointerLocked;
    if (locked) {
      const s = this.settings;
      const mouse = MOUSE_RADIANS_PER_PIXEL * s.mouseSensitivity;
      this.yaw -= this.input.mouseDX * mouse;
      this.pitch -= this.input.mouseDY * mouse * (s.invertY ? -1 : 1);
      this.yaw += axis(this.input.isDown('turnLeft'), this.input.isDown('turnRight')) * s.keyboardTurnSpeed * dt;
      this.pitch += axis(this.input.isDown('lookUp'), this.input.isDown('lookDown')) * s.keyboardTurnSpeed * dt;
      this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch));
      if (this.input.wasPressed('jump')) this.pendingJump = true;
      if (this.input.wasPressed('interact')) this.net.sendInteract();
    }

    if (this.adoptServerYaw) {
      this.adoptServerYaw = false;
      this.yaw = self.yaw;
      this.pitch = 0;
    }
    if (this.stateDirty) {
      this.stateDirty = false;
      this.prediction.reconcile(self, this.layout);
    }

    // Fixed-rate simulation: one input per tick, predicted locally and sent to the server.
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      const input = this.buildInput(locked);
      this.prediction.step(input, self, this.layout);
      this.net.sendInput(input);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;

    this.prediction.renderPosition(this.accumulator / FIXED_DT, dt, this.renderPos);
    const cam = this.gr.camera;
    cam.position.set(this.renderPos.x, this.renderPos.y + (self.downed ? DOWNED_EYE_HEIGHT : EYE_HEIGHT), this.renderPos.z);
    cam.rotation.set(this.pitch, this.yaw, self.downed ? 0.25 : 0);

    this.entities.update(state, this.net.sessionId, now, dt, this.renderPos);
    const radius = lightRadius(self.oil, self.downed);
    this.world.update(dt, cam.position, radius * 2.2 + 6);
    this.hud.update(now, state, this.net.sessionId, this.yaw, this.settings.bindings, this.computePrompt(state, self));
    this.hud.setConnection(this.net.status, this.net.pingMs);
    this.updateRoomPanels(false);

    // Continuous audio.
    let closest = Infinity;
    state.glooms.forEach((g) => {
      closest = Math.min(closest, Math.hypot(g.x - this.renderPos.x, g.z - this.renderPos.z));
    });
    const gloomCloseness = closest === Infinity ? 0 : Math.max(0, 1 - closest / 12);
    const lowOil = state.phase === 'run' && !self.downed && self.oil < 25 ? (25 - self.oil) / 25 : 0;
    this.sfx.update(dt, self.sharingWith !== '', gloomCloseness, lowOil);
  }

  private buildInput(locked: boolean): InputMessage {
    const i = this.input;
    const jump = this.pendingJump;
    this.pendingJump = false;
    return {
      seq: this.prediction.nextSeq(),
      mx: locked ? axis(i.isDown('moveRight'), i.isDown('moveLeft')) : 0,
      mz: locked ? axis(i.isDown('moveForward'), i.isDown('moveBack')) : 0,
      yaw: this.yaw,
      sprint: locked && i.isDown('sprint'),
      jump,
      share: locked && i.isDown('share'),
    };
  }

  /** Context hint mirroring the server's interact priority. `{action}` is replaced with the bound key. */
  private computePrompt(state: GameStateView, self: PlayerView): string {
    if (state.phase === 'lobby') return 'Waiting on the raft. Press Esc for the crew menu.';
    if (state.phase !== 'run' || self.downed) return '';
    const p = this.renderPos;
    const onRaft = Math.hypot(p.x, p.z) <= RULES.raftRadius;
    if (self.carrying) return onRaft ? '' : '{interact} drop the relic';
    if (Math.hypot(p.x, p.z) <= RULES.bellRange) return '{interact} ring the bell to cast off (everyone standing must be aboard)';
    let relicValue = -1;
    state.relics.forEach((r) => {
      if (!r.delivered && !r.carriedBy && Math.hypot(r.x - p.x, r.z - p.z) <= RULES.interactRange) relicValue = r.value;
    });
    if (relicValue >= 0) return `{interact} pick up the relic (worth ${relicValue})`;
    let oilNearby = false;
    state.oilCans.forEach((c) => {
      if (!c.taken && Math.hypot(c.x - p.x, c.z - p.z) <= RULES.interactRange) oilNearby = true;
    });
    if (oilNearby) return '{interact} drink the oil';
    let mate = '';
    let mateDowned = false;
    state.players.forEach((other, id) => {
      if (id === this.net.sessionId || !other.connected) return;
      if (Math.hypot(other.x - p.x, other.z - p.z) > RULES.shareRange) return;
      if (other.downed || (!mateDowned && other.oil < self.oil - 10)) {
        mate = other.name;
        mateDowned = other.downed;
      }
    });
    if (mate) return mateDowned ? `${mate} has collapsed — hold {share} to relight them` : `Hold {share} to share your flame with ${mate}`;
    return '';
  }

  private updateMenuCamera(): void {
    const angle = this.time * 0.05;
    const cam = this.gr.camera;
    cam.position.set(Math.cos(angle) * 13, 4.2, Math.sin(angle) * 13);
    cam.lookAt(0, 1.4, 0);
  }

  private updatePerf(now: number, cpuMs: number, cap: number): void {
    const preset = GRAPHICS_PRESETS[this.settings.preset];
    const info = this.gr.renderer.info;
    const size = this.gr.getDrawingBufferSize();
    const s = this.perfSample;
    s.cpuMs = cpuMs;
    s.drawCalls = info.render.calls;
    s.triangles = info.render.triangles;
    s.geometries = info.memory.geometries;
    s.textures = info.memory.textures;
    s.bufferWidth = size.x;
    s.bufferHeight = size.y;
    s.renderScale = this.dynRes.scale;
    s.presetLabel = preset.label;
    s.fpsCap = cap;
    s.budget = preset.budget;
    this.perf.update(now, s);
  }
}

function axis(positive: boolean, negative: boolean): number {
  return (positive ? 1 : 0) - (negative ? 1 : 0);
}
