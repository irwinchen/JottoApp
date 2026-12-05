// Notes panel (scratchpad) and opponent panel. On phones these slide up as
// sheets; on wide screens they sit beside the board as columns.
import { isValidDictionaryWord } from '../../shared/dictionary.js';
import { conflictsWith } from '../../shared/rules.js';
import { clearMarks, closeSheet, pinWord, removePin, setNotes, togglePin, useWord } from '../state/game.js';
import { activeBoard, state, type State } from '../state/store.js';
import { esc, icon, onAct, patch } from './dom.js';
import { miniRows } from './board.js';
import { paperFeed, ROLLER_BOTTOM, ROLLER_TOP } from './paper.js';

export class NotesPanel {
  private input: HTMLInputElement;
  private notes: HTMLTextAreaElement;
  private boardKey = '';

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <header class="panel-head">
        <h2>Notes</h2>
        <button type="button" class="icon-btn sheet-close" data-act="close" aria-label="Close">${icon.close}</button>
      </header>
      ${ROLLER_TOP}
      <div class="panel-body">
      <section class="panel-sec">
        <label class="sec-lbl" for="test-word">Test a word against your clues</label>
        <div class="test-row">
          <input id="test-word" class="field mono" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="WORD" />
          <button type="button" class="btn ghost small" data-act="pin">Pin</button>
          <button type="button" class="btn small" data-act="use">Use</button>
        </div>
        <p class="test-result" id="test-result" aria-live="polite"></p>
      </section>
      <section class="panel-sec">
        <div class="sec-lbl">Pinned candidates</div>
        <ul class="pins" id="pins"></ul>
      </section>
      <section class="panel-sec">
        <div class="sec-row"><span class="sec-lbl">Letters</span><button type="button" class="link-btn" data-act="clear-marks">Clear marks</button></div>
        <div class="marks" id="marks"></div>
      </section>
      <section class="panel-sec grow">
        <label class="sec-lbl" for="notes-text">Notes</label>
        <textarea id="notes-text" class="field notes" rows="3" maxlength="500" placeholder="Patterns, hunches, _ A _ E _"></textarea>
      </section>
      </div>
      ${ROLLER_BOTTOM}`;
    paperFeed(root);
    this.input = root.querySelector('#test-word')!;
    this.notes = root.querySelector('#notes-text')!;
    this.input.addEventListener('input', () => {
      this.input.value = this.input.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, state.length);
      this.renderTest();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        pinWord(this.input.value);
        this.input.value = '';
        this.renderTest();
      }
    });
    this.notes.addEventListener('input', () => setNotes(this.notes.value));
    onAct(root, {
      close: () => closeSheet(),
      pin: () => {
        pinWord(this.input.value);
        this.input.value = '';
        this.renderTest();
      },
      use: () => {
        if (this.input.value) useWord(this.input.value);
      },
      'pin-toggle': (el) => togglePin(Number(el.dataset.i)),
      'pin-use': (el) => useWord(el.dataset.w ?? ''),
      'pin-remove': (el) => removePin(Number(el.dataset.i)),
      'clear-marks': () => clearMarks(),
      letter: (el) => {
        this.input.value = (this.input.value + (el.dataset.l ?? '')).slice(0, state.length);
        this.renderTest();
      },
    });
  }

  private renderTest(): void {
    const out = this.root.querySelector<HTMLElement>('#test-result')!;
    const w = this.input.value;
    if (state.screen !== 'game' || !w) {
      out.textContent = '';
      out.className = 'test-result';
      return;
    }
    if (w.length < state.length) {
      out.textContent = `${state.length - w.length} more letter${state.length - w.length > 1 ? 's' : ''}`;
      out.className = 'test-result';
      return;
    }
    const known = isValidDictionaryWord(w, state.length);
    const bad = conflictsWith(w, activeBoard().guesses);
    if (bad.length) {
      out.textContent = `Doesn't fit row${bad.length > 1 ? 's' : ''} ${bad.join(', ')}${known ? '' : ' · not in word list'}`;
      out.className = 'test-result bad';
    } else {
      out.textContent = known ? 'Fits every clue so far' : 'Fits, but not in the word list';
      out.className = `test-result ${known ? 'good' : 'warn'}`;
    }
  }

  update(s: State): void {
    this.root.classList.toggle('open', s.sheet === 'notes');
    if (s.screen !== 'game') return;
    const b = activeBoard();
    const key = `${s.mode}:${s.active}:${s.secrets.join('')}`;
    if (key !== this.boardKey) {
      this.boardKey = key;
      this.notes.value = b.notes;
      this.input.value = '';
    }
    this.renderTest();
    patch(
      this.root.querySelector('#pins')!,
      b.pins.length
        ? b.pins
            .map((p, i) => {
              const bad = conflictsWith(p.word, b.guesses).length > 0;
              return `<li class="pin${p.crossed || bad ? ' crossed' : ''}">
                <button type="button" class="pin-word mono" data-act="pin-toggle" data-i="${i}" aria-label="Cross out ${esc(p.word)}">${esc(p.word)}</button>
                ${bad ? '<span class="pin-flag">no longer fits</span>' : ''}
                <button type="button" class="link-btn" data-act="pin-use" data-w="${esc(p.word)}">Use</button>
                <button type="button" class="icon-btn tiny" data-act="pin-remove" data-i="${i}" aria-label="Remove">${icon.close}</button>
              </li>`;
            })
            .join('')
        : '<li class="muted">Pin words you want to try later.</li>',
    );
    patch(
      this.root.querySelector('#marks')!,
      Object.entries(b.marks)
        .map(([l, m]) => `<button type="button" class="mark-chip m-${m}" data-act="letter" data-l="${l}">${l}</button>`)
        .join(''),
    );
  }
}

