// Intercept screen: the enciphered message as a decoding worksheet. Each
// cell shows the cipher letter (small, below) and your decoded letter
// (large, above). Tap a cell to pick that cipher letter, then type.
import { cipherElapsed, check, clearGuesses, hint, selectCipher } from '../intercept/controller.js';
import { frequency } from '../intercept/engine.js';
import { formatTime } from '../state/game.js';
import type { State } from '../state/store.js';
import { esc, onAct, patch } from './dom.js';

export class InterceptView {
  private msg: HTMLElement;
  private clock: HTMLElement;
  private sig = '';

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="ci-wrap">
        <header class="ci-head">
          <div class="ci-title">
            <span class="eyebrow" id="ci-eyebrow"></span>
            <h2>Intercept</h2>
          </div>
          <div class="ci-instruments">
            <div class="ci-inst"><span class="ci-win" id="ci-clock">0:00</span><span class="ci-lbl">Clock</span></div>
            <div class="ci-inst"><span class="ci-win" id="ci-filled">0/0</span><span class="ci-lbl">Filled</span></div>
          </div>
        </header>
        <div class="ci-paper"><div class="ci-msg" id="ci-msg" role="group" aria-label="Enciphered message"></div></div>
        <div class="ci-check" id="ci-check" aria-live="polite"></div>
        <div class="ci-foot">
          <p class="ci-status" id="ci-status"></p>
          <div class="ci-controls">
            <button type="button" class="btn ghost small" data-act="clear">Clear</button>
            <button type="button" class="btn ghost small" data-act="hint">Hint</button>
            <button type="button" class="btn primary small" data-act="check">Check</button>
          </div>
        </div>
      </div>`;
    this.msg = root.querySelector('#ci-msg')!;
    this.clock = root.querySelector('#ci-clock')!;
    this.msg.addEventListener('click', (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>('.ci-cell');
      if (cell?.dataset.c) selectCipher(cell.dataset.c);
    });
    onAct(root, {
      check: () => check(),
      hint: () => hint(),
      clear: () => clearGuesses(),
    });
  }

  update(s: State): void {
    const c = s.cipher;
    if (s.screen !== 'cipher' || !c) return;
    this.clock.textContent = formatTime(cipherElapsed());

    const sig = `${c.puzzle.cipher}|${JSON.stringify(c.assign)}|${c.selected}|${c.locked.join('')}|${c.solved}|${c.checks}`;
    if (sig === this.sig) return;
    this.sig = sig;

    const p = c.puzzle;
    patch(this.root.querySelector('#ci-eyebrow')!, c.practice ? 'Practice intercept' : `Daily cipher · No. ${p.number}`);
    const filled = p.letters.filter((l) => c.assign[l]).length;
    this.root.querySelector('#ci-filled')!.textContent = `${filled}/${p.letters.length}`;

    // The message, word by word so words never break across lines.
    const words = p.cipher.split(' ');
    const html = words
      .map((word) => {
        const cells = word
          .split('')
          .map((ch) => {
            if (!/[A-Z]/.test(ch)) {
              return `<span class="ci-punct"><span class="ci-plain">${esc(ch)}</span><span class="ci-cipher">&nbsp;</span></span>`;
            }
            const plain = c.assign[ch] ?? '';
            const cls = [
              'ci-cell',
              plain ? 'filled' : '',
              c.selected === ch ? 'sel' : '',
              c.locked.includes(ch) ? 'locked' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return `<button type="button" class="${cls}" data-c="${ch}" aria-label="Cipher ${ch}${plain ? `, decoded as ${plain}` : ''}"><span class="ci-plain">${plain || '&nbsp;'}</span><span class="ci-cipher">${ch}</span></button>`;
          })
          .join('');
        return `<span class="ci-word">${cells}</span>`;
      })
      .join('');
    patch(this.msg, html);
    this.msg.classList.toggle('solved', c.solved);

    // Check result as a bank of lamps: how many letters are right, never which.
    const lc = c.lastCheck;
    patch(
      this.root.querySelector('#ci-check')!,
      lc
        ? `<span class="ci-lamps">${Array.from({ length: lc.total }, (_, i) => `<i class="ci-lamp${i < lc.correct ? ' on' : ''}"></i>`).join('')}</span>
           <span class="ci-check-txt">Last check: ${lc.correct} of ${lc.total} correct</span>`
        : '<span class="ci-check-txt">Check tells you how many letters are right, not which.</span>',
    );

    const status = this.root.querySelector<HTMLElement>('#ci-status')!;
    if (c.solved) {
      status.textContent = 'Message decoded.';
    } else if (c.selected) {
      const n = frequency(p)[c.selected] ?? 0;
      status.textContent = `Cipher ${c.selected} appears ${n}× · type the letter it stands for`;
    } else {
      status.textContent = 'Every letter is filled. Press Check, or change a letter.';
    }
    this.root.classList.toggle('done', c.solved);

    if (c.selected) {
      this.msg.querySelector('.ci-cell.sel')?.scrollIntoView({ block: 'nearest' });
    }
  }
}
