// On-screen keyboard. Built once; updates only touch classes.
// Tap types a letter. Long-press (or right-click) cycles its mark.
// In "Mark" mode, a tap marks instead of typing.
import { cycleMark, key } from '../state/game.js';
import { activeBoard, state, type State } from '../state/store.js';
import { icon } from './dom.js';

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const LONG_PRESS_MS = 420;

export class Keyboard {
  private keys = new Map<string, HTMLButtonElement>();
  private sig = '';

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = ROWS.map((row, i) => {
      const letters = row
        .split('')
        .map(
          (l) =>
            `<button type="button" class="key" data-k="${l}" aria-label="${l}"><span class="cap"><span class="cap-l">${l}</span></span></button>`,
        )
        .join('');
      if (i < 2) return `<div class="kb-row kb-row-${i}">${letters}</div>`;
      return `<div class="kb-row kb-row-2">
        <button type="button" class="key key-wide key-enter" data-k="ENTER" aria-label="Enter"><span class="cap"><span class="cap-l">Enter</span></span></button>
        ${letters}
        <button type="button" class="key key-wide key-back" data-k="BACK" aria-label="Backspace"><span class="cap"><span class="cap-l">${icon.back}</span></span></button>
      </div>`;
    }).join('');
    root.querySelectorAll<HTMLButtonElement>('.key').forEach((b) => this.keys.set(b.dataset.k!, b));
    this.bind();
  }

  private bind(): void {
    let timer: number | undefined;
    let longFired = false;
    let pressed: HTMLButtonElement | null = null;

    const clear = () => {
      window.clearTimeout(timer);
      pressed?.classList.remove('down');
      pressed = null;
    };

    this.root.addEventListener('pointerdown', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.key');
      if (!btn || e.button !== 0) return; // right-click marks via contextmenu
      e.preventDefault(); // keep focus and stop double-tap zoom
      pressed = btn;
      btn.classList.add('down');
      longFired = false;
      const k = btn.dataset.k!;
      if (k.length === 1 && state.screen === 'game') {
        timer = window.setTimeout(() => {
          longFired = true;
          cycleMark(k);
          navigator.vibrate?.(12);
        }, LONG_PRESS_MS);
      }
    });

    this.root.addEventListener('pointerup', (e) => {
      const btn = pressed;
      clear();
      if (!btn || longFired) return;
      if (!btn.contains(e.target as Node)) return;
      key(btn.dataset.k!);
    });

    this.root.addEventListener('pointercancel', clear);
    this.root.addEventListener('pointerleave', clear);
    this.root.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.key');
      const k = btn?.dataset.k;
      // Touch long-press can fire this too; whichever comes first wins.
      if (!k || k.length !== 1 || state.screen !== 'game') return;
      if (pressed) {
        if (longFired) return;
        window.clearTimeout(timer);
        longFired = true;
      }
      cycleMark(k);
    });
  }

  update(s: State): void {
    const inGame = s.screen === 'game';
    let marks: Record<string, string> | null = inGame ? activeBoard().marks : null;
    let locked = s.busy || (inGame && (s.over || s.offerToken || activeBoard().finished));
    if (s.screen === 'patch' && s.patch) {
      marks = null;
      locked = s.patch.finished;
    }
    if (s.screen === 'rotor' && s.rotor) {
      marks = null;
      locked = s.rotor.solved || s.rotor.gaveUp;
    }
    if (s.screen === 'cipher' && s.cipher) {
      // In Intercept, a lit key means you've already used that letter.
      const used = new Set(Object.values(s.cipher.assign));
      marks = Object.fromEntries([...this.keys.keys()].map((k) => [k, used.has(k) ? 'in' : 'none']));
      locked = s.cipher.solved;
    }
    const sig = `${s.screen}|${locked}|${s.markMode}|${marks ? Object.values(marks).join('') : ''}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.root.classList.toggle('locked', locked);
    this.root.classList.toggle('mark-mode', inGame && s.markMode);
    for (const [k, btn] of this.keys) {
      const m = marks?.[k] ?? 'none';
      btn.classList.toggle('mark-out', m === 'out');
      btn.classList.toggle('mark-in', m === 'in');
    }
  }
}
