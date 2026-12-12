import type { GameEvent, InputMessage, Outcome } from '../shared/protocol';
import { stepMovement, type MoveState } from '../shared/sim/movement';
import {
  FIXED_DT,
  RULES,
  gloomCourageOil,
  gloomSpawnInterval,
  lightRadius,
  moveSpeed,
} from '../shared/sim/rules';
import {
  generateWorld,
  isClear,
  raftSpawn,
  resolveCollisions,
  type WorldLayout,
} from '../shared/sim/world';
import { mulberry32 } from '../shared/util/random';
import { Gloom, OilCan, Player, Relic, type GameState } from './state';

interface PlayerRuntime {
  inputs: InputMessage[];
  lastQueuedSeq: number;
  /** Token bucket: one input per tick on average, so a client can't move faster by sending more. */
  credits: number;
  sprinting: boolean;
  sharing: boolean;
  /** Ticks since the last applied input; stale sprint/share flags reset after a while. */
  idleTicks: number;
  joinOrder: number;
}

const MAX_QUEUED_INPUTS = 10;
const MAX_INPUT_CREDITS = 4;
const STALE_INPUT_TICKS = 15;

export type EventSink = (event: GameEvent) => void;
export type NoticeSink = (sessionId: string, text: string) => void;

/**
 * All Wickfall rules, independent of Colyseus so they can be unit tested.
 * The room forwards messages here and calls tick() at RULES.tickHz.
 */
export class Game {
  world: WorldLayout;
  private readonly runtime = new Map<string, PlayerRuntime>();
  private readonly rand: () => number;
  private readonly scratch: MoveState = { x: 0, y: 0, z: 0, vy: 0, grounded: true };
  private gloomSpawnTimer = 0;
  private nextGloomId = 1;
  private joinCounter = 0;

  constructor(
    readonly state: GameState,
    seed: number,
    private readonly emit: EventSink = () => {},
    private readonly notify: NoticeSink = () => {},
  ) {
    this.rand = mulberry32(seed ^ 0x9e3779b9);
    this.state.seed = seed;
    this.world = generateWorld(seed);
  }

  addPlayer(sessionId: string, name: string, colorIndex: number): Player {
    const player = new Player();
    player.name = name;
    player.colorIndex = colorIndex;
    const order = this.joinCounter++;
    this.placeOnRaft(player, order);
    this.runtime.set(sessionId, {
      inputs: [],
      lastQueuedSeq: 0,
      credits: 1,
      sprinting: false,
      sharing: false,
      idleTicks: 0,
      joinOrder: order,
    });
    this.state.players.set(sessionId, player);
    if (!this.state.hostId) this.state.hostId = sessionId;
    return player;
  }

  removePlayer(sessionId: string): void {
    const player = this.state.players.get(sessionId);
    if (player) this.dropRelic(player);
    this.state.players.delete(sessionId);
    this.runtime.delete(sessionId);
    for (const other of this.state.players.values()) {
      if (other.sharingWith === sessionId) other.sharingWith = '';
    }
    if (this.state.hostId === sessionId) {
      const next = this.state.players.keys().next();
      this.state.hostId = next.done ? '' : next.value;
    }
  }

  setConnected(sessionId: string, connected: boolean): void {
    const player = this.state.players.get(sessionId);
    if (!player) return;
    player.connected = connected;
    const rt = this.runtime.get(sessionId);
    if (rt) {
      rt.inputs.length = 0;
      rt.sprinting = false;
      rt.sharing = false;
    }
    if (!connected) player.sharingWith = '';
  }

  /** Validates and queues one input. Returns false when rejected. */
  queueInput(sessionId: string, raw: unknown): boolean {
    const rt = this.runtime.get(sessionId);
    if (!rt || !raw || typeof raw !== 'object') return false;
    const m = raw as Record<string, unknown>;
    const seq = m.seq;
    if (typeof seq !== 'number' || !Number.isInteger(seq) || seq <= rt.lastQueuedSeq || seq > 0xffffffff) return false;
    if (!isFiniteNumber(m.mx) || !isFiniteNumber(m.mz) || !isFiniteNumber(m.yaw)) return false;
    rt.lastQueuedSeq = seq;
    rt.inputs.push({
      seq,
      mx: m.mx,
      mz: m.mz,
      yaw: m.yaw,
      sprint: m.sprint === true,
      jump: m.jump === true,
      share: m.share === true,
    });
    if (rt.inputs.length > MAX_QUEUED_INPUTS) rt.inputs.shift(); // client is far ahead; drop oldest
    return true;
  }

