/**
 * Snapshot buffer for one remote entity. Rendering happens `delayMs` in the past so there are
 * always two snapshots to blend between, hiding the 20 Hz update rate and network jitter.
 */
export interface Sample {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const CAPACITY = 8;

export class Interpolator {
  private readonly times = new Float64Array(CAPACITY);
  private readonly values: Sample[] = Array.from({ length: CAPACITY }, () => ({ x: 0, y: 0, z: 0, yaw: 0 }));
  private count = 0;
  private head = 0; // index of the newest sample

  push(time: number, x: number, y: number, z: number, yaw: number): void {
    // Skip duplicate snapshots so a still entity doesn't fill the buffer with identical points.
    if (this.count > 0) {
      const last = this.values[this.head];
      if (last.x === x && last.y === y && last.z === z && last.yaw === yaw) {
        this.times[this.head] = time;
        return;
      }
    }
    this.head = (this.head + 1) % CAPACITY;
    this.times[this.head] = time;
    const v = this.values[this.head];
    v.x = x;
    v.y = y;
    v.z = z;
    v.yaw = yaw;
    if (this.count < CAPACITY) this.count++;
  }

  /** Writes the interpolated state at `time` into `out`. Returns false if empty. */
  sample(time: number, out: Sample): boolean {
    if (this.count === 0) return false;
    let newer = this.head;
    for (let i = 0; i < this.count - 1; i++) {
      const older = (newer - 1 + CAPACITY) % CAPACITY;
      if (this.times[older] <= time) {
        const t0 = this.times[older];
        const t1 = this.times[newer];
        const a = t1 > t0 ? Math.min(1, Math.max(0, (time - t0) / (t1 - t0))) : 1;
        const v0 = this.values[older];
        const v1 = this.values[newer];
        out.x = v0.x + (v1.x - v0.x) * a;
        out.y = v0.y + (v1.y - v0.y) * a;
        out.z = v0.z + (v1.z - v0.z) * a;
        out.yaw = lerpAngle(v0.yaw, v1.yaw, a);
        return true;
      }
      newer = older;
    }
    // Asked for a time older than everything buffered: use the oldest sample.
    Object.assign(out, this.values[newer]);
    return true;
  }

  /** Jump straight to a position (teleport, first snapshot). */
  reset(time: number, x: number, y: number, z: number, yaw: number): void {
    this.count = 0;
    this.push(time, x, y, z, yaw);
  }
}

export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
