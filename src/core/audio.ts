import type { Settings } from './settings';

const SCALES: Record<string, number[]> = {
  loomworks: [0, 2, 4, 7, 9], denim: [0, 3, 5, 7, 10], isles: [0, 2, 4, 7, 11], pincushion: [0, 2, 3, 7, 8], cutting: [0, 2, 5, 7, 9],
};
const ROOT: Record<string, number> = { loomworks: 50, denim: 45, isles: 52, pincushion: 47, cutting: 48 };

/** All sound is made here: plucked strings, cloth swishes and thumps. No audio files. */
export class Audio {
  private ctx: AudioContext | null = null; private out!: GainNode; private sfx!: GainNode; private mus!: GainNode; private room!: ConvolverNode;
  private noise!: AudioBuffer; private readonly strings = new Map<number, AudioBuffer>();
  private voices = 0; private last = new Map<string, number>(); private timer = 0; private nextBeat = 0; private beat = 0;
  private key = 'loomworks'; heat = 0; private ear = { x: 0, y: 0, z: 0, yaw: 0 };

  constructor(private readonly s: () => Settings) {}
  /** Browsers only allow sound after a click or key press. */
  start(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    const c = this.ctx, comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
    this.out = c.createGain(); this.sfx = c.createGain(); this.mus = c.createGain(); this.out.connect(comp).connect(c.destination); this.sfx.connect(this.out); this.mus.connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.3, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); }
    this.room = c.createConvolver(); this.room.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.28; this.room.connect(wet).connect(this.out);
    this.apply(); this.nextBeat = c.currentTime + 0.1; this.timer = window.setInterval(() => this.music(), 60);
  }
  apply(): void { if (!this.ctx) return; const s = this.s(), t = this.ctx.currentTime; this.out.gain.setTargetAtTime(s.master, t, 0.03); this.sfx.gain.setTargetAtTime(s.effects, t, 0.03); this.mus.gain.setTargetAtTime(s.music * 0.55, t, 0.05); }
  setMap(id: string): void { this.key = id; }
  listen(x: number, y: number, z: number, yaw: number): void { this.ear = { x, y, z, yaw }; }
  quiet(on: boolean): void { if (this.ctx) { if (on) void this.ctx.suspend(); else void this.ctx.resume(); } }

  /** Karplus-Strong plucked string, rendered once per note. */
  private string(midi: number): AudioBuffer {
    let b = this.strings.get(midi); if (b) return b;
    const c = this.ctx!, sr = c.sampleRate, f = 440 * 2 ** ((midi - 69) / 12), n = Math.max(2, Math.round(sr / f)), len = Math.floor(sr * 1.6), ring = new Float32Array(n);
    let low = 0; for (let i = 0; i < n; i++) { low += ((Math.random() * 2 - 1) - low) * 0.55; ring[i] = low; }
    b = c.createBuffer(1, len, sr); const o = b.getChannelData(0), damp = 0.4985 - Math.max(0, midi - 60) * 0.00004;
    for (let i = 0; i < len; i++) { const a = i % n, v = ring[a]; o[i] = v * Math.min(1, (len - i) / 4000); ring[a] = (v + ring[(a + 1) % n]) * damp; }
    this.strings.set(midi, b); return b;
  }
  private chain(gain: number, at?: { x: number; y: number; z: number }, wet = false): { node: AudioNode; g: GainNode } | null {
    const c = this.ctx; if (!c || c.state !== 'running') return null;
    const g = c.createGain(); g.gain.value = gain; let head: AudioNode = g;
    if (at) {
      const dx = at.x - this.ear.x, dy = at.y - this.ear.y, dz = at.z - this.ear.z, d = Math.hypot(dx, dy, dz); if (d > 75) return null;
      g.gain.value = (gain * 7) / (7 + d); const p = c.createStereoPanner(); p.pan.value = d < 1 ? 0 : Math.max(-0.85, Math.min(0.85, ((dx * Math.cos(this.ear.yaw) - dz * Math.sin(this.ear.yaw)) / d) * 0.85)); g.connect(p); head = p;
    }
    head.connect(this.sfx); if (wet) head.connect(this.room);
    return { node: g, g };
  }
  private hiss(t: number, dur: number, freq: number, q: number, vol: number, to: AudioNode, sweep = 1, type: BiquadFilterType = 'bandpass'): void {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.02); this.hold(s);
  }
  private tone(t: number, dur: number, a: number, b: number, vol: number, to: AudioNode, type: OscillatorType = 'sine'): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, b), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + 0.02); this.hold(o);
  }
  private pluck(t: number, midi: number, vol: number, to: AudioNode, rate = 1): void { const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.string(midi); s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(to); s.start(t); this.hold(s); }
  private hold(n: AudioScheduledSourceNode): void { this.voices++; n.onended = () => { this.voices--; n.disconnect(); }; }

  play(name: string, at?: { x: number; y: number; z: number }, v = 1): void {
    const c = this.ctx; if (!c || this.voices > 56) return;
    const t = c.currentTime, id = name + (at ? '~' : ''); if (t - (this.last.get(id) ?? -1) < (name.startsWith('shot') && at ? 0.035 : 0.028)) return; this.last.set(id, t);
    const h = this.chain(v, at, ['eyelet', 'cross', 'attach', 'down', 'win', 'lose', 'power'].includes(name)); if (!h) return; const o = h.node, r = 0.95 + Math.random() * 0.1;
    switch (name) {
      case 'shot0': this.hiss(t, 0.07, 3600 * r, 1.2, 0.34, o, 0.35); this.tone(t, 0.06, 520 * r, 130, 0.32, o, 'triangle'); this.hiss(t + 0.03, 0.03, 6500, 4, 0.1, o); break;
      case 'shot1': this.hiss(t, 0.2, 900 * r, 0.7, 0.75, o, 0.25, 'lowpass'); this.tone(t, 0.16, 190 * r, 52, 0.7, o); for (let i = 0; i < 4; i++) this.hiss(t + 0.03 + i * 0.022, 0.03, 2600 + i * 500, 7, 0.16, o); break;
      case 'shot2': this.pluck(t, 64, 0.9, o, r); this.hiss(t, 0.24, 5200, 1, 0.5, o, 0.12); this.tone(t, 0.18, 760, 90, 0.5, o, 'triangle'); break;
      case 'hit': this.hiss(t, 0.045, 2400 * r, 3, 0.5, o); this.pluck(t, 83, 0.28, o); break;
      case 'head': this.pluck(t, 88, 0.55, o); this.pluck(t + 0.03, 95, 0.42, o); break;
      case 'ko': for (const [i, n] of [76, 83, 88].entries()) this.pluck(t + i * 0.05, n, 0.55, o); break;
      case 'hurt': this.tone(t, 0.13, 170, 70, 0.6, o); this.hiss(t, 0.1, 700, 0.8, 0.4, o, 0.5); break;
      case 'down': this.hiss(t, 0.5, 1700, 0.6, 0.55, o, 0.2); for (let i = 0; i < 5; i++) this.hiss(t + 0.04 + i * 0.05, 0.05, 3000 - i * 350, 5, 0.25, o); break;
      case 'impact': this.hiss(t, 0.05, 1300 * r, 1.5, 0.3, o, 0.5); break;
      case 'jump': this.hiss(t, 0.13, 620 * r, 1, 0.26, o, 2.2); break;
      case 'double': this.hiss(t, 0.17, 900 * r, 1, 0.34, o, 2.6); this.pluck(t, 71, 0.18, o); break;
      case 'launch': this.pluck(t, 59, 0.5, o, 1.02); this.hiss(t, 0.24, 700, 0.8, 0.38, o, 3); break;
      case 'land': this.tone(t, 0.12, 120, 48, 0.55, o); this.hiss(t, 0.1, 500, 0.7, 0.3, o, 0.5, 'lowpass'); break;
      case 'step': this.hiss(t, 0.045, 420 * r, 1, 0.16, o, 0.6); break;
      case 'slide': this.hiss(t, 0.5, 1500, 0.8, 0.3, o, 0.4); break;
      case 'attach': this.pluck(t, 52, 0.8, o, r); this.hiss(t, 0.1, 3800, 2, 0.28, o, 0.4); break;
      case 'detach': this.pluck(t, 64, 0.28, o, 1.1); break;
      case 'pad': this.tone(t, 0.3, 150, 620, 0.6, o, 'triangle'); this.hiss(t, 0.22, 500, 0.8, 0.3, o, 3); break;
      case 'eyelet': this.tone(t, 0.06, 1900, 900, 0.4, o, 'square'); for (const [i, n] of [64, 71].entries()) this.pluck(t + 0.03 + i * 0.06, n, 0.4, o); break;
      case 'refuse': this.tone(t, 0.1, 210, 150, 0.3, o, 'square'); this.tone(t + 0.1, 0.12, 170, 120, 0.3, o, 'square'); break;
      case 'cross': this.hiss(t, 0.3, 400, 1, 0.5, o, 6); for (const [i, n] of [57, 64, 69, 76].entries()) this.pluck(t + i * 0.028, n, 0.32, o); break;
      case 'power': for (const [i, n] of [64, 69, 73, 76, 81].entries()) this.pluck(t + i * 0.055, n, 0.5, o); break;
      case 'mend': for (const [i, n] of [72, 76].entries()) this.pluck(t + i * 0.08, n, 0.45, o); break;
      case 'reload': this.hiss(t, 0.05, 2600, 4, 0.3, o); this.hiss(t + 0.22, 0.05, 3200, 4, 0.3, o); this.hiss(t + 0.5, 0.06, 1900, 4, 0.34, o); break;
      case 'empty': this.hiss(t, 0.03, 3600, 6, 0.3, o); break;
      case 'tick': this.pluck(t, 69, 0.6, o); break;
      case 'go': this.pluck(t, 57, 0.7, o); this.pluck(t, 69, 0.7, o); this.pluck(t, 76, 0.7, o); break;
      case 'patch': this.pluck(t, 69, 0.5, o); this.pluck(t + 0.14, 74, 0.5, o); break;
      case 'win': for (const [i, n] of [57, 61, 64, 69, 73, 76, 81].entries()) this.pluck(t + i * 0.1, n, 0.7, o); break;
      case 'lose': for (const [i, n] of [64, 60, 57, 52].entries()) this.pluck(t + i * 0.2, n, 0.6, o); break;
      case 'ui': this.pluck(t, 76, 0.22, o); break;
    }
  }

  /** A gentle plucked ostinato that fills out as the fight heats up. */
  private music(): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (this.nextBeat < c.currentTime - 1) this.nextBeat = c.currentTime + 0.05;
    while (this.nextBeat < c.currentTime + 0.16) {
      const t = this.nextBeat, b = this.beat++, sc = SCALES[this.key] ?? SCALES.loomworks, root = ROOT[this.key] ?? 50, bar = Math.floor(b / 16), step = b % 16, hash = (n: number): number => { const x = Math.sin(n * 127.1 + this.key.length * 31.7) * 43758.5; return x - Math.floor(x); };
      const shift = [0, 0, 3, 2][Math.floor(bar / 2) % 4], note = (k: number): number => root + sc[((k % 5) + 5) % 5] + 12 * Math.floor(k / 5);
      if (step === 0 || (step === 10 && this.heat > 0.3)) this.pluck(t, note(shift) - 12, 0.8, this.mus);
      if (hash((b % 32) + 3) < 0.42 + this.heat * 0.3) this.pluck(t, note(shift + Math.floor(hash((b % 32) * 3 + 1) * 6) + 5), 0.3 + hash(b) * 0.16, this.mus);
      if (step % 8 === 4 && bar % 2) this.pluck(t, note(shift + 9), 0.22, this.mus);
      if (this.heat > 0.25 && step % 4 === 0) this.tone(t, 0.16, 110, 44, 0.5 * this.heat, this.mus);
      if (this.heat > 0.45 && step % 2 === 1) this.hiss(t, 0.035, 6800, 2, 0.1 * this.heat, this.mus);
      this.nextBeat += 60 / (this.heat > 0.25 ? 112 : 92) / 4 * (b % 2 ? 0.92 : 1.08);
    }
  }
  dispose(): void { clearInterval(this.timer); void this.ctx?.close(); this.ctx = null; }
}
