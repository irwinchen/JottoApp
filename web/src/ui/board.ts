// The guess grid: one row per guess, letter tiles plus an overlap dial.
// Tap a letter in a past guess to cycle its mark, same as the keyboard.
import { acceptToken, cycleMark, toast } from '../state/game.js';
import { activeBoard, maxGuesses, type Board, type State } from '../state/store.js';
import { esc, patch } from './dom.js';
import { dialSvg } from './gauge.js';

export class BoardView {
  private animated = '';
  private lastShake = 0;

  constructor(private readonly root: HTMLElement) {
    root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-act="spend"]')) {
        acceptToken();
        return;
      }
      if (target.closest('.extra-hint')) {
        toast('If your 8th guess misses, spend 1 token here to unlock a 9th row.', 'info', 3200);
        return;
      }
      const tile = target.closest<HTMLElement>('.tile[data-l]');
      if (tile) cycleMark(tile.dataset.l!);
    });
  }

  update(s: State): void {
    if (s.screen !== 'game') return;
    const b = activeBoard();
    const len = s.length;
    const rows = maxGuesses(b);
    const revealKey = s.lastRevealRow !== null ? `${s.active}:${s.lastRevealRow}:${b.guesses.length}` : '';
    const reveal = revealKey && revealKey !== this.animated ? s.lastRevealRow : null;

    const html: string[] = [];
    for (let r = 0; r < rows; r++) {
      const g = b.guesses[r];
      if (g) {
        html.push(this.pastRow(b, r, reveal === r));
      } else if (r === b.guesses.length && !b.finished) {
        html.push(this.inputRow(b, len, s.busy, r === 8));
      } else {
        html.push(this.emptyRow(len, r, r === 8));
      }
    }
    // The 9th guess, bought with a token: a hint strip while it's available,
    // and a locked row with an unlock button the moment you run out.
    const extraAllowed = s.mode !== 'online' && !b.extra && !s.over;
    let rowsForSizing = rows;
    if (extraAllowed && s.offerToken) {
      html.push(this.offerRow(len, s.stats.tokens));
      rowsForSizing = 9;
    } else if (extraAllowed && !b.finished && s.stats.tokens > 0) {
      html.push(this.extraHint());
      rowsForSizing = 8.4;
    }
    const changed = patch(
      this.root,
      `<div class="grid len-${len}" style="--len:${len};--rows:${rowsForSizing}">${html.join('')}</div>`,
    );
    if (changed && reveal !== null) this.animated = revealKey;

    if (s.shakeRow !== this.lastShake) {
      this.lastShake = s.shakeRow;
      const row = this.root.querySelector<HTMLElement>('.row.current');
      if (row) {
        row.classList.remove('shake');
        void row.offsetWidth;
        row.classList.add('shake');
      }
    }
    if (changed) {
      // Wait a frame: the bar under the board can change height in the same
      // render, which would leave the target row half hidden.
      requestAnimationFrame(() => {
        const offer = this.root.querySelector('.row.offer');
        if (offer) offer.scrollIntoView({ block: 'end', behavior: 'smooth' });
        else this.root.querySelector('.row.current, .row.reveal')?.scrollIntoView({ block: 'nearest' });
      });
    }
  }

  private pastRow(b: Board, r: number, reveal: boolean): string {
    const g = b.guesses[r];
    const tiles = g.word
      .split('')
      .map(
        (l, i) =>
          `<button type="button" class="tile filled m-${b.marks[l] ?? 'none'}" data-l="${l}" style="--i:${i}" aria-label="${l}, ${b.marks[l] === 'out' ? 'ruled out' : b.marks[l] === 'in' ? 'in the word' : 'unmarked'}">${l}</button>`,
      )
      .join('');
    const cls = ['row', 'past', g.exact ? 'solved' : '', reveal ? 'reveal' : ''].join(' ');
    return `<div class="${cls}" role="group" aria-label="Guess ${r + 1}: ${esc(g.word)}, ${g.overlap} matching">
      <span class="row-n">${r + 1}</span>
      <div class="tiles">${tiles}</div>
      <div class="row-dial ${g.exact ? 'exact' : ''}">${dialSvg(g.overlap, g.word.length, { stepTicks: true, text: String(g.overlap), cls: 'dial-row' })}${rotor(g.overlap, g.word.length)}</div>
    </div>`;
  }

  private inputRow(b: Board, len: number, busy: boolean, bought = false): string {
    const tiles: string[] = [];
    for (let i = 0; i < len; i++) {
      const l = b.input[i] ?? '';
      const cursor = i === b.input.length ? ' cursor' : '';
      tiles.push(`<div class="tile${l ? ' typed' : ''}${cursor}">${esc(l)}</div>`);
    }
    return `<div class="row current${busy ? ' busy' : ''}${bought ? ' bought' : ''}" aria-label="${bought ? 'Bonus 9th guess' : 'Current guess'}">
      <span class="row-n">${b.guesses.length + 1}${bought ? '<i class="row-gem" title="Bought with a token"></i>' : ''}</span>
      <div class="tiles">${tiles.join('')}</div>
      <div class="row-dial pending">${dialSvg(0, len, { stepTicks: true, text: '', cls: 'dial-row' })}${rotor(null, len)}</div>
    </div>`;
  }

  private emptyRow(len: number, r: number, bought = false): string {
    return `<div class="row empty${bought ? ' bought' : ''}" aria-hidden="true">
      <span class="row-n">${r + 1}${bought ? '<i class="row-gem"></i>' : ''}</span>
      <div class="tiles">${'<div class="tile"></div>'.repeat(len)}</div>
      <div class="row-dial blank"></div>
    </div>`;
  }

  private offerRow(len: number, tokens: number): string {
    return `<div class="row offer" role="group" aria-label="Locked 9th guess">
      <span class="row-n">9</span>
      <div class="tiles">${lockedTiles(len)}
        <button type="button" class="offer-btn" data-act="spend">
          <span class="offer-main">Unlock for 1 <i class="token-gem" aria-hidden="true"></i> token</span>
          <span class="offer-sub">You have ${tokens}</span>
        </button>
      </div>
      <div class="row-dial blank"></div>
    </div>`;
  }

  private extraHint(): string {
    return `<button type="button" class="row extra-hint">
      <span class="row-n">9</span>
      <span class="hint-text"><i class="token-gem" aria-hidden="true"></i> 9th guess available · 1 token if you need it</span>
    </button>`;
  }
}

