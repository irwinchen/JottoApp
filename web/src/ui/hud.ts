// Top bar, gauge strip and the action bar above the keyboard.
import {
  acceptToken,
  declineToken,
  formatTime,
  goTitle,
  openSheet,
  playAgain,
  setMarkMode,
  soloElapsed,
  toast,
} from '../state/game.js';
import { activeBoard, maxGuesses, state, type State } from '../state/store.js';
import { esc, icon, onAct, patch } from './dom.js';
import { Gauge } from './gauge.js';

const SOLO_CLOCK_MAX = 150; // seconds; the speed bonus runs out here

function modeLabel(s: State): string {
  switch (s.mode) {
    case 'solo':
      return `Solo<span class="pill-extra"> · ${s.length} letters</span>`;
    case 'cpu':
      return `vs CPU<span class="pill-extra"> · ${s.length} letters</span>`;
    case 'local':
      return s.screen === 'game' ? `${esc(activeBoard().name)}'s turn` : `Pass &amp; play<span class="pill-extra"> · ${s.length}</span>`;
    case 'online':
      return s.online ? `Room ${esc(s.online.code)}<span class="pill-extra"> · ${s.length}</span>` : 'Online';
  }
}

export class TopBar {
  private leaveArmed = 0;

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <button type="button" class="brand" data-act="menu" aria-label="Main menu">
        <span class="brand-mark" aria-hidden="true">J</span><span class="brand-name">Jotto</span>
      </button>
      <span class="mode-pill" id="mode-pill"></span>
      <div class="top-actions">
        <button type="button" class="icon-btn" data-act="notes" aria-label="Notes and scratchpad">${icon.notes}</button>
        <button type="button" class="icon-btn" data-act="help" aria-label="How to play">${icon.help}</button>
        <button type="button" class="icon-btn" data-act="settings" aria-label="Settings">${icon.settings}</button>
      </div>`;
    onAct(root, {
      menu: () => this.leave(),
      notes: () => openSheet('notes'),
      help: () => openSheet('help'),
      settings: () => openSheet('settings'),
    });
  }

  private leave(): void {
    const inProgress = state.screen === 'game' && !state.over && state.mode !== 'online';
    if (inProgress && Date.now() - this.leaveArmed > 2500) {
      this.leaveArmed = Date.now();
      toast('Tap the logo again to leave this game', 'info', 2500);
      return;
    }
    goTitle();
  }

  update(s: State): void {
    patch(this.root.querySelector('#mode-pill')!, modeLabel(s));
    this.root.classList.toggle('in-game', s.screen === 'game');
  }
}

export class GaugeStrip {
  private left: Gauge;
  private right: Gauge;
  private sig = '';

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="gauge-cell">
        <div class="gauge" id="g-left"></div>
        <div class="gauge-cap"><span class="gauge-val" id="g-left-val"></span><span class="gauge-lbl">Guesses left</span></div>
      </div>
      <button type="button" class="gauge-cell gauge-btn" data-act="opponent">
        <div class="gauge" id="g-right"></div>
        <div class="gauge-cap"><span class="gauge-val" id="g-right-val"></span><span class="gauge-lbl" id="g-right-lbl"></span></div>
      </button>
      <button type="button" class="token-chip" data-act="tokens" aria-label="Tokens">
        <span class="token-gem" aria-hidden="true"></span><span id="token-n"></span><span class="token-lbl">tokens</span>
      </button>`;
    this.left = new Gauge(root.querySelector('#g-left')!);
    this.right = new Gauge(root.querySelector('#g-right')!);
    onAct(root, {
      opponent: () => {
        if (state.mode !== 'solo') openSheet('opponent');
      },
      tokens: () =>
        toast('Win fast to earn tokens. Spend one for a 9th guess when you run out.', 'info', 3200),
    });
  }

  /** Called every frame-ish for the solo clock; cheap when nothing changed. */
  update(s: State): void {
    if (s.screen !== 'game') return;
    const b = activeBoard();
    const max = maxGuesses(b);
    const left = max - b.guesses.length;
    const other = s.boards[s.active === 0 ? 1 : 0];
    const best = Math.max(0, ...other.guesses.map((g) => g.overlap));
    const secs = s.mode === 'solo' ? Math.floor(soloElapsed() / 1000) : 0;
    const sig = `${s.mode}|${s.active}|${max}|${left}|${best}|${other.guesses.length}|${other.won}|${secs}|${s.stats.tokens}|${s.length}|${s.cpuThinking}|${esc(other.name)}`;
    if (sig === this.sig) return;
    this.sig = sig;

    this.left.set(left, max, { stepTicks: true, zone: [0, 2], text: String(left), cls: 'dial-hud' });
    this.root.querySelector('#g-left-val')!.textContent = `${left} of ${max}`;

    const rightBtn = this.root.querySelector<HTMLButtonElement>('.gauge-btn')!;
    if (s.mode === 'solo') {
      this.right.set(Math.min(secs, SOLO_CLOCK_MAX), SOLO_CLOCK_MAX, {
        marks: [45, 90],
        zone: [0, 45],
        text: formatTime(secs * 1000),
        cls: 'dial-hud dial-clock',
      });
      this.root.querySelector('#g-right-val')!.textContent = formatTime(secs * 1000);
      this.root.querySelector('#g-right-lbl')!.textContent = secs <= 45 ? 'Speed bonus: 3' : secs <= 90 ? 'Speed bonus: 2' : 'Clock';
      rightBtn.disabled = true;
    } else {
      const who = s.mode === 'cpu' ? 'CPU' : other.name;
      this.right.set(best, s.length, { stepTicks: true, text: other.won ? '★' : String(best), cls: 'dial-hud' });
      this.root.querySelector('#g-right-val')!.textContent = other.won
        ? `Solved in ${other.guesses.length}`
        : `${best} of ${s.length} · ${other.guesses.length} tries`;
      this.root.querySelector('#g-right-lbl')!.textContent = s.cpuThinking ? 'CPU is thinking…' : `${who} closest`;
      rightBtn.disabled = false;
    }
    this.root.classList.toggle('thinking', s.cpuThinking);
    this.root.querySelector('#token-n')!.textContent = String(s.stats.tokens);
  }
}

