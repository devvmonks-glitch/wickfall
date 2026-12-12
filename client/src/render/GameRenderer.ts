import { PerspectiveCamera, Vector2, WebGLRenderer, type Scene } from 'three';

/**
 * Owns the WebGL renderer and camera. Resolution = min(devicePixelRatio, cap) * renderScale.
 * The canvas is upscaled with `image-rendering: pixelated` (see styles.css), so low render
 * scales look crisp and retro instead of blurry.
 */
export class GameRenderer {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  private pixelRatioCap = 1;
  private renderScale = 1;
  private readonly bufferSize = new Vector2();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false, // MSAA costs fill rate we don't have on Chromebooks.
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.camera = new PerspectiveCamera(70, 1, 0.1, 100);
    this.camera.rotation.order = 'YXZ'; // yaw, then pitch: standard first-person order.
    window.addEventListener('resize', this.resize);
    this.resize();
  }

  setPixelRatioCap(cap: number): void {
    this.pixelRatioCap = cap;
    this.applyPixelRatio();
  }

  setRenderScale(scale: number): void {
    this.renderScale = scale;
    this.applyPixelRatio();
  }

  setFarPlane(far: number): void {
    if (this.camera.far === far) return;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
  }

  render(scene: Scene): void {
    this.renderer.render(scene, this.camera);
  }

  /** Returned vector is reused; copy it if you need to keep it. */
  getDrawingBufferSize(): Vector2 {
    return this.renderer.getDrawingBufferSize(this.bufferSize);
  }

  getGpuName(): string {
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return String(name);
  }

  private applyPixelRatio(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, this.pixelRatioCap) * this.renderScale;
    if (Math.abs(ratio - this.renderer.getPixelRatio()) < 0.001) return;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  private readonly resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyPixelRatio();
  };
}

export function supportsWebGL2(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}
