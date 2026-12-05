// Title screen, the non-game stages (setup, handoff, lobby, waiting room),
// the modal sheets (help, settings, result) and the toast.
import { intro } from '../core/intros.js';
import {
  closeSheet,
  createRoom,
  goTitle,
  handoffContinue,
  joinRoom,
  leaveOnline,
  lockSetupWord,
  openSheet,
  playAgain,
  poolSize,
  resumeOnline,
  setAppearance,
  setLength,
  setLobbyCode,
  setMode,
  setMusic,
  setName,
  setSound,
  setTheme,
  setupRandom,
  setupToggleReveal,
  shareLink,
  start,
  toast,
} from '../state/game.js';
import { loadOnline } from '../core/storage.js';
import { rotorShareText, rotorStats, startRotor, todayRotor } from '../rotor/controller.js';
import { patchShareText, patchStats, startPatchboard, todayPatch } from '../patchboard/controller.js';
import { state, type Mode, type State } from '../state/store.js';
import { esc, icon, onAct, patch } from './dom.js';
import { ROTARY_ANGLE, rotarySvg } from './rotary.js';
import { demoGo, demoHtml, demoStep, drawDemo, wireDemoSwipe } from './patchDemo.js';
import { formatTime } from '../state/game.js';

/** Hoffmann-style square band used as a divider. */
export const ORNAMENT_RULE = `<svg class="orn-rule" viewBox="0 0 240 12" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
  <line x1="0" y1="6" x2="96" y2="6"/><line x1="144" y1="6" x2="240" y2="6"/>
  <rect x="102" y="3" width="6" height="6"/><rect x="112" y="1" width="10" height="10" class="o-fill"/><rect x="126" y="3" width="6" height="6"/>
  <rect x="88" y="4" width="4" height="4" class="o-fill"/><rect x="148" y="4" width="4" height="4" class="o-fill"/>
</svg>`;

/** Stylized laurel / leaf pair in the Secession manner. */
const ORNAMENT_LEAVES = `<svg class="orn-leaves" viewBox="0 0 120 40" aria-hidden="true">
  <g class="o-stroke">
    <path d="M60 36 C60 24 60 14 60 4"/>
    <path d="M60 30 C48 30 38 24 32 14 C44 14 54 20 60 30Z"/>
    <path d="M60 30 C72 30 82 24 88 14 C76 14 66 20 60 30Z"/>
    <path d="M60 20 C52 18 46 12 44 4 C52 6 58 12 60 20Z"/>
    <path d="M60 20 C68 18 74 12 76 4 C68 6 62 12 60 20Z"/>
  </g>
  <rect x="8" y="18" width="5" height="5" class="o-fill"/><rect x="16" y="18" width="5" height="5"/><rect x="99" y="18" width="5" height="5"/><rect x="107" y="18" width="5" height="5" class="o-fill"/>
</svg>`;

const MODES: { id: Mode; title: string; desc: string }[] = [
  { id: 'solo', title: 'Solo', desc: 'Beat the clock, earn tokens' },
  { id: 'cpu', title: 'vs CPU', desc: 'Race the automaton' },
  { id: 'local', title: 'Pass & play', desc: 'Two players, one device' },
  { id: 'online', title: 'Online', desc: 'Play a friend anywhere' },
];

export class TitleScreen {
  /** Word length the dial is drawn at; it then swings to the current one. */
  private dialFrom: number | null = null;

  constructor(private readonly root: HTMLElement) {
    onAct(root, {
      mode: (el) => setMode(el.dataset.mode as Mode),
      len: (el) => setLength(Number(el.dataset.len) as 5 | 6),
      // Tap the left half of the dial for 5 letters, the right half for 6.
      'len-dial': (el, e) => {
        const box = el.getBoundingClientRect();
        const x = (e as MouseEvent).clientX;
        if (x) setLength(x > box.left + box.width / 2 ? 6 : 5);
        else setLength(state.length === 5 ? 6 : 5); // keyboard activation
      },
      start: () => start(),
      resume: () => {
        const s = loadOnline();
        if (s) resumeOnline(s.code, s.token, s.seat);
      },
      help: () => openSheet('help'),
      settings: () => openSheet('settings'),
      patch: () => startPatchboard(todayPatch().status === 'done'),
      rotor: () => {
        const t = todayRotor().status;
        startRotor(t === 'solved' || t === 'gaveup');
      },
    });
  }

