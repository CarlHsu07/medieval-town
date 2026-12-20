export interface AudioSettings {
  enabled: boolean;
  volume: number; // 0..1
}

const AUDIO_STORAGE_KEY = 'medieval_town_audio_v1';

/**
 * Lightweight Web Audio API procedural sound synthesizer (zero external audio assets).
 * Disabled by default to respect player silence preferences.
 */
export class SoundSynth {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private volume = 0.5;

  constructor() {
    this.loadSettings();
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      if (typeof parsed.enabled === 'boolean') this.enabled = parsed.enabled;
      if (typeof parsed.volume === 'number') {
        this.volume = Math.max(0, Math.min(1, parsed.volume));
      }
    } catch {
      // ignore storage errors
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(
        AUDIO_STORAGE_KEY,
        JSON.stringify({ enabled: this.enabled, volume: this.volume })
      );
    } catch {
      // ignore
    }
  }

  getSettings(): AudioSettings {
    return { enabled: this.enabled, volume: this.volume };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.saveSettings();
    if (enabled) {
      this.ensureContext();
      this.playClick();
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.saveSettings();
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0.001) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const win = window as Window & { webkitAudioContext?: typeof AudioContext };
      const Ctor = window.AudioContext || win.webkitAudioContext;
      if (Ctor) this.ctx = new Ctor();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainScale = 0.18
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

    const peak = this.volume * gainScale;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick(): void {
    this.playTone(520, 440, 0.05, 'triangle', 0.12);
  }

  playBuild(): void {
    this.playTone(220, 330, 0.12, 'triangle', 0.22);
  }

  playDemolish(): void {
    this.playTone(180, 95, 0.16, 'sawtooth', 0.14);
  }

  playCoin(): void {
    this.playTone(880, 1175, 0.14, 'sine', 0.16);
  }

  playAlert(): void {
    this.playTone(440, 310, 0.24, 'square', 0.12);
  }
}
