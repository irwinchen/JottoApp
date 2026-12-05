// "Incoming transmission": a loud, hard-to-miss alert each time the CPU or
// the online opponent guesses. Their word types out on a strip of tape, the
// score rolls in, and the alert escalates as they close in on your word.
import { audio } from '../core/audio.js';
import type { OpponentGuessInfo } from '../state/game.js';
import { rotor } from './board.js';
import { esc } from './dom.js';

const LETTER_MS = 85;

type Heat = 'calm' | 'hot' | 'danger';

function describe(info: OpponentGuessInfo): { heat: Heat; note: string } {
  const who = info.isCpu ? 'The CPU' : info.name;
  if (info.exact) return { heat: 'danger', note: `${who} cracked your word!` };
  if (info.overlap === info.length) return { heat: 'hot', note: `${who} has all your letters` };
  if (info.overlap === info.length - 1) return { heat: 'hot', note: `${who} is one letter away` };
  if (info.overlap > info.prevBest && info.guessNumber > 1) return { heat: 'calm', note: `${who}'s best guess yet` };
  return { heat: 'calm', note: 'Your move' };
}

export class OpponentAlert {
  private hideTimer: number | undefined;
  private soundTimers: number[] = [];

  constructor(private readonly root: HTMLElement) {
    root.addEventListener('click', () => this.hide());
  }

  show(info: OpponentGuessInfo): void {
    const { heat, note } = describe(info);
    const len = info.length;
    const letters = info.word
      .split('')
      .map((l, i) => `<span class="oa-l" style="--i:${i}">${esc(l)}</span>`)
      .join('');
    const typedMs = info.word.length * LETTER_MS;

    this.root.className = 'opp-alert';
    this.root.innerHTML = `<div class="oa-card oa-${heat}" style="--typed:${typedMs}ms">
      <div class="oa-head">
        <span class="oa-lamp" aria-hidden="true"></span>
        <span class="oa-from">Incoming · ${esc(info.name)}</span>
        <span class="oa-n">Guess ${info.guessNumber}</span>
      </div>
      <div class="oa-body">
        <div class="oa-tape" aria-label="${esc(info.word)}">${letters}</div>
        <div class="oa-score" aria-label="${info.overlap} of ${len}">
          <span class="oa-rotor">${rotor(info.overlap, len)}</span>
          <span class="oa-num">${info.overlap}</span>
          <span class="oa-of">of ${len}</span>
        </div>
      </div>
      <div class="oa-note">${esc(note)}</div>
    </div>`;
    void this.root.offsetWidth; // restart the slide-in
    this.root.classList.add('show');

    // Teleprinter sound: a clack per letter, then the score lands.
    this.soundTimers.forEach((t) => window.clearTimeout(t));
    this.soundTimers = info.word
      .split('')
      .map((_, i) => window.setTimeout(() => audio.play('clack', 1.05 + Math.random() * 0.1), 120 + i * LETTER_MS));
    this.soundTimers.push(
      window.setTimeout(() => {
        if (heat === 'danger') audio.play('invalid', 0.8);
        else audio.play('reveal', heat === 'hot' ? 1.2 : 0.9);
      }, 160 + typedMs),
    );
    if (heat !== 'calm') navigator.vibrate?.(heat === 'danger' ? [80, 50, 80, 50, 160] : [60, 40, 60]);

    // Kick the opponent gauge so the eye goes there too.
    const gauge = document.querySelector<HTMLElement>('.gauge-btn');
    if (gauge) {
      gauge.classList.remove('hit');
      void gauge.offsetWidth;
      gauge.classList.add('hit');
    }

    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.hide(), heat === 'danger' ? 5200 : heat === 'hot' ? 4200 : 3400);
  }

  hide(): void {
    window.clearTimeout(this.hideTimer);
    this.root.classList.remove('show');
  }
}
