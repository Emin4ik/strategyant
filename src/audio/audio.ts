// Fully synthesized audio: sound effects, generative music and ambience.
// No audio files are shipped, so every sound is original.

export interface Volumes {
  master: number;
  music: number;
  sfx: number;
  ambient: number;
}

export type Sfx = 'click' | 'command' | 'attack' | 'hit' | 'death' | 'build' | 'ready' | 'alert' | 'error' | 'victory' | 'defeat' | 'ability' | 'gather';

const PENTA = [0, 3, 5, 7, 10, 12, 15];

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private amb!: GainNode;
  private noise: AudioBuffer | null = null;
  private musicTimer = 0;
  private step = 0;
  private lastPlay: Record<string, number> = {};
  private ambSrc: AudioBufferSourceNode | null = null;
  private ambFilter: BiquadFilterNode | null = null;
  vol: Volumes;

  constructor(vol: Volumes) {
    this.vol = vol;
  }

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      this.ctx = null;
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.music = c.createGain();
    this.music.connect(this.master);
    this.sfx = c.createGain();
    this.sfx.connect(this.master);
    this.amb = c.createGain();
    this.amb.connect(this.master);
    this.applyVolumes();
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) {
      b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
      d[i] = b * 3;
    }
    this.startAmbience();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx * 0.7, t, 0.05);
    this.amb.gain.setTargetAtTime(this.vol.ambient * 0.35, t, 0.05);
  }

  private startAmbience() {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    src.connect(f);
    f.connect(this.amb);
    src.start();
    this.ambSrc = src;
    this.ambFilter = f;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, dest: GainNode, when = 0, slide = 0) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(dur: number, freq: number, gain: number, when = 0) {
    const c = this.ctx!;
    if (!this.noise) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  play(name: Sfx) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const gap = name === 'hit' || name === 'gather' ? 0.07 : name === 'death' ? 0.05 : 0.02;
    if (now - (this.lastPlay[name] ?? -1) < gap) return;
    this.lastPlay[name] = now;
    const s = this.sfx;
    switch (name) {
      case 'click': this.tone(880, 0.05, 'triangle', 0.15, s); break;
      case 'command': this.tone(520, 0.06, 'triangle', 0.18, s); this.tone(780, 0.07, 'triangle', 0.12, s, 0.05); break;
      case 'attack': this.tone(300, 0.1, 'sawtooth', 0.1, s, 0, 0.6); this.burst(0.08, 1800, 0.2); break;
      case 'hit': this.burst(0.06, 2400 + Math.random() * 1500, 0.12); break;
      case 'death': this.burst(0.18, 600, 0.25); this.tone(180, 0.2, 'square', 0.05, s, 0, 0.5); break;
      case 'build': this.tone(392, 0.15, 'sine', 0.2, s); this.tone(523, 0.2, 'sine', 0.2, s, 0.12); this.tone(659, 0.3, 'sine', 0.18, s, 0.24); break;
      case 'ready': this.tone(660, 0.08, 'triangle', 0.15, s); this.tone(990, 0.1, 'triangle', 0.12, s, 0.07); break;
      case 'alert': this.tone(440, 0.18, 'square', 0.12, s); this.tone(330, 0.25, 'square', 0.12, s, 0.2); break;
      case 'error': this.tone(160, 0.15, 'square', 0.1, s); break;
      case 'ability': this.tone(300, 0.5, 'sawtooth', 0.12, s, 0, 2.5); this.burst(0.4, 900, 0.15); break;
      case 'gather': this.tone(1200, 0.04, 'sine', 0.05, s); break;
      case 'victory': [0, 4, 7, 12].forEach((n, i) => this.tone(330 * 2 ** (n / 12), 0.6, 'triangle', 0.2, s, i * 0.18)); break;
      case 'defeat': [7, 3, 0, -5].forEach((n, i) => this.tone(330 * 2 ** (n / 12), 0.7, 'sine', 0.2, s, i * 0.25)); break;
    }
  }

  /** Call every frame. Drives generative music; intensity 0..1 raises tempo and drums. */
  update(dt: number, intensity: number, night: number) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.ambFilter) this.ambFilter.frequency.setTargetAtTime(380 + night * 900, this.ctx.currentTime, 1);
    if (night > 0.5 && Math.random() < dt * 0.8) this.tone(4200 + Math.random() * 600, 0.05, 'sine', 0.03, this.amb);
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    const beat = 0.42 - intensity * 0.12;
    this.musicTimer = beat;
    const root = 110;
    const bar = Math.floor(this.step / 8) % 4;
    const chord = [0, 5, 3, 7][bar];
    if (this.step % 8 === 0) {
      this.tone(root * 2 ** (chord / 12), beat * 8, 'sine', 0.12, this.music);
      this.tone(root * 1.5 * 2 ** (chord / 12), beat * 8, 'sine', 0.05, this.music);
    }
    if (Math.random() < 0.55) {
      const n = PENTA[Math.floor(Math.random() * PENTA.length)] + chord;
      this.tone(root * 4 * 2 ** (n / 12), beat * 1.8, 'triangle', 0.05 + intensity * 0.03, this.music);
    }
    if (intensity > 0.3 && this.step % 2 === 0 && this.noise) {
      const c = this.ctx;
      const t = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
      g.gain.setValueAtTime(0.25 * intensity, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g);
      g.connect(this.music);
      o.start(t);
      o.stop(t + 0.2);
    }
    this.step++;
  }

  stopAll() {
    this.ambSrc?.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
