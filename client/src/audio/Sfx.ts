/**
 * All sounds are synthesized with the Web Audio API: no audio files to download.
 * Browsers only allow audio after a user gesture, so call unlock() from a click handler.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private shareGain: GainNode | null = null;
  private whisperGain: GainNode | null = null;
  private heartbeatTimer = 0;
  private volume = 0.7;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Continuous layers, faded in and out by game state.
    this.shareGain = ctx.createGain();
    this.shareGain.gain.value = 0;
    this.shareGain.connect(this.master);
    for (const freq of [220, 330.5]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(this.shareGain);
      osc.start();
    }

    this.whisperGain = ctx.createGain();
    this.whisperGain.gain.value = 0;
    const whisper = ctx.createBufferSource();
    whisper.buffer = this.noise;
    whisper.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.Q.value = 6;
    whisper.connect(band).connect(this.whisperGain).connect(this.master);
    whisper.start();
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
  }

  /** Called every frame with continuous state. */
  update(dt: number, sharing: boolean, gloomCloseness: number, lowOil: number): void {
    if (!this.ctx || !this.shareGain || !this.whisperGain) return;
    const t = this.ctx.currentTime;
    this.shareGain.gain.setTargetAtTime(sharing ? 0.06 : 0, t, 0.1);
    this.whisperGain.gain.setTargetAtTime(Math.min(1, gloomCloseness) * 0.18, t, 0.2);
    if (lowOil > 0) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = 1.1 - lowOil * 0.5;
        this.thump(0.25 + lowOil * 0.35);
      }
    }
  }

  pickup(): void {
    this.tone(660, 0.08, 'triangle', 0.25);
    this.tone(990, 0.12, 'triangle', 0.2, 0.06);
  }

  drop(): void {
    this.tone(330, 0.12, 'triangle', 0.2);
  }

  deposit(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.22, i * 0.07));
  }

  refill(): void {
    this.whoosh(0.35, 600, 2400);
    this.tone(440, 0.2, 'sine', 0.15, 0.1);
  }

  hit(): void {
    this.thump(0.8);
    this.whoosh(0.25, 2000, 300);
  }

  downed(): void {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.25, 'sawtooth', 0.08, i * 0.12));
  }

  revived(): void {
    [262, 392, 523].forEach((f, i) => this.tone(f, 0.2, 'sine', 0.2, i * 0.08));
  }

  bell(): void {
    for (const [f, g] of [[880, 0.25], [1320, 0.12], [2210, 0.06]] as const) this.tone(f, 1.6, 'sine', g);
  }

  lose(): void {
    [220, 207, 196, 147].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.07, i * 0.25));
  }

  notice(): void {
    this.tone(520, 0.08, 'square', 0.06);
  }

  private tone(freq: number, duration: number, type: OscillatorType, gain: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  private thump(gain: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    env.gain.setValueAtTime(gain * 0.6, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  private whoosh(duration: number, fromHz: number, toHz: number): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(fromHz, t);
    filter.frequency.exponentialRampToValueAtTime(toHz, t + duration);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.25, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.05);
  }
}