  startRun(seed: number): void {
    const s = this.state;
    this.world = generateWorld(seed);
    s.seed = seed;
    s.relics.clear();
    s.oilCans.clear();
    s.glooms.clear();
    this.world.relics.forEach((spot, i) => {
      const relic = new Relic();
      relic.x = spot.x;
      relic.z = spot.z;
      relic.value = spot.value;
      s.relics.set(`r${i}`, relic);
    });
    this.world.oilCans.forEach((spot, i) => {
      const can = new OilCan();
      can.x = spot.x;
      can.z = spot.z;
      s.oilCans.set(`o${i}`, can);
    });
    let i = 0;
    for (const [id, player] of s.players) {
      this.placeOnRaft(player, i++);
      player.oil = RULES.oilMax;
      player.downed = false;
      player.carrying = '';
      player.sharingWith = '';
      player.delivered = 0;
      const rt = this.runtime.get(id);
      if (rt) rt.inputs.length = 0;
    }
    s.phase = 'run';
    s.timeLeft = RULES.runSeconds;
    s.haul = 0;
    s.relicsDelivered = 0;
    s.outcome = '';
    this.gloomSpawnTimer = 12;
    this.emit({ type: 'runStart' });
  }

  interact(sessionId: string): void {
    const s = this.state;
    const player = s.players.get(sessionId);
    if (!player || s.phase !== 'run' || player.downed) return;

    if (player.carrying) {
      this.dropRelic(player);
      this.emit({ type: 'drop', player: sessionId });
      return;
    }
    if (Math.hypot(player.x, player.z) <= RULES.bellRange) {
      this.tryCastOff(sessionId);
      return;
    }
    let bestRelic: string | null = null;
    let bestRelicDist = RULES.interactRange;
    for (const [id, relic] of s.relics) {
      if (relic.delivered || relic.carriedBy) continue;
      const d = Math.hypot(relic.x - player.x, relic.z - player.z);
      if (d <= bestRelicDist) {
        bestRelic = id;
        bestRelicDist = d;
      }
    }
    if (bestRelic) {
      s.relics.get(bestRelic)!.carriedBy = sessionId;
      player.carrying = bestRelic;
      this.emit({ type: 'pickup', player: sessionId });
      return;
    }
    for (const can of s.oilCans.values()) {
      if (can.taken) continue;
      if (Math.hypot(can.x - player.x, can.z - player.z) <= RULES.interactRange) {
        can.taken = true;
        player.oil = Math.min(RULES.oilMax, player.oil + RULES.oilCanAmount);
        this.emit({ type: 'refill', player: sessionId });
        return;
      }
    }
  }

  tick(dt: number): void {
    for (const [id, player] of this.state.players) {
      const rt = this.runtime.get(id);
      if (!rt) continue;
      rt.credits = Math.min(MAX_INPUT_CREDITS, rt.credits + 1);
      let applied = false;
      while (rt.inputs.length > 0 && rt.credits >= 1) {
        rt.credits--;
        this.applyInput(player, rt, rt.inputs.shift()!);
        applied = true;
      }
      rt.idleTicks = applied ? 0 : rt.idleTicks + 1;
      if (rt.idleTicks > STALE_INPUT_TICKS) {
        rt.sprinting = false;
        rt.sharing = false;
      }
      if (player.carrying) {
        const relic = this.state.relics.get(player.carrying);
        if (relic) {
          relic.x = player.x;
          relic.z = player.z;
        }
      }
    }
    if (this.state.phase === 'run') this.runTick(dt);
  }

  private applyInput(player: Player, rt: PlayerRuntime, input: InputMessage): void {
    const ms = this.scratch;
    ms.x = player.x;
    ms.y = player.y;
    ms.z = player.z;
    ms.vy = player.vy;
    ms.grounded = player.grounded;
    const speed = moveSpeed({
      sprint: input.sprint,
      carrying: player.carrying !== '',
      downed: player.downed,
      oil: player.oil,
    });
    stepMovement(ms, player.downed ? { ...input, jump: false } : input, FIXED_DT, speed, this.world);
    player.x = ms.x;
    player.y = ms.y;
    player.z = ms.z;
    player.vy = ms.vy;
    player.grounded = ms.grounded;
    player.yaw = input.yaw;
    player.lastSeq = input.seq;
    rt.sprinting = input.sprint && (input.mx !== 0 || input.mz !== 0);
    rt.sharing = input.share;
  }

