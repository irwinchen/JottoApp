// Small Web Audio player. Replaces Howler: decodes the WAV effects once after
// the first user gesture, and streams the music through an <audio> element.

export type Sfx = 'clack' | 'backspace' | 'submit' | 'reveal' | 'win' | 'invalid' | 'tick' | 'token';

const SFX: Record<Sfx, number> = {
  clack: 0.35,
  backspace: 0.3,
  submit: 0.45,
  reveal: 0.4,
  win: 0.5,
  invalid: 0.35,
  tick: 0.25,
  token: 0.45,
};

class Audio {
  private ctx: AudioContext | null = null;
  private buffers = new Map<Sfx, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private music: HTMLAudioElement | null = null;
  sound = true;
  musicOn = false;

  /** Call from a user gesture. Safe to call many times. */
  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.loading) this.loading = this.loadAll();
    this.syncMusic();
  }

  private async loadAll(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    await Promise.all(
      (Object.keys(SFX) as Sfx[]).map(async (name) => {
        try {
          const res = await fetch(`/audio/sfx_${name}.wav`);
          const buf = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(name, buf);
        } catch {
          /* missing effect: stay silent */
        }
      }),
    );
  }

  play(name: Sfx, rate = 1): void {
    if (!this.sound || !this.ctx) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate;
    gain.gain.value = SFX[name];
    src.connect(gain).connect(this.ctx.destination);
    src.start();
  }

  setSound(on: boolean): void {
    this.sound = on;
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    this.syncMusic();
  }

  private syncMusic(): void {
    if (this.musicOn && this.ctx) {
      if (!this.music) {
        this.music = new window.Audio('/audio/bgm_puzzle.mp3');
        this.music.loop = true;
        this.music.volume = 0.25;
      }
      void this.music.play().catch(() => undefined);
    } else {
      this.music?.pause();
    }
  }
}

export const audio = new Audio();
