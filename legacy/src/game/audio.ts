import type { EnemyArchetype, GameSettings } from './types';

export type MusicIntensity = 'silent' | 'title' | 'combat' | 'boss1' | 'boss2';

/**
 * Smooth, Warm, Zero-Grain Procedural Web Audio Engine:
 * - Master warmth low-pass filter (4.6 kHz) + DynamicsCompressor prevents digital aliasing & clipping
 * - Smooth attack/release envelopes on every note eliminate audio pops, clicks, and graininess
 * - Softened low-passed city skyline breeze ambience & warm filtered dynamic soundtrack
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterWarmthFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private ambientStarted = false;
  private windSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private cityHumOsc: OscillatorNode | null = null;

  private musicMode: MusicIntensity = 'silent';
  private musicStep = 0;
  private musicTimerId = 0;

  private muted = false;
  private volumes = {
    master: 0.85,
    music: 0.5,
    sfx: 0.85,
    ambient: 0.55,
  };

  public applySettings(
    settings: Pick<GameSettings, 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'ambientVolume'>,
  ): void {
    this.volumes.master = settings.masterVolume;
    this.volumes.music = settings.musicVolume;
    this.volumes.sfx = settings.sfxVolume;
    this.volumes.ambient = settings.ambientVolume;
    this.syncGains();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGains();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx) {
      this.startAmbienceIfNeeded(ctx);
      this.startMusicLoopIfNeeded();
    }
  }

  public setMusicIntensity(mode: MusicIntensity): void {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.musicStep = 0;
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.ambientGain = this.ctx.createGain();

        // Warm low-pass rolloff + gentle bus compressor completely eliminates harsh digital fizz/grain
        this.masterWarmthFilter = this.ctx.createBiquadFilter();
        this.masterWarmthFilter.type = 'lowpass';
        this.masterWarmthFilter.frequency.value = 4600;
        this.masterWarmthFilter.Q.value = 0.65;

        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -16;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 4;
        this.compressor.attack.value = 0.006;
        this.compressor.release.value = 0.14;

        this.musicGain.connect(this.masterWarmthFilter);
        this.sfxGain.connect(this.masterWarmthFilter);
        this.ambientGain.connect(this.masterWarmthFilter);

        this.masterWarmthFilter.connect(this.compressor);
        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this.noiseBuffer = this.createSmoothBrownNoiseBuffer(this.ctx);
        this.syncGains();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.muted ? null : this.ctx;
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const m = this.muted ? 0 : this.volumes.master;
    this.masterGain.gain.setTargetAtTime(m, now, 0.03);
    this.musicGain.gain.setTargetAtTime(this.volumes.music * 0.36, now, 0.06);
    this.sfxGain.gain.setTargetAtTime(this.volumes.sfx * 0.9, now, 0.025);
    this.ambientGain.gain.setTargetAtTime(this.volumes.ambient * 0.2, now, 0.1);
  }

  /**
   * Generates silky low-frequency brownian air noise (zero gritty white/pink hiss!).
   */
  private createSmoothBrownNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.018 * white) / 1.018;
      data[i] = last * 2.4;
    }
    // Crossfade loop ends smoothly so loop boundaries never click
    const fadeSamples = Math.min(2048, Math.floor(len * 0.05));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      data[len - fadeSamples + i] =
        data[len - fadeSamples + i] * (1 - t) + data[i] * t;
    }
    return buf;
  }

  private startAmbienceIfNeeded(ctx: AudioContext): void {
    if (this.ambientStarted || !this.ambientGain || !this.noiseBuffer) return;
    this.ambientStarted = true;

    // Gentle high-altitude city skyline breeze (heavily low-passed brown noise)
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;
    filter.Q.value = 0.55;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.1;
    lfoGain.gain.value = 65;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const windVol = ctx.createGain();
    windVol.gain.value = 0.34;

    wind.connect(filter);
    filter.connect(windVol);
    windVol.connect(this.ambientGain);
    wind.start();
    lfo.start();
    this.windSource = wind;
    this.windLfo = lfo;

    // Subtle warm distant metropolitan skyline drone
    const hum = ctx.createOscillator();
    const humFilter = ctx.createBiquadFilter();
    const humGain = ctx.createGain();
    hum.type = 'sine';
    hum.frequency.value = 58;
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 110;
    humGain.gain.value = 0.09;
    hum.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(this.ambientGain);
    hum.start();
    this.cityHumOsc = hum;
  }

  private startMusicLoopIfNeeded(): void {
    if (this.musicTimerId || typeof window === 'undefined') return;
    this.musicTimerId = window.setInterval(() => {
      this.tickMusicSequencer();
    }, 180);
  }

  /**
   * Plays a click-free, warm low-pass filtered synth voice with smooth attack & exponential decay.
   */
  private playWarmVoice(
    ctx: AudioContext,
    dest: AudioNode,
    opts: {
      type: OscillatorType;
      startFreq: number;
      endFreq?: number;
      peakGain: number;
      attack?: number;
      duration: number;
      cutoff?: number;
      delay?: number;
    },
  ): void {
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const atk = opts.attack ?? 0.006;
    const dur = Math.max(atk + 0.02, opts.duration);

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.startFreq, t0);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, opts.endFreq), t0 + dur);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.cutoff ?? 2400, t0);
    filter.Q.value = 0.7;

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(opts.peakGain, t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.015);
  }

  private tickMusicSequencer(): void {
    if (!this.ctx || !this.musicGain || this.muted || this.ctx.state !== 'running') return;
    if (this.musicMode === 'silent') return;

    const ctx = this.ctx;
    const dest = this.musicGain;
    const step = this.musicStep++;

    if (this.musicMode === 'title') {
      if (step % 4 !== 0) return;
      const notes = [220, 261.63, 329.63, 392, 440, 392, 329.63, 293.66];
      const freq = notes[(step / 4) % notes.length];
      this.playWarmVoice(ctx, dest, {
        type: 'sine',
        startFreq: freq,
        peakGain: 0.14,
        attack: 0.14,
        duration: 0.9,
        cutoff: 1200,
      });
      return;
    }

    const isBoss = this.musicMode === 'boss1' || this.musicMode === 'boss2';
    const isOverdrive = this.musicMode === 'boss2';

    const bassPattern = isBoss
      ? [73.42, 73.42, 87.31, 73.42, 98.0, 87.31, 73.42, 65.41]
      : [82.41, 82.41, 98.0, 82.41, 110.0, 98.0, 73.42, 82.41];

    if (step % 2 === 0 || isOverdrive) {
      const f = bassPattern[Math.floor(step / (isOverdrive ? 1 : 2)) % bassPattern.length];
      this.playWarmVoice(ctx, dest, {
        type: 'triangle',
        startFreq: f,
        peakGain: isOverdrive ? 0.18 : 0.14,
        attack: 0.012,
        duration: 0.16,
        cutoff: isOverdrive ? 540 : 340,
      });
    }

    if (step % 4 === 0 || (isBoss && step % 8 === 6)) {
      this.playWarmVoice(ctx, dest, {
        type: 'sine',
        startFreq: isBoss ? 115 : 98,
        endFreq: 38,
        peakGain: 0.22,
        attack: 0.006,
        duration: 0.13,
        cutoff: 260,
      });
    }

    if (isBoss && (step % 2 === 0 || isOverdrive)) {
      const arp = isOverdrive
        ? [293.66, 349.23, 440, 523.25, 587.33, 523.25, 440, 329.63]
        : [293.66, 329.63, 440, 349.23];
      const f = arp[step % arp.length];
      this.playWarmVoice(ctx, dest, {
        type: 'triangle',
        startFreq: f,
        peakGain: isOverdrive ? 0.075 : 0.055,
        attack: 0.01,
        duration: 0.15,
        cutoff: 1350,
      });
    }
  }

  private pitchJitter(spread = 0.07): number {
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  private sfxDest(): AudioNode | null {
    return this.sfxGain ?? this.ctx?.destination ?? null;
  }

  public playFootstep(sprinting = false): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    const jit = this.pitchJitter(0.12);
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: (sprinting ? 132 : 108) * jit,
      endFreq: 46,
      peakGain: sprinting ? 0.065 : 0.042,
      attack: 0.005,
      duration: 0.06,
      cutoff: 420,
    });
  }

  public playLand(impactSpeed = 10): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    const scale = Math.min(1, Math.max(0.3, impactSpeed / 20));
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: 118,
      endFreq: 36,
      peakGain: 0.14 * scale,
      attack: 0.006,
      duration: 0.14,
      cutoff: 320,
    });
  }

  public playCarbineShot(boosted = false): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    const jit = this.pitchJitter(0.06);
    // Punchy warm bass thump + crisp filtered kinetic transient (zero harsh sawtooth buzz!)
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: (boosted ? 380 : 310) * jit,
      endFreq: 68,
      peakGain: 0.15,
      attack: 0.004,
      duration: 0.095,
      cutoff: 1650,
    });
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: (boosted ? 1150 : 940) * jit,
      endFreq: 210,
      peakGain: 0.075,
      attack: 0.003,
      duration: 0.042,
      cutoff: 2400,
    });
  }

  public playReload(stage: 'start' | 'finish'): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    const freqs = stage === 'start' ? [340, 230] : [460, 720];
    freqs.forEach((f, idx) => {
      this.playWarmVoice(ctx, dest, {
        type: 'triangle',
        startFreq: f,
        endFreq: f * 0.9,
        peakGain: 0.06,
        attack: 0.005,
        duration: 0.065,
        cutoff: 1600,
        delay: idx * 0.075,
      });
    });
  }

  public playWebThwip(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    const jit = this.pitchJitter(0.06);
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: 240 * jit,
      endFreq: 860 * jit,
      peakGain: 0.13,
      attack: 0.006,
      duration: 0.14,
      cutoff: 2100,
    });
  }

  public playPortalFire(color: 'blue' | 'orange'): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    const base = color === 'blue' ? 540 : 410;
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: base * 1.4,
      endFreq: base * 0.55,
      peakGain: 0.13,
      attack: 0.008,
      duration: 0.21,
      cutoff: 2200,
    });
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: base * 2.0,
      endFreq: base * 0.82,
      peakGain: 0.065,
      attack: 0.01,
      duration: 0.19,
      cutoff: 2400,
    });
  }

  public playPortalInvalid(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: 180,
      endFreq: 120,
      peakGain: 0.085,
      attack: 0.006,
      duration: 0.12,
      cutoff: 600,
    });
  }

  public playPortalWarp(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: 230,
      endFreq: 820,
      peakGain: 0.16,
      attack: 0.01,
      duration: 0.22,
      cutoff: 2400,
    });
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: 345,
      endFreq: 1180,
      peakGain: 0.09,
      attack: 0.012,
      duration: 0.24,
      cutoff: 2600,
    });
  }

  public playJump(isWallKick = false): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    const jit = this.pitchJitter(0.05);
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: (isWallKick ? 260 : 185) * jit,
      endFreq: (isWallKick ? 540 : 380) * jit,
      peakGain: 0.1,
      attack: 0.006,
      duration: 0.12,
      cutoff: 1600,
    });
  }

  public playJumpPad(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: 170,
      endFreq: 720,
      peakGain: 0.14,
      attack: 0.008,
      duration: 0.23,
      cutoff: 1800,
    });
  }

  public playSlide(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: 160,
      endFreq: 68,
      peakGain: 0.09,
      attack: 0.008,
      duration: 0.18,
      cutoff: 520,
    });
  }

  public playHitMarker(crit = false): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: crit ? 1420 : 960,
      endFreq: crit ? 1880 : 680,
      peakGain: crit ? 0.12 : 0.08,
      attack: 0.004,
      duration: 0.052,
      cutoff: 2800,
    });
  }

  public playShieldDeflect(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: 620,
      endFreq: 1180,
      peakGain: 0.085,
      attack: 0.005,
      duration: 0.08,
      cutoff: 2000,
    });
  }

  public playEnemyFire(archetype: EnemyArchetype): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    const startF = archetype === 'sniper' ? 980 : archetype === 'aegis' ? 250 : 460;
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: startF,
      endFreq: 90,
      peakGain: archetype === 'sniper' ? 0.11 : 0.075,
      attack: 0.005,
      duration: archetype === 'sniper' ? 0.16 : 0.1,
      cutoff: 1700,
    });
  }

  public playEnemyKill(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: 210,
      endFreq: 42,
      peakGain: 0.17,
      attack: 0.006,
      duration: 0.24,
      cutoff: 700,
    });
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: 820,
      endFreq: 1220,
      peakGain: 0.1,
      attack: 0.008,
      duration: 0.17,
      cutoff: 2400,
      delay: 0.02,
    });
  }

  public playTelegraph(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: 420,
      endFreq: 860,
      peakGain: 0.065,
      attack: 0.015,
      duration: 0.24,
      cutoff: 1800,
    });
  }

  public playAnimeFlashStep(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: 1240,
      endFreq: 135,
      peakGain: 0.15,
      attack: 0.006,
      duration: 0.17,
      cutoff: 2200,
    });
  }

  public playAnimeSlash(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: 1480,
      endFreq: 520,
      peakGain: 0.13,
      attack: 0.008,
      duration: 0.26,
      cutoff: 2400,
    });
    this.playWarmVoice(ctx, dest, {
      type: 'sine',
      startFreq: 280,
      endFreq: 55,
      peakGain: 0.14,
      attack: 0.008,
      duration: 0.25,
      cutoff: 680,
    });
  }

  public playSkyBeam(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: 145,
      endFreq: 38,
      peakGain: 0.21,
      attack: 0.018,
      duration: 0.52,
      cutoff: 520,
    });
  }

  public playBossOverdrive(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    [180, 270, 360, 540, 720].forEach((f, idx) => {
      this.playWarmVoice(ctx, dest, {
        type: 'triangle',
        startFreq: f,
        endFreq: f * 1.35,
        peakGain: 0.075,
        attack: 0.02,
        duration: 0.42,
        cutoff: 1600,
        delay: idx * 0.055,
      });
    });
  }

  public playTutorialComplete(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    [587.33, 880].forEach((f, i) => {
      this.playWarmVoice(ctx, dest, {
        type: 'sine',
        startFreq: f,
        peakGain: 0.11,
        attack: 0.01,
        duration: 0.22,
        cutoff: 2200,
        delay: i * 0.085,
      });
    });
  }

  public playPlayerHurt(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    this.playWarmVoice(ctx, dest, {
      type: 'triangle',
      startFreq: 135,
      endFreq: 44,
      peakGain: 0.18,
      attack: 0.006,
      duration: 0.19,
      cutoff: 480,
    });
  }

  public playWaveClear(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      this.playWarmVoice(ctx, dest, {
        type: 'triangle',
        startFreq: freq,
        peakGain: 0.1,
        attack: 0.012,
        duration: 0.26,
        cutoff: 2200,
        delay: idx * 0.075,
      });
    });
  }

  public playVictoryFanfare(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
      this.playWarmVoice(ctx, dest, {
        type: 'triangle',
        startFreq: freq,
        peakGain: 0.11,
        attack: 0.014,
        duration: 0.42,
        cutoff: 2400,
        delay: idx * 0.095,
      });
    });
  }

  public playDefeat(): void {
    const ctx = this.ensureContext();
    const dest = this.sfxDest();
    if (!ctx || !dest) return;
    [329.63, 277.18, 220, 164.81].forEach((freq, idx) => {
      this.playWarmVoice(ctx, dest, {
        type: 'triangle',
        startFreq: freq,
        peakGain: 0.095,
        attack: 0.014,
        duration: 0.28,
        cutoff: 1200,
        delay: idx * 0.11,
      });
    });
  }

  public dispose(): void {
    if (this.musicTimerId) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = 0;
    }
    try {
      this.windSource?.stop();
      this.windLfo?.stop();
      this.cityHumOsc?.stop();
    } catch {
      // Ignore already-stopped nodes
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
