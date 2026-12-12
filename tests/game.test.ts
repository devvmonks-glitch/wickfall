import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@shared/protocol';
import { RULES } from '@shared/sim/rules';
import type { GloomView, OilCanView, PlayerView, RelicView } from '@shared/stateTypes';
import { Game } from '../server/game';
import { GameState, Gloom, OilCan, Player, Relic } from '../server/state';

// Compile-time check that the server schema still matches what the client reads.
const _views: [PlayerView, RelicView, OilCanView, GloomView] = [new Player(), new Relic(), new OilCan(), new Gloom()];
void _views;

const DT = 1 / 30;

function setup(players = 2) {
  const events: GameEvent[] = [];
  const notices: string[] = [];
  const state = new GameState();
  const game = new Game(state, 42, (e) => events.push(e), (_id, text) => notices.push(text));
  for (let i = 0; i < players; i++) game.addPlayer(`p${i}`, `P${i}`, i);
  return { game, state, events, notices };
}

function at(game: Game, id: string, x: number, z: number) {
  const p = game.state.players.get(id)!;
  p.x = x;
  p.z = z;
  return p;
}

let seq = 0;
const input = (over: Record<string, unknown> = {}) => ({ seq: ++seq, mx: 0, mz: 0, yaw: 0, sprint: false, jump: false, share: false, ...over });

