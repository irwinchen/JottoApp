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
    case 'patch':
      return s.patch?.practice ? 'Practice board' : `Patchboard<span class="pill-extra"> No.</span> ${s.patch?.puzzle.number ?? ''}`;
    case 'rotor':
      return s.rotor?.practice ? 'Practice rotor' : `Rotor<span class="pill-extra"> No.</span> ${s.rotor?.puzzle.number ?? ''}`;
    case 'intercept':
      return s.cipher?.practice ? 'Practice intercept' : `Intercept<span class="pill-extra"> No.</span> ${s.cipher?.puzzle.number ?? ''}`;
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
  private lastTokens = Number.POSITIVE_INFINITY;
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
    if (s.stats.tokens < this.lastTokens) {
      const chip = this.root.querySelector<HTMLElement>('.token-chip')!;
      chip.classList.remove('spent');
      void chip.offsetWidth;
      chip.classList.add('spent');
    }
    this.lastTokens = s.stats.tokens;
  }
}

/** Point on a circle, angle in degrees clockwise from 12 o'clock. */
function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}

const ROTARY_ANGLE = 36; // pointer swing either side of straight up

/**
 * Enigma-style rotary selector: a curved enamel plate lettered TYPE and MARK,
 * a bakelite pointer knob, and a lamp at each end that lights for the active
 * setting. Drawn once; switching only turns the knob and swaps the lamps.
 */
function rotarySvg(): string {
  const cx = 80;
  const cy = 62;
  const f = (n: number) => n.toFixed(2);
  const span = 64; // plate runs from -64° to +64°
  const [ox1, oy1] = polar(cx, cy, 52, -span);
  const [ox2, oy2] = polar(cx, cy, 52, span);
  const [ix1, iy1] = polar(cx, cy, 34, -span);
  const [ix2, iy2] = polar(cx, cy, 34, span);
  const band = `M${f(ox1)} ${f(oy1)}A52 52 0 0 1 ${f(ox2)} ${f(oy2)}L${f(ix2)} ${f(iy2)}A34 34 0 0 0 ${f(ix1)} ${f(iy1)}Z`;
  const [tx1, ty1] = polar(cx, cy, 44.5, -span);
  const [tx2, ty2] = polar(cx, cy, 44.5, span);
  // put each word right over the pointer's stop
  const at = (deg: number) => `${(((deg + span) / (2 * span)) * 100).toFixed(1)}%`;
  const textPath = `M${f(tx1)} ${f(ty1)}A44.5 44.5 0 0 1 ${f(tx2)} ${f(ty2)}`;
  const tick = (deg: number) => {
    const [a, b] = polar(cx, cy, 34.5, deg);
    const [c, d] = polar(cx, cy, 39, deg);
    return `<line class="rot-tick" x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}"/>`;
  };
  const [sx, sy] = polar(cx, cy, 44.5, 0);
  const [lx1, ly1] = polar(cx, cy, 43, -76);
  const [lx2, ly2] = polar(cx, cy, 43, 76);
  return `<svg class="rotary-svg" viewBox="0 0 160 74" aria-hidden="true">
    <path id="rot-band" class="rot-band" d="${band}"/>
    <path id="rot-text-path" d="${textPath}" fill="none"/>
    <text class="rot-label"><textPath href="#rot-text-path" startOffset="${at(-ROTARY_ANGLE)}" text-anchor="middle">TYPE</textPath></text>
    <text class="rot-label"><textPath href="#rot-text-path" startOffset="${at(ROTARY_ANGLE)}" text-anchor="middle">MARK</textPath></text>
    ${tick(-ROTARY_ANGLE)}${tick(ROTARY_ANGLE)}
    <g class="rot-screw"><circle cx="${f(sx)}" cy="${f(sy)}" r="2.6"/><line x1="${f(sx - 1.8)}" y1="${f(sy + 0.6)}" x2="${f(sx + 1.8)}" y2="${f(sy - 0.6)}"/></g>
    <circle class="rot-lamp rot-lamp-type" cx="${f(lx1)}" cy="${f(ly1)}" r="4.2"/>
    <circle class="rot-lamp rot-lamp-mark" cx="${f(lx2)}" cy="${f(ly2)}" r="4.2"/>
    <g class="rot-knob">
      <path class="rot-pointer" d="M${cx - 7} ${cy} L${cx - 2.2} ${cy - 29} Q${cx} ${cy - 31.5} ${cx + 2.2} ${cy - 29} L${cx + 7} ${cy} Z"/>
      <path class="rot-facet" d="M${cx} ${cy - 2} L${cx} ${cy - 28}"/>
      <circle class="rot-hub" cx="${cx}" cy="${cy}" r="10"/>
      <circle class="rot-rivet" cx="${cx}" cy="${cy - 1}" r="2.4"/>
    </g>
  </svg>`;
}

