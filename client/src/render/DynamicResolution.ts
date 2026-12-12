/**
 * Lowers render scale when frames take too long, raises it again after a stable period.
 * Pure logic (no DOM / WebGL) so it can be unit tested.
 */
export class DynamicResolution {
  scale = 1;
  private min = 0.5;
  private max = 1;
  private enabled = true;
  private ema = 0; // smoothed frame interval, ms
  private sinceChange = 0; // seconds
  private goodTime = 0; // seconds of consecutive on-target frames

  static readonly STEP_DOWN = 0.1;
  static readonly STEP_UP = 0.05;

  configure(min: number, max: number, enabled: boolean): void {
    this.min = min;
    this.max = max;
    this.enabled = enabled;
    this.scale = max;
    this.ema = 0;
    this.sinceChange = 0;
    this.goodTime = 0;
  }

  /**
   * @param frameMs measured interval since the previous rendered frame
   * @param targetMs the frame interval we want (e.g. 33.3 for 30 FPS)
   * @returns true when `scale` changed
   */
  update(frameMs: number, targetMs: number): boolean {
    if (!this.enabled) return false;
    this.ema = this.ema === 0 ? frameMs : this.ema * 0.9 + frameMs * 0.1;
    const dt = frameMs / 1000;
    this.sinceChange += dt;
    this.goodTime = this.ema <= targetMs * 1.05 ? this.goodTime + dt : 0;

    if (this.sinceChange < 1) return false;

    if (this.ema > targetMs * 1.15 && this.scale > this.min) {
      this.scale = round2(Math.max(this.min, this.scale - DynamicResolution.STEP_DOWN));
      this.afterChange();
      return true;
    }
    if (this.goodTime >= 3 && this.sinceChange >= 3 && this.scale < this.max) {
      this.scale = round2(Math.min(this.max, this.scale + DynamicResolution.STEP_UP));
      this.afterChange();
      return true;
    }
    return false;
  }

  private afterChange(): void {
    this.sinceChange = 0;
    this.goodTime = 0;
    this.ema = 0; // re-measure at the new resolution
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
