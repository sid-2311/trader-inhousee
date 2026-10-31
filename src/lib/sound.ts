/**
 * Web Audio API synthesized sound generator for Trader.
 * Zero external audio files required, runs seamlessly in any modern browser.
 */

class SoundManager {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private lastTickTime: number = 0;
  private musicEnabled: boolean = false;
  private musicNodes: { gain: GainNode; oscs: OscillatorNode[]; timer: ReturnType<typeof setInterval> } | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const savedMute = localStorage.getItem('trader_sound_muted');
        if (savedMute !== null) {
          this.muted = savedMute === 'true';
        }
        this.musicEnabled = localStorage.getItem('trader_music_enabled') === 'true';
      } catch {
        // Ignore storage errors in restrictive iframes
      }
    }
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  /**
   * Background music is a quiet synthesized pad, independent of the effects mute.
   * Browsers only allow audio after a user gesture, so call this from a click handler.
   */
  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('trader_music_enabled', String(enabled));
      } catch {
        // Ignore storage errors in restrictive iframes
      }
    }
    if (enabled) this.startMusic();
    else this.stopMusic();
  }

  private startMusic(): void {
    if (this.musicNodes) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.025, ctx.currentTime + 1.5);
      filter.connect(gain);
      gain.connect(ctx.destination);

      // Slow progression of minor chords (A, F, C, G roots)
      const chords = [
        [220.0, 261.63, 329.63],
        [174.61, 220.0, 261.63],
        [130.81, 196.0, 261.63],
        [196.0, 246.94, 293.66],
      ];
      const oscs = chords[0].map((freq) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.connect(filter);
        osc.start();
        return osc;
      });

      let idx = 0;
      const timer = setInterval(() => {
        idx = (idx + 1) % chords.length;
        oscs.forEach((osc, i) => osc.frequency.setTargetAtTime(chords[idx][i], ctx.currentTime, 0.6));
      }, 4000);

      this.musicNodes = { gain, oscs, timer };
    } catch {
      // Audio playback failed
    }
  }

  private stopMusic(): void {
    const nodes = this.musicNodes;
    if (!nodes || !this.ctx) return;
    this.musicNodes = null;
    clearInterval(nodes.timer);
    const ctx = this.ctx;
    try {
      nodes.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
      nodes.oscs.forEach((osc) => osc.stop(ctx.currentTime + 1));
    } catch {
      // Audio playback failed
    }
  }

  /** Resume music saved as enabled; call from the first user gesture of the session. */
  public resumeMusicIfEnabled(): void {
    if (this.musicEnabled) this.startMusic();
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('trader_sound_muted', String(muted));
      } catch {
        // Ignore storage errors in restrictive iframes
      }
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public playClick(): void {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.04);
    } catch {
      // Audio playback failed
    }
  }

  public playBetAccepted(): void {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      [440, 660].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.06);
        gain.gain.setValueAtTime(0.12, now + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.08);
      });
    } catch {
      // Audio playback failed
    }
  }

  public playTick(multiplier: number): void {
    if (this.muted) return;
    const nowMs = Date.now();
    // Throttle ticks to avoid audio clutter
    if (nowMs - this.lastTickTime < 140) return;
    this.lastTickTime = nowMs;

    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const baseFreq = Math.min(1200, 300 + (multiplier - 1) * 80);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
      gain.gain.setValueAtTime(0.03, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.03);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.03);
    } catch {
      // Audio playback failed
    }
  }

  public playCashout(): void {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      // Cheerful ascending arpeggio (C5, E5, G5, C6)
      const freqs = [523.25, 659.25, 783.99, 1046.5];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.18, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.25);
      });
    } catch {
      // Audio playback failed
    }
  }

  public playCrash(): void {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      // Low bass drop / breaker snap
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(35, now + 0.35);

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
    } catch {
      // Audio playback failed
    }
  }
}

export const soundManager = new SoundManager();