describe('Game', () => {
  it('makes the first player host and hands it over when they leave', () => {
    const { game, state } = setup(2);
    expect(state.hostId).toBe('p0');
    game.removePlayer('p0');
    expect(state.hostId).toBe('p1');
  });

  it('rejects malformed, replayed and non-finite inputs', () => {
    const { game } = setup(1);
    expect(game.queueInput('p0', null)).toBe(false);
    expect(game.queueInput('p0', { seq: 1, mx: NaN, mz: 0, yaw: 0 })).toBe(false);
    expect(game.queueInput('p0', { seq: 1.5, mx: 0, mz: 0, yaw: 0 })).toBe(false);
    expect(game.queueInput('p0', { seq: 5, mx: 0, mz: 0, yaw: 0 })).toBe(true);
    expect(game.queueInput('p0', { seq: 5, mx: 0, mz: 0, yaw: 0 })).toBe(false);
    expect(game.queueInput('p0', { seq: 4, mx: 0, mz: 0, yaw: 0 })).toBe(false);
    expect(game.queueInput('nobody', { seq: 9, mx: 0, mz: 0, yaw: 0 })).toBe(false);
  });

  it('applies at most one input per tick on average (no speed hack by flooding)', () => {
    const { game, state } = setup(1);
    game.startRun(42);
    const p = state.players.get('p0')!;
    const startX = p.x;
    const startZ = p.z;
    // Flood 300 inputs over 30 ticks: only about 30 + a small burst may apply.
    for (let t = 0; t < 30; t++) {
      for (let k = 0; k < 10; k++) game.queueInput('p0', input({ mz: 1, yaw: Math.atan2(p.x, p.z) + Math.PI }));
      game.tick(DT);
    }
    const moved = Math.hypot(p.x - startX, p.z - startZ);
    expect(moved).toBeLessThan(RULES.walkSpeed * (32 * DT) + 0.01);
  });

  it('drains oil off the raft, refills on it, and downs a player at zero', () => {
    const { game, state, events } = setup(2);
    game.startRun(42);
    const p0 = at(game, 'p0', 20, 0);
    game.tick(1);
    expect(p0.oil).toBeLessThan(RULES.oilMax);
    p0.oil = 0.1;
    game.tick(1);
    expect(p0.downed).toBe(true);
    expect(events.some((e) => e.type === 'downed' && e.player === 'p0')).toBe(true);
    const p1 = state.players.get('p1')!;
    p1.oil = 50;
    game.tick(1);
    expect(p1.oil).toBeGreaterThan(50);
  });

  it('picks up a relic, carries it and banks it on the raft', () => {
    const { game, state, events } = setup(1);
    game.startRun(42);
    const [id, relic] = [...state.relics.entries()][0];
    const p = at(game, 'p0', relic.x + 1, relic.z);
    game.interact('p0');
    expect(p.carrying).toBe(id);
    expect(relic.carriedBy).toBe('p0');
    at(game, 'p0', 1, 1);
    game.tick(DT);
    expect(relic.delivered).toBe(true);
    expect(state.haul).toBe(relic.value);
    expect(state.relicsDelivered).toBe(1);
    expect(events.some((e) => e.type === 'deposit')).toBe(true);
  });

  it('drinks an oil can once', () => {
    const { game, state } = setup(1);
    game.startRun(42);
    const can = [...state.oilCans.values()][0];
    const p = at(game, 'p0', can.x, can.z + 0.5);
    p.oil = 30;
    game.interact('p0');
    expect(p.oil).toBe(30 + RULES.oilCanAmount);
    expect(can.taken).toBe(true);
    game.interact('p0');
    expect(p.oil).toBe(30 + RULES.oilCanAmount);
  });

  it('shares flame with a downed teammate until they are revived', () => {
    const { game, state, events } = setup(2);
    game.startRun(42);
    const giver = at(game, 'p0', 20, 0);
    const downed = at(game, 'p1', 21, 0);
    downed.oil = 0;
    downed.downed = true;
    for (let t = 0; t < 30; t++) {
      game.queueInput('p0', input({ share: true }));
      game.queueInput('p1', input());
      game.tick(DT);
    }
    expect(downed.downed).toBe(false);
    expect(giver.oil).toBeLessThan(RULES.oilMax - RULES.reviveOil + 1);
    expect(events.some((e) => e.type === 'revived' && e.player === 'p1' && e.by === 'p0')).toBe(true);
    expect(state.phase).toBe('run');
  });

  it('only casts off when everyone standing is aboard', () => {
    const { game, state, notices } = setup(2);
    game.startRun(42);
    at(game, 'p0', 0.5, 0);
    at(game, 'p1', 30, 0);
    game.interact('p0');
    expect(state.phase).toBe('run');
    expect(notices.length).toBe(1);
    at(game, 'p1', 2, 2);
    state.haul = 77;
    game.interact('p0');
    expect(state.phase).toBe('results');
    expect(state.outcome).toBe('escaped');
    expect(state.haul).toBe(77);
  });

  it('loses the haul when every connected player is down', () => {
    const { game, state } = setup(2);
    game.startRun(42);
    state.haul = 50;
    for (const p of state.players.values()) {
      p.downed = true;
      p.oil = 0;
    }
    game.tick(DT);
    expect(state.outcome).toBe('lost');
    expect(state.haul).toBe(0);
  });

  it('keeps the haul at the tide only if someone standing is on the raft', () => {
    const { game, state } = setup(1);
    game.startRun(42);
    state.haul = 30;
    state.timeLeft = 0.01;
    at(game, 'p0', 1, 0);
    game.tick(DT);
    expect(state.outcome).toBe('tide');
    expect(state.haul).toBe(30);
  });

  it('spawns glooms that hunt players out in the dark', () => {
    const { game, state, events } = setup(1);
    game.startRun(42);
    const p = at(game, 'p0', 40, 0);
    p.oil = 100;
    let sawGloom = false;
    for (let t = 0; t < 30 * 60 && state.phase === 'run'; t++) {
      p.oil = Math.max(p.oil, 10); // keep them standing; low light invites attacks
      game.tick(DT);
      if (state.glooms.size > 0) sawGloom = true;
      if (events.some((e) => e.type === 'hit')) break;
      p.oil = 10;
    }
    expect(sawGloom).toBe(true);
    expect(events.some((e) => e.type === 'hit')).toBe(true);
  });
});