  private runTick(dt: number): void {
    const s = this.state;
    s.timeLeft = Math.max(0, s.timeLeft - dt);
    const progress = 1 - s.timeLeft / RULES.runSeconds;

    for (const [id, player] of s.players) {
      if (!player.connected || player.downed) continue;
      const rt = this.runtime.get(id)!;
      if (onRaft(player)) {
        // The raft's brazier slowly refills lanterns: a reason to come back.
        player.oil = Math.min(RULES.oilMax, player.oil + 4 * dt);
      } else {
        const drain = rt.sprinting ? RULES.oilSprintDrainPerSecond : RULES.oilDrainPerSecond;
        player.oil = Math.max(0, player.oil - drain * dt);
        if (player.oil <= 0) this.down(id, player);
      }
    }

    this.updateSharing(dt);
    this.updateDeposits();
    this.updateGlooms(dt, progress);
    this.checkEnd();
  }

  private updateSharing(dt: number): void {
    const s = this.state;
    for (const [id, giver] of s.players) {
      const rt = this.runtime.get(id)!;
      giver.sharingWith = '';
      if (!rt.sharing || giver.downed || !giver.connected || giver.oil <= RULES.shareMinGiverOil) continue;
      // Prefer a downed teammate in range, otherwise the nearest one.
      let targetId = '';
      let bestScore = Infinity;
      for (const [otherId, other] of s.players) {
        if (otherId === id || !other.connected || other.oil >= RULES.oilMax) continue;
        const d = Math.hypot(other.x - giver.x, other.z - giver.z);
        if (d > RULES.shareRange) continue;
        const score = d - (other.downed ? 100 : 0);
        if (score < bestScore) {
          bestScore = score;
          targetId = otherId;
        }
      }
      if (!targetId) continue;
      const target = s.players.get(targetId)!;
      const amount = Math.min(
        RULES.shareRatePerSecond * dt,
        giver.oil - RULES.shareMinGiverOil,
        RULES.oilMax - target.oil,
      );
      if (amount <= 0) continue;
      giver.oil -= amount;
      target.oil += amount;
      giver.sharingWith = targetId;
      if (target.downed && target.oil >= RULES.reviveOil) {
        target.downed = false;
        this.emit({ type: 'revived', player: targetId, by: id });
      }
    }
  }

  private updateDeposits(): void {
    const s = this.state;
    for (const [id, player] of s.players) {
      if (!player.carrying || !onRaft(player)) continue;
      const relic = s.relics.get(player.carrying);
      player.carrying = '';
      if (!relic) continue;
      relic.carriedBy = '';
      relic.delivered = true;
      relic.x = 0;
      relic.z = 0;
      s.haul += relic.value;
      s.relicsDelivered += 1;
      player.delivered += 1;
      this.emit({ type: 'deposit', player: id, value: relic.value });
    }
  }