  private rotorCard(): string {
    const t = todayRotor();
    const st = rotorStats();
    let status: string;
    if (t.status === 'solved') status = `Done in ${t.moves} (par ${t.par})${st.streak > 1 ? ` · streak ${st.streak}` : ''}`;
    else if (t.status === 'gaveup') status = 'Jammed today';
    else if (t.status === 'progress') status = `${t.moves} move${t.moves === 1 ? '' : 's'} · par ${t.par}`;
    else status = `New · par ${t.par}`;
    return `<button type="button" class="daily-card rotor-card ic-${t.status}" data-act="rotor">
      <span class="ic-eyebrow">Daily · No. ${t.number}</span>
      <span class="ic-title">Rotor</span>
      <span class="ic-desc">Turn one letter at a time to reach the hidden word</span>
      <span class="ic-status"><i class="ic-lamp" aria-hidden="true"></i>${status}</span>
    </button>`;
  }

  private patchCard(): string {
    const t = todayPatch();
    const st = patchStats();
    let status: string;
    if (t.status === 'done') status = `Closed at ${t.best} (par ${t.par})${st.streak > 1 ? ` · streak ${st.streak}` : ''}`;
    else if (t.status === 'progress') status = t.best ? `Best ${t.best} · par ${t.par}` : `In progress · par ${t.par}`;
    else status = `New · par ${t.par}`;
    const s = t.status === 'done' ? 'solved' : t.status;
    return `<button type="button" class="daily-card patch-card ic-${s}" data-act="patch">
      <span class="ic-eyebrow">Daily · No. ${t.number}</span>
      <span class="ic-title">Patchboard</span>
      <span class="ic-desc">Fill the wired board with the best words you can</span>
      <span class="ic-status"><i class="ic-lamp" aria-hidden="true"></i>${status}</span>
    </button>`;
  }