/** Builds the locked 9th row and the hint strip (kept outside the class for brevity). */
function lockedTiles(len: number): string {
  return '<div class="tile locked"></div>'.repeat(len);
}

/** Compact read-only list of another board's guesses (CPU or opponent). */
export function miniRows(b: Board, len: number): string {
  if (!b.guesses.length) return '<p class="muted">No guesses yet.</p>';
  return `<ol class="mini-rows">${b.guesses
    .map(
      (g) =>
        `<li class="${g.exact ? 'solved' : ''}"><span class="mini-word">${esc(g.word)}</span><span class="mini-dial">${dialSvg(g.overlap, len, { stepTicks: true, text: String(g.overlap), cls: 'dial-row' })}${rotor(g.overlap, len)}</span></li>`,
    )
    .join('')}</ol>`;
}


/**
 * Enigma-style rotor window: a numbered ring behind a small window, with a
 * ribbed thumbwheel beside it. The Workshop theme shows this in place of the
 * row dial; on reveal the ring rolls from 0 up to the score.
 */
export function rotor(value: number | null, max: number): string {
  const digits = value === null ? ['–'] : Array.from({ length: max + 1 }, (_, i) => String(i));
  const v = value ?? 0;
  return `<span class="rotor" style="--v:${v};--n:${digits.length}" aria-hidden="true"><span class="rotor-wheel"></span><span class="rotor-win"><span class="rotor-strip">${digits
    .map((d) => `<span>${d}</span>`)
    .join('')}</span></span></span>`;
}
