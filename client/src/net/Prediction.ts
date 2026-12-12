import type { InputMessage } from '@shared/protocol';
import { stepMovement, type MoveState } from '@shared/sim/movement';
import { FIXED_DT, moveSpeed } from '@shared/sim/rules';
import type { WorldLayout } from '@shared/sim/world';
import type { PlayerView } from '@shared/stateTypes';

const MAX_PENDING = 120; // 4 s of inputs at 30 Hz
const SNAP_DISTANCE = 4; // larger corrections teleport instead of sliding
const SMOOTHING_PER_SECOND = 12;

interface Pending {
  input: InputMessage;
}

/**
 * Client-side prediction for the local player: apply our own inputs immediately with the same
 * movement code the server runs, then correct toward the server's answer when it arrives.
 */
export class Prediction {
  /** Simulation state after the latest predicted step. */
  readonly current: MoveState = { x: 0, y: 0, z: 0, vy: 0, grounded: true };
  /** State one step earlier, for smooth rendering between fixed steps. */
  private readonly previous: MoveState = { x: 0, y: 0, z: 0, vy: 0, grounded: true };
  /** Visual-only offset that absorbs corrections and decays to zero. */
  private readonly offset = { x: 0, y: 0, z: 0 };
  private readonly pending: Pending[] = [];
  private seq = 0;
  private initialized = false;

  nextSeq(): number {
    return ++this.seq;
  }

  /** Predicts one fixed step and remembers the input for replay. */
  step(input: InputMessage, self: PlayerView, world: WorldLayout): void {
    copy(this.current, this.previous);
    stepMovement(this.current, self.downed ? { ...input, jump: false } : input, FIXED_DT, speedFor(input, self), world);
    this.pending.push({ input });
    if (this.pending.length > MAX_PENDING) this.pending.shift();
  }

  /** Re-bases on the authoritative state and replays inputs the server hasn't applied yet. */
  reconcile(self: PlayerView, world: WorldLayout): void {
    while (this.pending.length > 0 && this.pending[0].input.seq <= self.lastSeq) this.pending.shift();

    const beforeX = this.current.x;
    const beforeY = this.current.y;
    const beforeZ = this.current.z;
    this.current.x = self.x;
    this.current.y = self.y;
    this.current.z = self.z;
    this.current.vy = self.vy;
    this.current.grounded = self.grounded;
    for (const p of this.pending) {
      stepMovement(this.current, self.downed ? { ...p.input, jump: false } : p.input, FIXED_DT, speedFor(p.input, self), world);
    }

    const dx = beforeX - this.current.x;
    const dy = beforeY - this.current.y;
    const dz = beforeZ - this.current.z;
    if (!this.initialized || dx * dx + dy * dy + dz * dz > SNAP_DISTANCE * SNAP_DISTANCE) {
      this.initialized = true;
      this.offset.x = this.offset.y = this.offset.z = 0;
      copy(this.current, this.previous);
      return;
    }
    // Shift the previous step by the same correction and hide the jump in the visual offset.
    this.previous.x -= dx;
    this.previous.y -= dy;
    this.previous.z -= dz;
    this.offset.x += dx;
    this.offset.y += dy;
    this.offset.z += dz;
  }

  /** Render position: blend between steps by `alpha`, plus the decaying correction offset. */
  renderPosition(alpha: number, dt: number, out: { x: number; y: number; z: number }): void {
    const decay = Math.exp(-SMOOTHING_PER_SECOND * dt);
    this.offset.x *= decay;
    this.offset.y *= decay;
    this.offset.z *= decay;
    out.x = this.previous.x + (this.current.x - this.previous.x) * alpha + this.offset.x;
    out.y = this.previous.y + (this.current.y - this.previous.y) * alpha + this.offset.y;
    out.z = this.previous.z + (this.current.z - this.previous.z) * alpha + this.offset.z;
  }

  reset(): void {
    this.pending.length = 0;
    this.initialized = false;
    this.seq = 0;
  }

  get pendingCount(): number {
    return this.pending.length;
  }
}

function speedFor(input: InputMessage, self: PlayerView): number {
  return moveSpeed({ sprint: input.sprint, carrying: self.carrying !== '', downed: self.downed, oil: self.oil });
}

function copy(from: MoveState, to: MoveState): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  to.vy = from.vy;
  to.grounded = from.grounded;
}
