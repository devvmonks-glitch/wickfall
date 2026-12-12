import { RULES } from './rules';
import { groundHeight } from './terrain';
import { resolveCollisions, type WorldLayout } from './world';

export interface MoveState {
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
}

export interface MoveInput {
  /** Strafe axis, -1 (left) .. 1 (right). */
  mx: number;
  /** Forward axis, -1 (back) .. 1 (forward). */
  mz: number;
  /** Facing in radians; at 0 the player faces -Z. */
  yaw: number;
  jump: boolean;
}

/**
 * One fixed simulation step. Runs identically on client (prediction) and server (authority),
 * so it must stay deterministic: no randomness, no wall-clock time.
 */
export function stepMovement(
  state: MoveState,
  input: MoveInput,
  dt: number,
  speed: number,
  world: WorldLayout,
): void {
  let forward = clampAxis(input.mz);
  let strafe = clampAxis(input.mx);
  const length = Math.hypot(forward, strafe);
  if (length > 1) {
    forward /= length;
    strafe /= length;
  }
  const sin = Math.sin(input.yaw);
  const cos = Math.cos(input.yaw);
  state.x += (-sin * forward + cos * strafe) * speed * dt;
  state.z += (-cos * forward - sin * strafe) * speed * dt;
  resolveCollisions(world, state, RULES.playerRadius);

  const ground = groundHeight(state.x, state.z);
  if (state.grounded && input.jump) {
    state.grounded = false;
    state.vy = RULES.jumpSpeed;
  }
  if (state.grounded) {
    state.y = ground;
    return;
  }
  state.vy -= RULES.gravity * dt;
  state.y += state.vy * dt;
  if (state.y <= ground) {
    state.y = ground;
    state.vy = 0;
    state.grounded = true;
  }
}

export function clampAxis(v: number): number {
  return Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
}
