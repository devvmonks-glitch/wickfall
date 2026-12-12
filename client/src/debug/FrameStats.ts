export interface FrameSummary {
  avgMs: number;
  p50Ms: number;
  p99Ms: number;
  maxMs: number;
  avgFps: number;
  /** FPS equivalent of the average of the slowest 1% of frames. */
  onePercentLowFps: number;
}

export function createFrameSummary(): FrameSummary {
  return { avgMs: 0, p50Ms: 0, p99Ms: 0, maxMs: 0, avgFps: 0, onePercentLowFps: 0 };
}

/**
 * Summarizes the first `count` frame times of `source`. Uses `scratch` (same length or longer)
 * for sorting, so nothing is allocated except a typed-array view.
 */
export function summarizeFrameTimes(
  source: Float32Array,
  count: number,
  scratch: Float32Array,
  out: FrameSummary,
): FrameSummary {
  if (count <= 0) {
    Object.assign(out, createFrameSummary());
    return out;
  }
  const sorted = scratch.subarray(0, count);
  sorted.set(source.subarray(0, count));
  sorted.sort();

  let sum = 0;
  for (let i = 0; i < count; i++) sum += sorted[i];
  const worstCount = Math.max(1, Math.floor(count * 0.01));
  let worstSum = 0;
  for (let i = count - worstCount; i < count; i++) worstSum += sorted[i];

  out.avgMs = sum / count;
  out.p50Ms = sorted[Math.min(count - 1, Math.floor(count * 0.5))];
  out.p99Ms = sorted[Math.min(count - 1, Math.ceil(count * 0.99) - 1)];
  out.maxMs = sorted[count - 1];
  out.avgFps = 1000 / out.avgMs;
  out.onePercentLowFps = 1000 / (worstSum / worstCount);
  return out;
}

/** Rolling window of recent frame intervals (ring buffer, no per-frame allocation). */
export class FrameStats {
  private readonly samples: Float32Array;
  private readonly scratch: Float32Array;
  private count = 0;
  private next = 0;

  constructor(capacity = 240) {
    this.samples = new Float32Array(capacity);
    this.scratch = new Float32Array(capacity);
  }

  get size(): number {
    return this.count;
  }

  push(ms: number): void {
    this.samples[this.next] = ms;
    this.next = (this.next + 1) % this.samples.length;
    if (this.count < this.samples.length) this.count++;
  }

  reset(): void {
    this.count = 0;
    this.next = 0;
  }

  summarize(out: FrameSummary): FrameSummary {
    return summarizeFrameTimes(this.samples, this.count, this.scratch, out);
  }
}