  update(s: State): void {
    this.root.classList.toggle('hidden', s.screen !== 'title');
    if (s.screen !== 'title') return;
    const saved = loadOnline();
    const dialAt = this.dialFrom ?? s.length;
    const st = s.stats;
    const statsLine = [
      st.soloGames ? `Solo ${st.soloWins}/${st.soloGames}` : '',
      st.bestStreak ? `Best streak ${st.bestStreak}` : '',
      st.fastestMs ? `Fastest ${formatTime(st.fastestMs)}` : '',
      st.cpuGames ? `vs CPU ${st.cpuWins}/${st.cpuGames}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    patch(
      this.root,
      `<div class="title-card">
        ${ORNAMENT_LEAVES}
        <h1 class="title-word" aria-label="Jotto">${'JOTTO'
          .split('')
          .map((l, i) => `<span class="title-key" style="--i:${i}"><span>${l}</span></span>`)
          .join('')}</h1>
        <p class="title-sub">The word deduction game</p>
        ${ORNAMENT_RULE}
        <div class="daily-row">${this.rotorCard()}${this.patchCard()}</div>
        <section class="jotto-panel" aria-label="Jotto">
        <div class="mode-head"><span class="mode-plate">Jotto</span></div>
        <div class="mode-grid" role="radiogroup" aria-label="Mode">
          ${MODES.map(
            (m) => `<button type="button" role="radio" aria-checked="${s.mode === m.id}" class="mode-card${s.mode === m.id ? ' on' : ''}" data-act="mode" data-mode="${m.id}">
              <span class="mode-title">${m.title}</span><span class="mode-desc">${m.desc}</span></button>`,
          ).join('')}
        </div>
        <div class="start-row">
          <div class="len-pick${dialAt === 6 ? ' is-6' : ''}" style="--rot:${dialAt === 6 ? ROTARY_ANGLE : -ROTARY_ANGLE}deg">
            <span class="len-lbl">Letters</span>
            <button type="button" class="rotary len-dial" data-act="len-dial" aria-label="Word length: ${s.length} letters. Tap a side of the dial to switch.">${rotarySvg(['5', '6'], 'rot-len')}</button>
            <div class="seg seg-mini len-seg" role="radiogroup" aria-label="Word length">
              ${[5, 6]
                .map(
                  (n) =>
                    `<button type="button" role="radio" aria-checked="${s.length === n}" class="seg-btn${s.length === n ? ' on' : ''}" data-act="len" data-len="${n}" title="${poolSize(n as 5 | 6)} words">${n}</button>`,
                )
                .join('')}
            </div>
          </div>
          <button type="button" class="btn primary big start-btn" data-act="start"><span>Start</span></button>
        </div>
        </section>
        ${saved ? `<button type="button" class="btn ghost" data-act="resume">Resume online game ${esc(saved.code)}</button>` : ''}
        <div class="title-foot">
          <button type="button" class="link-btn" data-act="help">How to play</button>
          <span class="dot-sep">·</span>
          <button type="button" class="link-btn" data-act="settings">Theme &amp; sound</button>
        </div>
        ${statsLine ? `<p class="title-stats">${statsLine}</p>` : ''}
      </div>`,
    );
    // The page is redrawn on every change, so swing the knob by hand: draw
    // it at the old length, then turn it to the new one.
    const pick = this.root.querySelector<HTMLElement>('.len-pick');
    const from = this.dialFrom ?? s.length;
    this.dialFrom = s.length;
    if (pick && from !== s.length) {
      requestAnimationFrame(() => {
        pick.classList.toggle('is-6', s.length === 6);
        pick.style.setProperty('--rot', `${s.length === 6 ? ROTARY_ANGLE : -ROTARY_ANGLE}deg`);
      });
    }
  }
}

/** Setup, handoff, lobby and waiting screens share the center stage. */
export class Stage {
  private screenKey = '';

  constructor(private readonly root: HTMLElement) {
    onAct(root, {
      random: () => setupRandom(),
      reveal: () => setupToggleReveal(),
      lock: () => void lockSetupWord(),
      back: () => goTitle(),
      continue: () => handoffContinue(),
      create: () => void createRoom(),
      join: () => void joinRoom(),
      leave: () => leaveOnline(),
      copy: () => void this.copyLink(),
      share: () => void this.share(),
      'len-online': (el) => {
        setLength(Number(el.dataset.len) as 5 | 6);
        this.screenKey = '';
      },
    });
    root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id === 'lobby-code') {
        setLobbyCode(t.value);
        t.value = state.lobby.code;
      } else if (t.id === 'lobby-name') {
        setName(t.value);
      }
    });
    root.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      if (e.key === 'Enter' && t.id === 'lobby-code') void joinRoom();
    });
  }

  private async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(shareLink());
      toast('Link copied', 'good');
    } catch {
      toast(shareLink(), 'info', 5000);
    }
  }

  private async share(): Promise<void> {
    const url = shareLink();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Play Jotto with me', text: `Room ${state.online?.code}`, url });
      } catch {
        /* cancelled */
      }
    } else {
      await this.copyLink();
    }
  }

  update(s: State): void {
    const visible = s.screen === 'setup' || s.screen === 'handoff' || s.screen === 'lobby' || s.screen === 'waiting';
    this.root.classList.toggle('hidden', !visible);
    if (!visible) {
      this.screenKey = '';
      return;
    }
    if (s.screen === 'lobby') return this.lobby(s);
    this.screenKey = s.screen;
    if (s.screen === 'setup') patch(this.root, this.setup(s));
    else if (s.screen === 'handoff') patch(this.root, this.handoff(s));
    else patch(this.root, this.waiting(s));
  }

  private setup(s: State): string {
    const seat = s.setup.seat;
    let heading: string;
    let sub: string;
    if (s.mode === 'cpu') {
      heading = 'Pick a word for the CPU';
      sub = 'The CPU will try to find it while you hunt for its word.';
    } else if (s.mode === 'local') {
      heading = seat === 0 ? 'Player 1: pick a word' : 'Player 2: pick a word';
      sub = `${seat === 0 ? 'Player 2' : 'Player 1'} will try to find it. Don't let them see.`;
    } else {
      heading = 'Pick a word for your opponent';
      sub = `${esc(state.boards[1].name)} will try to find it.`;
    }
    const tiles = Array.from({ length: s.length }, (_, i) => {
      const l = s.setup.input[i] ?? '';
      const shown = l ? (s.setup.reveal ? l : '•') : '';
      return `<div class="tile${l ? ' typed' : ''}${i === s.setup.input.length ? ' cursor' : ''}">${shown}</div>`;
    }).join('');
    return `<div class="stage-card">
      <h2>${heading}</h2>
      <p class="muted">${sub}</p>
      <div class="tiles setup-tiles" style="--len:${s.length}">${tiles}</div>
      <p class="stage-error" role="alert">${esc(s.setup.error)}</p>
      <div class="btn-row">
        <button type="button" class="btn ghost" data-act="reveal">${s.setup.reveal ? 'Hide' : 'Show'}</button>
        <button type="button" class="btn ghost" data-act="random">Random word</button>
        <button type="button" class="btn primary" data-act="lock" ${s.busy ? 'disabled' : ''}>Lock word</button>
      </div>
      <button type="button" class="link-btn" data-act="${s.mode === 'online' ? 'leave' : 'back'}">${s.mode === 'online' ? 'Leave room' : 'Back to menu'}</button>
    </div>`;
  }