  private updateGlooms(dt: number, progress: number): void {
    const s = this.state;
    const courage = gloomCourageOil(progress);
    const remove: string[] = [];

    for (const [gid, gloom] of s.glooms) {
      let targetId = '';
      let target: Player | null = null;
      let best = Infinity;
      for (const [pid, p] of s.players) {
        if (!p.connected || p.downed || onRaft(p)) continue;
        const d = Math.hypot(p.x - gloom.x, p.z - gloom.z);
        if (d < best) {
          best = d;
          target = p;
          targetId = pid;
        }
      }
      if (!target || best > RULES.gloomDespawnDistance) {
        remove.push(gid);
        continue;
      }
      const dx = target.x - gloom.x;
      const dz = target.z - gloom.z;
      const d = Math.max(best, 1e-4);
      // A bright lantern drives glooms back to the edge of its light; a dim one invites a charge.
      const fleeing = target.oil > courage && d < lightRadius(target.oil, target.downed);
      gloom.fleeing = fleeing;
      if (!fleeing && d < RULES.gloomContactRange) {
        target.oil = Math.max(0, target.oil - RULES.gloomOilDamage);
        this.emit({ type: 'hit', player: targetId });
        if (target.oil <= 0) this.down(targetId, target);
        remove.push(gid);
        continue;
      }
      const speed = (fleeing ? -RULES.gloomFleeSpeed : RULES.gloomSpeed) * dt;
      gloom.x += (dx / d) * speed;
      gloom.z += (dz / d) * speed;
      // The raft's light is sacred ground.
      const fromCenter = Math.hypot(gloom.x, gloom.z);
      const keepOut = RULES.raftRadius + 1.5;
      if (fromCenter < keepOut && fromCenter > 1e-4) {
        gloom.x *= keepOut / fromCenter;
        gloom.z *= keepOut / fromCenter;
      }
      resolveCollisions(this.world, gloom, 0.35);
    }
    for (const id of remove) s.glooms.delete(id);

    this.gloomSpawnTimer -= dt;
    if (this.gloomSpawnTimer > 0) return;
    this.gloomSpawnTimer = gloomSpawnInterval(progress);
    if (s.glooms.size >= RULES.gloomMax) return;
    const candidates = [...s.players.values()].filter((p) => p.connected && !p.downed && !onRaft(p));
    if (candidates.length === 0) return;
    const victim = candidates[Math.floor(this.rand() * candidates.length)];
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = this.rand() * Math.PI * 2;
      const dist = 16 + this.rand() * 6;
      const x = victim.x + Math.cos(angle) * dist;
      const z = victim.z + Math.sin(angle) * dist;
      if (Math.hypot(x, z) < RULES.raftRadius + 4 || !isClear(this.world, x, z, 0.5)) continue;
      const lit = [...s.players.values()].some(
        (p) => Math.hypot(p.x - x, p.z - z) < lightRadius(p.oil, p.downed) + 2,
      );
      if (lit) continue;
      const gloom = new Gloom();
      gloom.x = x;
      gloom.z = z;
      s.glooms.set(`g${this.nextGloomId++}`, gloom);
      return;
    }
  }

  private checkEnd(): void {
    const s = this.state;
    let connected = 0;
    let standing = 0;
    let standingOnRaft = 0;
    for (const p of s.players.values()) {
      if (!p.connected) continue;
      connected++;
      if (!p.downed) {
        standing++;
        if (onRaft(p)) standingOnRaft++;
      }
    }
    if (connected > 0 && standing === 0) {
      this.endRun('lost');
    } else if (s.timeLeft <= 0) {
      this.endRun(standingOnRaft > 0 ? 'tide' : 'lost');
    }
  }

  private tryCastOff(sessionId: string): void {
    for (const p of this.state.players.values()) {
      if (p.connected && !p.downed && !onRaft(p)) {
        this.notify(sessionId, 'Everyone still standing must be on the raft to cast off.');
        return;
      }
    }
    this.endRun('escaped');
  }

  private endRun(outcome: Outcome): void {
    const s = this.state;
    for (const p of s.players.values()) {
      this.dropRelic(p);
      p.sharingWith = '';
    }
    if (outcome === 'lost') s.haul = 0;
    s.glooms.clear();
    s.outcome = outcome;
    s.phase = 'results';
    this.emit({ type: 'runEnd', outcome });
  }

  private down(sessionId: string, player: Player): void {
    if (player.downed) return;
    player.downed = true;
    player.oil = 0;
    player.sharingWith = '';
    this.dropRelic(player);
    this.emit({ type: 'downed', player: sessionId });
  }

  private dropRelic(player: Player): void {
    if (!player.carrying) return;
    const relic = this.state.relics.get(player.carrying);
    if (relic) {
      relic.carriedBy = '';
      relic.x = player.x;
      relic.z = player.z;
    }
    player.carrying = '';
  }

  private placeOnRaft(player: Player, index: number): void {
    const spot = raftSpawn(index % 6);
    player.x = spot.x;
    player.z = spot.z;
    player.y = 0;
    player.vy = 0;
    player.grounded = true;
    player.yaw = Math.atan2(-spot.x, -spot.z); // face outward (facing = (-sin yaw, -cos yaw))
  }
}

function onRaft(p: { x: number; z: number }): boolean {
  return Math.hypot(p.x, p.z) <= RULES.raftRadius;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
