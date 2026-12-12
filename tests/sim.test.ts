import { describe, expect, it } from 'vitest';
import { FIXED_DT, RULES, gloomCourageOil, lightRadius, moveSpeed } from '@shared/sim/rules';
import { WORLD_RADIUS } from '@shared/sim/terrain';
import { stepMovement, type MoveState } from '@shared/sim/movement';
import { generateWorld, isClear, raftSpawn } from '@shared/sim/world';
import { Interpolator, lerpAngle } from '../client/src/net/Interpolator';

describe('generateWorld', () => {
  it('is deterministic for a seed (client and server must build the same map)', () => {
    expect(generateWorld(1234)).toEqual(generateWorld(1234));
    expect(generateWorld(1234).props).not.toEqual(generateWorld(4321).props);
  });

  it('keeps the raft area clear and everything inside the world', () => {
    for (const seed of [1, 99, 20261211]) {
      const world = generateWorld(seed);
      expect(world.relics.length).toBeGreaterThan(10);
      expect(world.oilCans.length).toBeGreaterThan(5);
      for (const c of world.colliders) expect(Math.hypot(c.x, c.z)).toBeGreaterThan(RULES.raftRadius + 1);
      for (const r of [...world.relics, ...world.oilCans]) {
        expect(Math.hypot(r.x, r.z)).toBeLessThan(WORLD_RADIUS);
        expect(isClear(world, r.x, r.z, 0.3)).toBe(true);
      }
      for (let i = 0; i < 6; i++) {
        const s = raftSpawn(i);
        expect(Math.hypot(s.x, s.z)).toBeLessThan(RULES.raftRadius);
      }
    }
  });
});

describe('stepMovement', () => {
  const world = generateWorld(7);
  const fresh = (): MoveState => ({ x: 0, y: 0, z: 0, vy: 0, grounded: true });

  it('moves forward along -Z at yaw 0 at the given speed', () => {
    const s = fresh();
    for (let i = 0; i < 30; i++) stepMovement(s, { mx: 0, mz: 1, yaw: 0, jump: false }, FIXED_DT, 4, world);
    expect(s.z).toBeCloseTo(-4, 1);
    expect(Math.abs(s.x)).toBeLessThan(1e-6);
  });

  it('clamps oversized inputs so a modified client cannot move faster', () => {
    const normal = fresh();
    const cheat = fresh();
    stepMovement(normal, { mx: 1, mz: 1, yaw: 0.3, jump: false }, FIXED_DT, 4, world);
    stepMovement(cheat, { mx: 50, mz: 50, yaw: 0.3, jump: false }, FIXED_DT, 4, world);
    expect(cheat.x).toBeCloseTo(normal.x, 6);
    expect(cheat.z).toBeCloseTo(normal.z, 6);
    expect(Math.hypot(normal.x, normal.z)).toBeLessThanOrEqual(4 * FIXED_DT + 1e-9);
  });

  it('jumps and lands again', () => {
    const s = fresh();
    stepMovement(s, { mx: 0, mz: 0, yaw: 0, jump: true }, FIXED_DT, 4, world);
    expect(s.grounded).toBe(false);
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      stepMovement(s, { mx: 0, mz: 0, yaw: 0, jump: false }, FIXED_DT, 4, world);
      peak = Math.max(peak, s.y);
    }
    expect(peak).toBeGreaterThan(0.5);
    expect(s.grounded).toBe(true);
  });

  it('never ends up inside a collider or outside the world', () => {
    const s = fresh();
    for (let i = 0; i < 30 * 40; i++) {
      stepMovement(s, { mx: 0.3, mz: 1, yaw: i * 0.003, jump: false }, FIXED_DT, 6.5, world);
      for (const c of world.colliders) {
        expect(Math.hypot(s.x - c.x, s.z - c.z)).toBeGreaterThan(c.r + RULES.playerRadius - 0.1);
      }
      expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(WORLD_RADIUS + 1e-6);
    }
  });
});

describe('rules', () => {
  it('makes glooms braver as the tide nears', () => {
    expect(gloomCourageOil(1)).toBeGreaterThan(gloomCourageOil(0));
  });

  it('shrinks the light with oil', () => {
    expect(lightRadius(100, false)).toBeGreaterThan(lightRadius(20, false));
    expect(lightRadius(100, true)).toBeLessThan(lightRadius(0, false));
  });

  it('slows carriers and downed players', () => {
    const base = { sprint: false, carrying: false, downed: false, oil: 50 };
    expect(moveSpeed({ ...base, sprint: true })).toBeGreaterThan(moveSpeed(base));
    expect(moveSpeed({ ...base, carrying: true })).toBeLessThan(moveSpeed(base));
    expect(moveSpeed({ ...base, downed: true })).toBe(RULES.downedSpeed);
  });
});

describe('Interpolator', () => {
  it('blends between snapshots and holds the oldest for earlier times', () => {
    const interp = new Interpolator();
    interp.push(0, 0, 0, 0, 0);
    interp.push(100, 10, 0, 0, 0);
    const out = { x: 0, y: 0, z: 0, yaw: 0 };
    interp.sample(50, out);
    expect(out.x).toBeCloseTo(5);
    interp.sample(-20, out);
    expect(out.x).toBe(0);
    interp.sample(500, out);
    expect(out.x).toBe(10);
  });

  it('turns the short way around', () => {
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
  });
});