  private handoff(s: State): string {
    const to = s.handoffTo === null ? '' : s.boards[s.handoffTo].name;
    return `<div class="stage-card handoff">
      ${ORNAMENT_RULE}
      <p class="eyebrow">Pass the device</p>
      <h2>${esc(to)}</h2>
      <p class="muted">${esc(s.handoffNote)}</p>
      <button type="button" class="btn primary big" data-act="continue">I'm ${esc(to)}. Go</button>
    </div>`;
  }

  private lobby(s: State): void {
    if (this.screenKey !== `lobby:${s.length}`) {
      this.screenKey = `lobby:${s.length}`;
      this.root.innerHTML = `<div class="stage-card lobby">
        <h2>Play online</h2>
        <p class="muted">Each of you picks a word for the other. Play live or take turns whenever. Fewer guesses wins.</p>
        <label class="sec-lbl" for="lobby-name">Your name</label>
        <input id="lobby-name" class="field" maxlength="16" autocomplete="nickname" value="${esc(s.settings.name)}" placeholder="Name (optional)" />
        <div class="lobby-split">
          <section>
            <div class="sec-lbl">Start a room</div>
            <div class="seg" role="radiogroup" aria-label="Word length">
              ${[5, 6].map((n) => `<button type="button" class="seg-btn${s.length === n ? ' on' : ''}" data-act="len-online" data-len="${n}">${n} letters</button>`).join('')}
            </div>
            <button type="button" class="btn primary" data-act="create">Create room</button>
          </section>
          <section>
            <label class="sec-lbl" for="lobby-code">Join with a code</label>
            <input id="lobby-code" class="field mono code-field" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" value="${esc(s.lobby.code)}" />
            <button type="button" class="btn" data-act="join">Join</button>
          </section>
        </div>
        <p class="stage-error" id="lobby-error" role="alert"></p>
        <button type="button" class="link-btn" data-act="back">Back to menu</button>
      </div>`;
    }
    this.root.querySelector('#lobby-error')!.textContent = s.lobby.error;
    this.root.querySelectorAll<HTMLButtonElement>('[data-act="create"],[data-act="join"]').forEach((b) => {
      b.disabled = s.lobby.busy;
    });
  }

