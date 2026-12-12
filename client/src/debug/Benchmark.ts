import type { Vector3 } from 'three';
import { groundHeight } from '../render/TestScene';
import { createFrameSummary, summarizeFrameTimes, type FrameSummary } from './FrameStats';
import { usedHeapMB } from './PerfOverlay';

export type BenchmarkPhase = 'warmup' | 'running' | 'done';

export interface BenchmarkResult {
  durationSec: number;
  frames: number;
  frame: FrameSummary;
  avgCpuMs: number;
  maxDrawCalls: number;
  maxTriangles: number;
  peakHeapMB: number | null;
}

export interface BenchmarkEnvironment {
  date: string;
  preset: string;
  fpsCap: number;
  drawDistance: number;
  renderScale: number;
  resolution: string;
  objects: number;
  gpu: string;
  userAgent: string;
}

const MAX_FPS_RECORDED = 240;

/**
 * Flies the camera along a fixed figure-eight through the scene so runs are comparable
 * between devices. Dynamic resolution is turned off by main.ts while this runs.
 */
export class Benchmark {
  private phase: BenchmarkPhase = 'warmup';
  private elapsed = 0;
  private pathTime = 0;
  private frames = 0;
  private readonly frameTimes: Float32Array;
  private cpuSum = 0;
  private maxDrawCalls = 0;
  private maxTriangles = 0;
  private peakHeap: number | null = null;

  constructor(
    readonly durationSec = 60,
    readonly warmupSec = 3,
  ) {
    this.frameTimes = new Float32Array(Math.ceil(durationSec * MAX_FPS_RECORDED));
  }

  get currentPhase(): BenchmarkPhase {
    return this.phase;
  }

  get secondsLeft(): number {
    return Math.max(0, this.warmupSec + this.durationSec - this.elapsed);
  }

  /** Call once per rendered frame with that frame's measurements. */
  record(dt: number, frameMs: number, cpuMs: number, drawCalls: number, triangles: number): BenchmarkPhase {
    if (this.phase === 'done') return this.phase;
    this.elapsed += frameMs / 1000; // wall clock: a 60 s run takes 60 s even on a slow device
    this.pathTime += dt; // capped step keeps camera motion smooth after a hitch
    if (this.phase === 'warmup') {
      if (this.elapsed >= this.warmupSec) this.phase = 'running';
      return this.phase;
    }
    if (this.frames < this.frameTimes.length) this.frameTimes[this.frames++] = frameMs;
    this.cpuSum += cpuMs;
    this.maxDrawCalls = Math.max(this.maxDrawCalls, drawCalls);
    this.maxTriangles = Math.max(this.maxTriangles, triangles);
    const heap = usedHeapMB();
    if (heap !== null) this.peakHeap = Math.max(this.peakHeap ?? 0, heap);
    if (this.elapsed >= this.warmupSec + this.durationSec) this.phase = 'done';
    return this.phase;
  }

  /** Writes the camera position and look target for the current moment on the path. */
  pose(position: Vector3, target: Vector3): void {
    poseAt(this.pathTime, position);
    poseAt(this.pathTime + 0.4, target);
    target.y = position.y - 0.3;
  }

  result(): BenchmarkResult {
    const scratch = new Float32Array(this.frames);
    return {
      durationSec: this.durationSec,
      frames: this.frames,
      frame: summarizeFrameTimes(this.frameTimes, this.frames, scratch, createFrameSummary()),
      avgCpuMs: this.frames > 0 ? this.cpuSum / this.frames : 0,
      maxDrawCalls: this.maxDrawCalls,
      maxTriangles: this.maxTriangles,
      peakHeapMB: this.peakHeap,
    };
  }
}

/** Lemniscate of Gerono, 45 m wide, one loop every ~50 s. */
function poseAt(t: number, out: Vector3): void {
  const theta = t * 0.125;
  const x = 45 * Math.sin(theta);
  const z = 45 * Math.sin(theta) * Math.cos(theta);
  out.set(x, groundHeight(x, z) + 1.6, z);
}

/** Markdown block ready to paste into docs/test-devices.md. */
export function formatBenchmarkMarkdown(r: BenchmarkResult, env: BenchmarkEnvironment): string {
  const f = r.frame;
  return [
    `### Benchmark — ${env.date}`,
    '',
    '| Metric | Value |',
    '|---|---|',
    `| Preset | ${env.preset} (cap ${env.fpsCap || 'none'}, draw distance ${env.drawDistance} m) |`,
    `| Resolution | ${env.resolution} (scale ${env.renderScale.toFixed(2)}, dynamic resolution off) |`,
    `| Objects | ${env.objects} |`,
    `| Duration | ${r.durationSec} s, ${r.frames} frames |`,
    `| Average FPS | ${f.avgFps.toFixed(1)} |`,
    `| 1% low FPS | ${f.onePercentLowFps.toFixed(1)} |`,
    `| Frame time p50 / p99 / max | ${f.p50Ms.toFixed(1)} / ${f.p99Ms.toFixed(1)} / ${f.maxMs.toFixed(1)} ms |`,
    `| Average CPU (JS) | ${r.avgCpuMs.toFixed(2)} ms |`,
    `| Max draw calls | ${r.maxDrawCalls} |`,
    `| Max triangles | ${r.maxTriangles} |`,
    `| Peak JS heap | ${r.peakHeapMB === null ? 'n/a' : `${r.peakHeapMB.toFixed(0)} MB`} |`,
    `| GPU | ${env.gpu} |`,
    `| User agent | ${env.userAgent} |`,
  ].join('\n');
}