export class ActionBar {
  private view: 'normal' | 'offer' | 'over' | null = null;

  constructor(private readonly root: HTMLElement) {
    onAct(root, {
      type: () => setMarkMode(false),
      mark: () => setMarkMode(true),
      // Tapping the left half of the dial selects Type, the right half Mark.
      rotary: (el, e) => {
        const box = el.getBoundingClientRect();
        const x = (e as MouseEvent).clientX;
        if (x) setMarkMode(x > box.left + box.width / 2);
        else setMarkMode(!state.markMode); // keyboard activation
      },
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
    if (s.offerToken) {
      this.view = 'offer';
      patch(
        this.root,
        `<p class="bar-msg">Out of guesses. Unlock row 9 above, or:</p>
        <div class="bar-btns"><button type="button" class="btn ghost small" data-act="decline">End game</button></div>`,
      );
      return;
    }
    if (s.over) {
      this.view = 'over';
      patch(
        this.root,
        `<div class="bar-btns wide"><button type="button" class="btn ghost" data-act="menu">Menu</button>
        <button type="button" class="btn ghost" data-act="result">Result</button>
        <button type="button" class="btn primary" data-act="again">Play again</button></div>`,
      );
      return;
    }

    // Normal play: build the message line and the switch once, then only
    // update them, so the knob can swing instead of being redrawn.
    if (this.view !== 'normal') {
      this.view = 'normal';
      patch(
        this.root,
        `<p class="bar-msg" id="bar-msg"></p>
        <div class="seg toggle" role="group" aria-label="Keyboard mode">
          <button type="button" class="seg-btn" data-act="type">Type</button>
          <button type="button" class="rotary" data-act="rotary">${rotarySvg()}</button>
          <button type="button" class="seg-btn" data-act="mark">Mark</button>
        </div>`,
      );
    }
    let msg = '';
    if (s.cpuThinking) msg = 'CPU is thinking…';
    else if (s.busy && s.mode === 'online') msg = 'Sending…';
    else if (b.finished && s.mode === 'online') msg = `Waiting for ${s.boards[1].name} to finish`;
    else if (b.guesses.length === 0) msg = s.markMode ? 'Tap letters to mark them' : 'Type a word, then Enter';
    else if (s.markMode) msg = 'Mark mode: tap to cycle ✕ / ✓';
    else {
      const left = maxGuesses(b) - b.guesses.length;
      const canBuy = s.mode !== 'online' && !b.extra && s.stats.tokens > 0;
      msg =
        canBuy && left <= 2
          ? `${left} left · a 9th costs 1 ◆ token`
          : left <= 2
            ? `${left} guess${left > 1 ? 'es' : ''} left`
            : 'Long-press a key to mark it';
    }
    const msgEl = this.root.querySelector<HTMLElement>('#bar-msg')!;
    if (msgEl.textContent !== msg) msgEl.textContent = msg;

    const toggle = this.root.querySelector<HTMLElement>('.toggle')!;
    toggle.classList.toggle('is-mark', s.markMode);
    toggle.style.setProperty('--rot', `${s.markMode ? ROTARY_ANGLE : -ROTARY_ANGLE}deg`);
    const [typeBtn, markBtn] = toggle.querySelectorAll<HTMLButtonElement>('.seg-btn');
    typeBtn.classList.toggle('on', !s.markMode);
    typeBtn.setAttribute('aria-pressed', String(!s.markMode));
    markBtn.classList.toggle('on', s.markMode);
    markBtn.setAttribute('aria-pressed', String(s.markMode));
    toggle
      .querySelector('.rotary')!
      .setAttribute('aria-label', `Keyboard mode: ${s.markMode ? 'Mark' : 'Type'}. Tap a side of the dial to switch.`);
  }
}
