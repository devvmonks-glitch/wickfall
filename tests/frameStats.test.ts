import { describe, expect, it } from 'vitest';
import { FrameStats, createFrameSummary, summarizeFrameTimes } from '../client/src/debug/FrameStats';

describe('summarizeFrameTimes', () => {
  it('computes average, percentiles and 1% low', () => {
    // 99 frames at 10 ms and one 100 ms hitch.
    const times = new Float32Array(100).fill(10);
    times[42] = 100;
    const s = summarizeFrameTimes(times, 100, new Float32Array(100), createFrameSummary());
    expect(s.avgMs).toBeCloseTo(10.9, 5);
    expect(s.p50Ms).toBe(10);
    expect(s.p99Ms).toBe(10);
    expect(s.maxMs).toBe(100);
    expect(s.onePercentLowFps).toBeCloseTo(10, 5); // worst 1% = the single 100 ms frame
    expect(s.avgFps).toBeCloseTo(1000 / 10.9, 5);
  });

  it('handles zero frames', () => {
    const s = summarizeFrameTimes(new Float32Array(4), 0, new Float32Array(4), createFrameSummary());
    expect(s.avgFps).toBe(0);
  });

  it('does not reorder the source buffer', () => {
    const times = new Float32Array([30, 10, 20]);
    summarizeFrameTimes(times, 3, new Float32Array(3), createFrameSummary());
    expect(Array.from(times)).toEqual([30, 10, 20]);
  });
});

describe('FrameStats', () => {
  it('keeps only the most recent samples', () => {
    const stats = new FrameStats(4);
    for (const ms of [100, 100, 10, 10, 10, 10]) stats.push(ms);
    expect(stats.size).toBe(4);
    expect(stats.summarize(createFrameSummary()).maxMs).toBe(10);
  });

  it('reset clears samples', () => {
    const stats = new FrameStats(4);
    stats.push(16);
    stats.reset();
    expect(stats.size).toBe(0);
  });
});
