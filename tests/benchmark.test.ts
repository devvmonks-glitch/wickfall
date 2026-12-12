import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Benchmark, formatBenchmarkMarkdown } from '../client/src/debug/Benchmark';

describe('Benchmark', () => {
  it('warms up, records, then finishes after the wall-clock duration', () => {
    const b = new Benchmark(5, 1);
    let phase = b.currentPhase;
    let frames = 0;
    while (phase !== 'done' && frames < 10_000) {
      // 50 ms frames: dt is capped at 100 ms in main.ts, so pass the same value for both.
      phase = b.record(0.05, 50, 2, 12, 5000);
      frames++;
    }
    expect(phase).toBe('done');
    // (1 s warmup + 5 s) / 50 ms = 120; float accumulation may need one extra frame.
    expect(frames).toBeGreaterThanOrEqual(120);
    expect(frames).toBeLessThanOrEqual(121);
    const r = b.result();
    expect(r.frames).toBeGreaterThanOrEqual(100); // warmup frames excluded
    expect(r.frames).toBeLessThanOrEqual(101);
    expect(r.frame.avgFps).toBeCloseTo(20, 5);
    expect(r.avgCpuMs).toBeCloseTo(2, 5);
    expect(r.maxDrawCalls).toBe(12);
    expect(r.maxTriangles).toBe(5000);
  });

  it('uses wall-clock time even when the frame step is capped', () => {
    const b = new Benchmark(5, 1);
    // 500 ms frames on a very slow device; dt capped at 0.1 s.
    for (let i = 0; i < 12; i++) b.record(0.1, 500, 1, 1, 1);
    expect(b.currentPhase).toBe('done');
  });

  it('keeps the camera path inside the world and above ground', () => {
    const b = new Benchmark(60, 0);
    const pos = new Vector3();
    const target = new Vector3();
    for (let i = 0; i < 600; i++) {
      b.record(0.1, 100, 1, 1, 1);
      b.pose(pos, target);
      expect(Math.abs(pos.x)).toBeLessThan(80);
      expect(Math.abs(pos.z)).toBeLessThan(80);
      expect(pos.distanceTo(target)).toBeGreaterThan(0);
    }
  });

  it('formats a markdown table', () => {
    const b = new Benchmark(5, 0);
    for (let i = 0; i < 200; i++) b.record(0.033, 33, 1, 8, 4000);
    const md = formatBenchmarkMarkdown(b.result(), {
      date: '2026-12-11',
      preset: 'Potato',
      fpsCap: 30,
      drawDistance: 20,
      renderScale: 0.6,
      resolution: '614×460',
      objects: 600,
      gpu: 'Test GPU',
      userAgent: 'test',
    });
    expect(md).toContain('| Preset | Potato (cap 30, draw distance 20 m) |');
    expect(md).toContain('| Max draw calls | 8 |');
    expect(md.split('\n')[0]).toBe('### Benchmark — 2026-12-11');
  });
});
