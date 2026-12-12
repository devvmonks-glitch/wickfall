import './ui/styles.css';
import { Vector3 } from 'three';
import { GRAPHICS_PRESETS, isPresetName } from '@shared/config/graphicsPresets';
import { Benchmark, formatBenchmarkMarkdown } from './debug/Benchmark';
import { FrameStats } from './debug/FrameStats';
import { PerfOverlay, type PerfSample } from './debug/PerfOverlay';
import { PlayerController } from './game/PlayerController';
import { Input } from './input/Input';
import { DynamicResolution } from './render/DynamicResolution';
import { GameRenderer, supportsWebGL2 } from './render/GameRenderer';
import { TestScene } from './render/TestScene';
import {
  browserStorage,
  effectiveDrawDistance,
  effectiveFpsCap,
  loadSettings,
  saveSettings,
} from './settings/Settings';
import { BenchmarkResults } from './ui/BenchmarkResults';
import { el } from './ui/dom';
import { SettingsPanel } from './ui/SettingsPanel';

const DEFAULT_OBJECT_COUNT = 600;
const MAX_OBJECT_COUNT = 20_000;

function fatal(message: string): void {
  document.body.append(el('div', { id: 'fatal', textContent: message }));
}

function start(): void {
  if (!supportsWebGL2()) {
    fatal('Wickfall needs WebGL 2, which this browser or device does not provide. Check chrome://gpu.');
    return;
  }

  // URL options: ?preset=potato  ?count=2000  ?bench or ?bench=20 (start the benchmark on load)
  const params = new URLSearchParams(location.search);
  const storage = browserStorage();
  const settings = loadSettings(storage);
  const presetParam = params.get('preset');
  if (isPresetName(presetParam)) {
    settings.preset = presetParam;
    settings.drawDistanceOverride = null;
    settings.fpsCapOverride = null;
  }
  const countParam = Number.parseInt(params.get('count') ?? '', 10);
  const objectCount = Number.isFinite(countParam)
    ? Math.max(0, Math.min(MAX_OBJECT_COUNT, countParam))
    : DEFAULT_OBJECT_COUNT;

  const canvas = document.getElementById('game') as HTMLCanvasElement;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fatal('The graphics context was lost (the GPU reset or ran out of memory). Reload the page.');
  });

  const gr = new GameRenderer(canvas);
  const world = new TestScene(objectCount);
  world.attachCamera(gr.camera);
  const input = new Input(canvas, settings.bindings);
  const player = new PlayerController();
  player.applyToCamera(gr.camera);
  const stats = new FrameStats(240);
  const overlay = new PerfOverlay(stats);
  const dynRes = new DynamicResolution();
  const banner = el('div', { id: 'banner', hidden: true });
  let benchmark: Benchmark | null = null;
  const lookTarget = new Vector3();

  const applySettings = (): void => {
    const preset = GRAPHICS_PRESETS[settings.preset];
    const drawDistance = effectiveDrawDistance(settings);
    world.setDrawDistance(drawDistance);
    world.setExtraLights(preset.extraLights);
    gr.setFarPlane(drawDistance + 5);
    gr.setPixelRatioCap(preset.maxPixelRatio);
    dynRes.configure(preset.minRenderScale, preset.renderScale, settings.dynamicResolution && !benchmark);
    gr.setRenderScale(dynRes.scale);
    input.setBindings(settings.bindings);
    overlay.setVisible(settings.showPerfOverlay);
    saveSettings(storage, settings);
  };

  const results = new BenchmarkResults(() => panel.setVisible(true));

  // ?bench starts a 60 s run on load; ?bench=20 sets the length (5–300 s).
  const benchParam = Number.parseInt(params.get('bench') ?? '', 10);
  const benchSeconds = Number.isFinite(benchParam) ? Math.max(5, Math.min(300, benchParam)) : 60;

  const startBenchmark = (): void => {
    if (document.pointerLockElement) document.exitPointerLock();
    benchmark = new Benchmark(benchSeconds, 3);
    panel.setVisible(false);
    results.root.hidden = true;
    banner.hidden = false;
    applySettings(); // turns dynamic resolution off for comparable runs
    stats.reset();
  };

  const finishBenchmark = (b: Benchmark): void => {
    const size = gr.getDrawingBufferSize();
    const markdown = formatBenchmarkMarkdown(b.result(), {
      date: new Date().toISOString().slice(0, 10),
      preset: GRAPHICS_PRESETS[settings.preset].label,
      fpsCap: effectiveFpsCap(settings),
      drawDistance: effectiveDrawDistance(settings),
      renderScale: dynRes.scale,
      resolution: `${size.x}×${size.y}`,
      objects: objectCount,
      gpu: gr.getGpuName(),
      userAgent: navigator.userAgent,
    });
    benchmark = null;
    banner.hidden = true;
    applySettings();
    player.applyToCamera(gr.camera);
    results.show(markdown);
  };

  const panel = new SettingsPanel(settings, input, {
    onChange: applySettings,
    onPlay: () => {
      panel.setStatus('');
      void input.requestPointerLock().then((ok) => {
        if (!ok) panel.setStatus('Could not capture the mouse. Wait a second, then click Play again.');
      });
    },
    onRunBenchmark: startBenchmark,
  });

  input.onPointerLock((locked) => {
    panel.setVisible(!locked && !benchmark && results.root.hidden === true);
  });

  document.body.append(overlay.root, panel.root, results.root, banner);
  applySettings();

  // Frames right after the tab was hidden have huge intervals that aren't real stutter; skip them.
  let skipNextFrame = true;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) skipNextFrame = true;
  });

  const sample: PerfSample = {
    cpuMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    bufferWidth: 0,
    bufferHeight: 0,
    renderScale: 1,
    presetLabel: '',
    fpsCap: 0,
    budget: GRAPHICS_PRESETS[settings.preset].budget,
  };
  let lastFrame = performance.now();
  let lastBannerSecond = -1;

  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const cap = effectiveFpsCap(settings);
    const elapsed = now - lastFrame;
    // Frame cap: on a 60 Hz screen a 30 FPS cap renders every other vsync. 2 ms tolerance for jitter.
    if (cap > 0 && elapsed < 1000 / cap - 2) return;
    lastFrame = now;
    if (skipNextFrame) {
      skipNextFrame = false;
      input.endFrame();
      return;
    }
    const dt = Math.min(elapsed, 100) / 1000;

    const cpuStart = performance.now();
    if (input.wasPressed('togglePerf')) {
      settings.showPerfOverlay = !settings.showPerfOverlay;
      applySettings();
      panel.sync();
    }
    if (benchmark) {
      benchmark.pose(gr.camera.position, lookTarget);
      gr.camera.lookAt(lookTarget);
    } else if (input.pointerLocked) {
      player.update(dt, input, settings);
      player.applyToCamera(gr.camera);
    }
    world.update(dt, gr.camera.position);
    gr.render(world.scene);
    const cpuMs = performance.now() - cpuStart;

    stats.push(elapsed);
    const info = gr.renderer.info;

    if (benchmark) {
      const b = benchmark;
      const phase = b.record(dt, elapsed, cpuMs, info.render.calls, info.render.triangles);
      const second = Math.ceil(b.secondsLeft);
      if (second !== lastBannerSecond) {
        lastBannerSecond = second;
        banner.textContent =
          phase === 'warmup' ? 'Benchmark warming up…' : `Benchmark running — ${second} s left. Don't touch anything.`;
      }
      if (phase === 'done') finishBenchmark(b);
    } else if (elapsed < 250 && dynRes.update(elapsed, 1000 / (cap || 60))) {
      // Intervals over 250 ms are throttling or one-off hitches; resolution won't fix them.
      gr.setRenderScale(dynRes.scale);
    }

    const preset = GRAPHICS_PRESETS[settings.preset];
    const size = gr.getDrawingBufferSize();
    sample.cpuMs = cpuMs;
    sample.drawCalls = info.render.calls;
    sample.triangles = info.render.triangles;
    sample.geometries = info.memory.geometries;
    sample.textures = info.memory.textures;
    sample.bufferWidth = size.x;
    sample.bufferHeight = size.y;
    sample.renderScale = dynRes.scale;
    sample.presetLabel = preset.label;
    sample.fpsCap = cap;
    sample.budget = preset.budget;
    overlay.update(now, sample);
    input.endFrame();
  };
  requestAnimationFrame(frame);

  if (params.has('bench')) startBenchmark();
}

start();