export class ActionBar {
  constructor(private readonly root: HTMLElement) {
    onAct(root, {
      type: () => setMarkMode(false),
      mark: () => setMarkMode(true),
      flip: () => setMarkMode(!state.markMode),
      spend: () => acceptToken(),
      decline: () => declineToken(),
      result: () => openSheet('result'),
      again: () => playAgain(),
      menu: () => goTitle(),
      opponent: () => openSheet('opponent'),
    });
  }

  update(s: State): void {
    if (s.screen !== 'game') return;
    const b = activeBoard();
    let html: string;
    if (s.offerToken) {
      html = `<p class="bar-msg">Out of guesses. Buy a 9th?</p>
        <div class="bar-btns"><button type="button" class="btn ghost small" data-act="decline">No</button>
        <button type="button" class="btn primary small" data-act="spend">Spend 1 token</button></div>`;
    } else if (s.over) {
      html = `<div class="bar-btns wide"><button type="button" class="btn ghost" data-act="menu">Menu</button>
        <button type="button" class="btn ghost" data-act="result">Result</button>
        <button type="button" class="btn primary" data-act="again">Play again</button></div>`;
    } else {
      let msg = '';
      if (s.cpuThinking) msg = 'CPU is thinking…';
      else if (s.busy && s.mode === 'online') msg = 'Sending…';
      else if (b.finished && s.mode === 'online') msg = `Waiting for ${esc(s.boards[1].name)} to finish`;
      else if (b.guesses.length === 0) msg = s.markMode ? 'Tap letters to mark them' : 'Type a word, then Enter';
      else msg = s.markMode ? 'Mark mode: tap to cycle ✕ / ✓' : 'Long-press a key to mark it';
      html = `<p class="bar-msg">${msg}</p>
        <div class="seg toggle${s.markMode ? ' is-mark' : ''}" role="group" aria-label="Keyboard mode">
          <button type="button" class="seg-btn${s.markMode ? '' : ' on'}" data-act="type" aria-pressed="${!s.markMode}">Type</button>
          <button type="button" class="lever" data-act="flip" aria-label="Switch to ${s.markMode ? 'typing' : 'marking'}"><span class="lever-nut"></span><span class="lever-bat"></span></button>
          <button type="button" class="seg-btn${s.markMode ? ' on' : ''}" data-act="mark" aria-pressed="${s.markMode}">Mark</button>
        </div>`;
    }
    patch(this.root, html);
  }
}
