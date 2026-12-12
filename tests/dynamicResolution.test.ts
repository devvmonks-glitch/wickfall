import { describe, expect, it } from 'vitest';
import { DynamicResolution } from '../client/src/render/DynamicResolution';

const TARGET = 1000 / 30;

function run(dr: DynamicResolution, frameMs: number, seconds: number): number {
  let changes = 0;
  const frames = Math.ceil((seconds * 1000) / frameMs);
  for (let i = 0; i < frames; i++) if (dr.update(frameMs, TARGET)) changes++;
  return changes;
}

describe('DynamicResolution', () => {
  it('lowers scale when frames are too slow, but not below the minimum', () => {
    const dr = new DynamicResolution();
    dr.configure(0.5, 1, true);
    run(dr, 50, 30);
    expect(dr.scale).toBe(0.5);
  });

  it('waits at least a second between changes', () => {
    const dr = new DynamicResolution();
    dr.configure(0.5, 1, true);
    run(dr, 50, 0.9);
    expect(dr.scale).toBe(1);
  });

  it('raises scale again after a stable period, up to the maximum', () => {
    const dr = new DynamicResolution();
    dr.configure(0.5, 0.75, true);
    run(dr, 50, 10);
    expect(dr.scale).toBe(0.5);
    run(dr, TARGET, 60);
    expect(dr.scale).toBe(0.75);
  });

  it('does nothing when disabled', () => {
    const dr = new DynamicResolution();
    dr.configure(0.5, 1, false);
    expect(run(dr, 80, 10)).toBe(0);
    expect(dr.scale).toBe(1);
  });

  it('stays put when on target', () => {
    const dr = new DynamicResolution();
    dr.configure(0.5, 1, true);
    expect(run(dr, TARGET, 20)).toBe(0);
  });
});