  private waiting(s: State): string {
    const v = s.online?.view;
    const code = s.online?.code ?? '';
    let msg = 'Connecting…';
    if (v?.status === 'waiting') msg = 'Waiting for someone to join. Send them the code or link.';
    else if (v?.status === 'setup') msg = `Your word is locked. Waiting for ${esc(s.boards[1].name)} to pick theirs.`;
    return `<div class="stage-card waiting">
      <p class="eyebrow">Room code</p>
      <div class="room-code mono">${code.split('').map((c) => `<span>${esc(c)}</span>`).join('')}</div>
      <p class="muted">${msg}</p>
      <div class="pulse" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="btn-row">
        <button type="button" class="btn ghost" data-act="copy">Copy link</button>
        <button type="button" class="btn primary" data-act="share">Share</button>
      </div>
      <p class="muted small">You can close this page. Your game is saved on this device and on the server for two weeks.</p>
      <button type="button" class="link-btn" data-act="leave">Leave room</button>
    </div>`;
  }
}

export class Sheets {
  private sig = '';

  constructor(private readonly root: HTMLElement) {
    onAct(root, {
      close: () => closeSheet(),
      theme: (el) => setTheme(el.dataset.v as 'workshop' | 'modern'),
      appearance: (el) => setAppearance(el.dataset.v as 'auto' | 'light' | 'dark'),
      sound: () => setSound(!state.settings.sound),
      music: () => setMusic(!state.settings.music),
      again: () => playAgain(),
      menu: () => goTitle(),
      view: () => closeSheet(),
      share: () => void this.shareResult(),
      'pbd-prev': () => demoStep(root, -1),
      'pbd-next': () => demoStep(root, 1),
      'pbd-dot': (el) => demoGo(root, Number(el.dataset.i)),
    });
    wireDemoSwipe(root);
    // The global key handler ignores keys while a sheet is open; page the example here.
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (demoStep(root, e.key === 'ArrowRight' ? 1 : -1)) e.preventDefault();
    });
  }

  private async shareResult(): Promise<void> {
    const r = state.result;
    if (!r) return;
    const rows = state.boards[0].guesses.map((g) => (g.exact ? '★' : '●'.repeat(g.overlap) + '○'.repeat(state.length - g.overlap))).join('\n');
    const text =
      state.mode === 'rotor'
        ? rotorShareText()
        : state.mode === 'patch'
          ? patchShareText()
          : `Jotto ${state.length} letters: ${r.title}\n${rows}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast('Result copied', 'good');
      }
    } catch {
      /* cancelled */
    }
  }

  update(s: State): void {
    const which = s.sheet === 'help' || s.sheet === 'settings' || s.sheet === 'result' || s.sheet === 'intro' ? s.sheet : null;
    const sig = `${which}|${JSON.stringify(s.settings)}|${s.result?.title}|${s.length}|${s.intro}`;
    document.body.dataset.sheet = s.sheet ?? '';
    if (sig === this.sig) return;
    this.sig = sig;
    this.root.classList.toggle('open', which !== null);
    if (!which) {
      patch(this.root, '');
      return;
    }
    const body =
      which === 'help'
        ? this.help(s)
        : which === 'settings'
          ? this.settings(s)
          : which === 'intro'
            ? this.intro(s)
            : this.result(s);
    patch(
      this.root,
      `<div class="modal ${which}" role="dialog" aria-modal="true" aria-label="${which}">
        <button type="button" class="icon-btn sheet-close" data-act="close" aria-label="Close">${icon.close}</button>
        ${body}
      </div>`,
    );
    // Example boards measure their own spaces, so draw cables once laid out.
    if (this.root.querySelector('.pbd')) requestAnimationFrame(() => drawDemo(this.root));
  }

  private intro(s: State): string {
    if (!s.intro) return '';
    const it = intro(s.intro, s.length);
    return `<span class="eyebrow intro-kicker">${esc(it.kicker)}</span>
      <h2>${esc(it.title)}</h2>
      ${ORNAMENT_RULE}
      <p class="intro-object"><span class="intro-lbl">The object</span>${esc(it.object)}</p>
      ${
        it.carousel
          ? `${demoHtml(it.steps, 'intro')}
      <p class="muted small intro-note">You’ll see this until your first move. The ? button has the full rules.</p>`
          : `<ol class="intro-steps">${it.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
      ${it.example ? `<p class="example">${it.example}</p>` : ''}
      <button type="button" class="btn primary intro-go" data-act="close">Start</button>
      <p class="muted small intro-note">You’ll see this until your first move. The ? button has the full rules.</p>`
      }`;
  }

  private help(s: State): string {
    if (s.mode === 'rotor') return this.rotorHelp();
    if (s.mode === 'patch') return this.patchHelp();
    const n = s.length;
    return `<h2>How to play</h2>
      ${ORNAMENT_RULE}
      <p>Find the secret ${n}-letter word in 8 guesses.</p>
      <p>Jotto doesn't tell you <em>where</em> letters go. Each guess gets a single number: how many letters it shares with the secret, counting repeats. The dial on each row shows it.</p>
      <p class="example"><span class="mono">APPLE</span> vs <span class="mono">PAPER</span> → <strong>4</strong> (A, P, P, E)</p>
      <h3>Marking letters</h3>
      <p>Long-press a key, right-click it, or tap a letter in an old guess to cycle its mark: <span class="mark-chip m-out">✕</span> ruled out, <span class="mark-chip m-in">✓</span> in the word. Or switch the bar above the keyboard to <strong>Mark</strong>.</p>
      <h3>Notes</h3>
      <p>The pencil opens your scratchpad. Test any word against every clue so far, pin candidates, and jot notes.</p>
      <h3>Modes</h3>
      <p><strong>vs CPU</strong> and <strong>Pass &amp; play</strong>: each side picks a word for the other. Fewer guesses wins. If the first player solves it, the second gets an equalizing turn.</p>
      <p><strong>Online</strong>: share a 4-letter room code. Play live or come back later. The server holds both words, so nobody can peek.</p>
      <h3>Tokens</h3>
      <p>Win fast to earn tokens (the ◆ count at the top). When your 8th guess misses, a locked 9th row appears under your board: tap <strong>Unlock for 1 token</strong> to open it. Not available online, where both players always get 8.</p>
      <p class="muted small">Keyboard: type letters, Enter to submit, Backspace to delete, Esc to close panels.</p>`;
  }

  private patchHelp(): string {
    return `<h2>How Patchboard works</h2>
      ${ORNAMENT_RULE}
      <p>Fill three rows of five spaces so each row is a real word.</p>
      ${demoHtml(intro('patch', 5).steps, 'help')}
      <p>The cables are the only clue. Spaces joined by a cable hold the <strong>same</strong> letter. Spaces not joined must all be <strong>different</strong>. Type a letter and it fills every space on that cable.</p>
      <h3>Score</h3>
      <p>Every letter is worth points: common ones 1, Q and Z 10. Your score is the total of all 15 spaces. Lots of answers fit, so the game is finding a better one.</p>
      <p><strong>Patch in</strong> to record an answer, then change letters and try again. Par is the best you can do with everyday words. The needle's full swing is the top score using any word. Your first answer earns a token, reaching par earns another.</p>
      <h3>Stuck?</h3>
      <p><strong>Hint</strong> puts the par answer’s letter on one cable and locks it. Select a space first to choose which cable. Hints are free, but a hinted board can’t earn the par token.</p>
      <p><strong>Give up</strong> (or <strong>Finish</strong>, once you’ve patched something in) closes the board and shows the par answer and the top answer.</p>`;
  }

  private rotorHelp(): string {
    return `<h2>How Rotor works</h2>
      ${ORNAMENT_RULE}
      <p>The rotors spell a real word. Somewhere there's a hidden five-letter word. Get there.</p>
      <p>Each move, turn <strong>one</strong> rotor to a new letter: tap a rotor (or use ← →), then type the letter. The new word has to be real. STORM can become STORK, but never STXRM.</p>
      <p>The needle shows how many letters sit in the right place. Watch how it moves when you turn a rotor: up means your new letter is right, down means the old one was.</p>
      <h3>Par</h3>
      <p>Par is the fewest moves using everyday words. Know an obscure word? It might get you under par. Making par earns 2 tokens for Jotto, otherwise 1.</p>
      <p>The tape keeps every move and its reading. Stuck? <strong>Give up</strong> shows the hidden word and a short route. Everyone gets the same puzzle each day; practice puzzles are unlimited.</p>`;
  }

  private settings(s: State): string {
    const st = s.settings;
    const opt = (act: string, v: string, label: string, on: boolean) =>
      `<button type="button" class="seg-btn${on ? ' on' : ''}" data-act="${act}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
    return `<h2>Theme &amp; sound</h2>
      ${ORNAMENT_RULE}
      <div class="set-row"><span>Theme</span><div class="seg">
        ${opt('theme', 'workshop', 'Workshop', st.theme === 'workshop')}
        ${opt('theme', 'modern', 'Modern', st.theme === 'modern')}</div></div>
      <div class="set-row"><span>Appearance</span><div class="seg">
        ${opt('appearance', 'auto', 'Auto', st.appearance === 'auto')}
        ${opt('appearance', 'light', 'Light', st.appearance === 'light')}
        ${opt('appearance', 'dark', 'Dark', st.appearance === 'dark')}</div></div>
      <div class="set-row"><span>Sound effects</span><button type="button" class="switch${st.sound ? ' on' : ''}" data-act="sound" role="switch" aria-checked="${st.sound}"><span></span></button></div>
      <div class="set-row"><span>Music</span><button type="button" class="switch${st.music ? ' on' : ''}" data-act="music" role="switch" aria-checked="${st.music}"><span></span></button></div>`;
  }

  private result(s: State): string {
    const r = s.result;
    if (!r) return '';
    return `<p class="eyebrow outcome-${r.outcome}">${r.outcome === 'win' ? 'Victory' : r.outcome === 'lose' ? 'Defeat' : 'Draw'}</p>
      <h2>${esc(r.title)}</h2>
      ${r.subtitle ? `<p class="muted">${esc(r.subtitle)}</p>` : ''}
      ${ORNAMENT_RULE}
      <div class="reveal-list">${r.reveal
        .map((x) => `<div class="reveal-item"><span class="sec-lbl">${esc(x.label)}</span><span class="reveal-word mono">${esc(x.word)}</span></div>`)
        .join('')}</div>
      <ul class="result-lines">${r.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      ${r.reward ? `<p class="reward"><span class="token-gem" aria-hidden="true"></span>${esc(r.reward)}</p>` : ''}
      <div class="btn-row">
        <button type="button" class="btn ghost" data-act="view">View board</button>
        <button type="button" class="btn ghost" data-act="share">Share</button>
        <button type="button" class="btn primary" data-act="again">Play again</button>
      </div>
      <button type="button" class="link-btn" data-act="menu">Main menu</button>`;
  }
}

export class ToastView {
  private id = -1;
  constructor(private readonly root: HTMLElement) {}
  update(s: State): void {
    const t = s.toast;
    if (!t) {
      this.root.classList.remove('show');
      return;
    }
    if (t.id === this.id) return;
    this.id = t.id;
    this.root.className = `toast show ${t.kind}`;
    this.root.textContent = t.text;
  }
}