export class OpponentPanel {
  private body: HTMLElement;
  private title: HTMLElement;
  private revealWord = false;
  private sig = '';
  private lastCount = 0;

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <header class="panel-head">
        <h2 id="opp-title"></h2>
        <button type="button" class="icon-btn sheet-close" data-act="close" aria-label="Close">${icon.close}</button>
      </header>
      ${ROLLER_TOP}
      <div class="panel-body"><div id="opp-content"></div></div>
      ${ROLLER_BOTTOM}`;
    this.body = root.querySelector('.panel-body')!;
    this.title = root.querySelector('#opp-title')!;
    paperFeed(root);
    onAct(root, {
      close: () => closeSheet(),
      reveal: () => {
        this.revealWord = !this.revealWord;
        this.sig = '';
        this.update(state);
      },
    });
  }

  update(s: State): void {
    this.root.classList.toggle('open', s.sheet === 'opponent');
    this.root.classList.toggle('hidden', s.mode === 'solo' || s.screen !== 'game');
    if (s.mode === 'solo' || s.screen !== 'game') return;
    const other = s.boards[s.active === 0 ? 1 : 0];
    const myWordForThem = s.secrets[s.active === 0 ? 1 : 0];
    const sig = `${other.name}|${other.guesses.length}|${myWordForThem}|${this.revealWord}|${s.cpuThinking}|${s.length}`;
    if (sig === this.sig) return;
    this.sig = sig;
    const title = s.mode === 'cpu' ? 'CPU' : esc(other.name);
    const shown = this.revealWord || s.over ? esc(myWordForThem) : '•'.repeat(s.length);
    patch(this.title, title);
    patch(
      this.root.querySelector('#opp-content')!,
      `<section class="panel-sec">
        <div class="sec-row"><span class="sec-lbl">Your word for ${title}</span>
          ${myWordForThem ? `<button type="button" class="link-btn" data-act="reveal">${this.revealWord ? 'Hide' : 'Show'}</button>` : ''}</div>
        <div class="secret mono">${myWordForThem ? shown : '—'}</div>
      </section>
      <section class="panel-sec grow">
        <div class="sec-lbl">${title}'s guesses ${s.cpuThinking ? '<span class="thinking-dot">thinking</span>' : ''}</div>
        ${miniRows(other, s.length)}
      </section>`,
    );
    // A new guess feeds out like tape: roll the paper to the newest line.
    if (other.guesses.length > this.lastCount) {
      this.body.scrollTo({ top: this.body.scrollHeight, behavior: 'smooth' });
    }
    this.lastCount = other.guesses.length;
  }
}
