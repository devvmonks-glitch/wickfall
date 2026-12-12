import type { PerformanceBudget } from '@shared/config/graphicsPresets';
import { el } from '../ui/dom';
import { createFrameSummary, type FrameStats } from './FrameStats';

/** Per-frame numbers the overlay displays. One object is reused every frame. */
export interface PerfSample {
  cpuMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  bufferWidth: number;
  bufferHeight: number;
  renderScale: number;
  presetLabel: string;
  fpsCap: number;
  budget: PerformanceBudget;
}

interface Row {
  value: HTMLElement;
}

/** Chrome-only, non-standard. Returns null elsewhere. */
export function usedHeapMB(): number | null {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? memory.usedJSHeapSize / 1048576 : null;
}

const UPDATE_INTERVAL_MS = 500;

/** Small always-on-top stats panel. DOM is touched at most twice per second. */
export class PerfOverlay {
  readonly root: HTMLElement;
  private readonly rows = new Map<string, Row>();
  private readonly summary = createFrameSummary();
  private lastUpdate = 0;
  private cpuSum = 0;
  private cpuFrames = 0;

  constructor(private readonly stats: FrameStats) {
    this.root = el('div', { id: 'perf-overlay' });
    for (const name of ['FPS', '1% low', 'Frame', 'CPU', 'Draw calls', 'Triangles', 'GPU objects', 'JS heap', 'Resolution', 'Preset']) {
      const value = el('span', { className: 'v' });
      this.root.append(el('div', {}, [el('span', { className: 'k', textContent: name }), value]));
      this.rows.set(name, { value });
    }
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  update(now: number, s: PerfSample): void {
    this.cpuSum += s.cpuMs;
    this.cpuFrames++;
    if (this.root.hidden || now - this.lastUpdate < UPDATE_INTERVAL_MS) return;
    this.lastUpdate = now;

    const f = this.stats.summarize(this.summary);
    const target = s.fpsCap > 0 ? s.fpsCap : 60;
    this.set('FPS', `${f.avgFps.toFixed(0)}  (cap ${s.fpsCap || 'none'})`, f.avgFps < target * 0.9);
    this.set('1% low', `${f.onePercentLowFps.toFixed(0)}`, f.onePercentLowFps < target * 0.75);
    this.set('Frame', `${f.avgMs.toFixed(1)} ms avg / ${f.p99Ms.toFixed(1)} p99`, false);
    this.set('CPU', `${(this.cpuSum / this.cpuFrames).toFixed(1)} ms (JS update + render submit)`, false);
    this.set('Draw calls', `${s.drawCalls} / ${s.budget.drawCalls}`, s.drawCalls > s.budget.drawCalls);
    this.set('Triangles', `${fmt(s.triangles)} / ${fmt(s.budget.triangles)}`, s.triangles > s.budget.triangles);
    this.set('GPU objects', `${s.geometries} geometries, ${s.textures} textures`, false);
    const heap = usedHeapMB();
    this.set('JS heap', heap === null ? 'n/a (Chrome only)' : `${heap.toFixed(0)} MB`, heap !== null && heap > 120);
    this.set('Resolution', `${s.bufferWidth}×${s.bufferHeight} (scale ${s.renderScale.toFixed(2)})`, false);
    this.set('Preset', s.presetLabel, false);
    this.cpuSum = 0;
    this.cpuFrames = 0;
  }

  private set(name: string, text: string, over: boolean): void {
    const row = this.rows.get(name);
    if (!row) return;
    row.value.textContent = text;
    row.value.classList.toggle('over', over);
  }
}

function fmt(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}
