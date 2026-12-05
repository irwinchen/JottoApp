// Intercept game actions: selecting cipher letters, assigning plain letters,
// checks, hints, saving progress, and the result. Views only read state.
import { audio } from '../core/audio.js';
import { saveStats } from '../core/storage.js';
import { formatTime, hooks, toast } from '../state/game.js';
import { emit, state, type CipherState } from '../state/store.js';
import { countCorrect, dailyNumber, dailyPuzzle, isSolved, practicePuzzle, type Puzzle } from './engine.js';

const STORE_KEY = 'jotto.intercept.v1';

export interface InterceptStats {
  solved: number;
  streak: number;
  best: number;
  lastSolved: number | null;
  fastestMs: number | null;
}

interface Progress {
  number: number;
  assign: Record<string, string>;
  locked: string[];
  checks: number;
  hints: number;
  elapsedMs: number;
  solved: boolean;
  lastCheck: { correct: number; total: number } | null;
}

interface Saved {
  stats: InterceptStats;
  progress: Progress | null;
}

const EMPTY: Saved = {
  stats: { solved: 0, streak: 0, best: 0, lastSolved: null, fastestMs: null },
  progress: null,
};

function load(): Saved {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return structuredClone(EMPTY);
    const v = JSON.parse(raw) as Partial<Saved>;
    return { stats: { ...EMPTY.stats, ...(v.stats ?? {}) }, progress: v.progress ?? null };
  } catch {
    return structuredClone(EMPTY);
  }
}

function store(saved: Saved): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(saved));
  } catch {
    /* private mode: progress just won't survive a reload */
  }
}

function elapsed(c: CipherState): number {
  return c.elapsedMs + (c.clockStart === null ? 0 : performance.now() - c.clockStart);
}

function pause(c: CipherState): void {
  c.elapsedMs = elapsed(c);
  c.clockStart = null;
}

/** Saves the daily puzzle's progress (practice puzzles aren't saved). */
function persist(): void {
  const c = state.cipher;
  if (!c || c.practice || c.puzzle.number === null) return;
  const saved = load();
  saved.progress = {
    number: c.puzzle.number,
    assign: c.assign,
    locked: c.locked,
    checks: c.checks,
    hints: c.hints,
    elapsedMs: Math.round(elapsed(c)),
    solved: c.solved,
    lastCheck: c.lastCheck,
  };
  store(saved);
}

/** Cipher letters in the order they first appear, for moving the selection. */
function order(p: Puzzle): string[] {
  return [...new Set(p.cipher.replace(/[^A-Z]/g, ''))];
}

function nextOpen(c: CipherState, after: string | null): string | null {
  const seq = order(c.puzzle);
  const start = after ? seq.indexOf(after) + 1 : 0;
  for (let i = 0; i < seq.length; i++) {
    const letter = seq[(start + i) % seq.length];
    if (!c.assign[letter] && !c.locked.includes(letter)) return letter;
  }
  return null;
}

function fresh(puzzle: Puzzle, practice: boolean): CipherState {
  const assign: Record<string, string> = {};
  for (const g of puzzle.given) assign[g] = puzzle.decode[g];
  const c: CipherState = {
    puzzle,
    assign,
    locked: [...puzzle.given],
    selected: null,
    checks: 0,
    hints: 0,
    elapsedMs: 0,
    clockStart: null,
    solved: false,
    lastCheck: null,
    practice,
  };
  c.selected = nextOpen(c, null);
  return c;
}

// ---------- public API ----------

export function interceptStats(): InterceptStats {
  return load().stats;
}

/** Today's puzzle status, for the title screen card. */
export function todayStatus(): { number: number; status: 'new' | 'progress' | 'solved'; elapsedMs: number } {
  const n = dailyNumber();
  const p = load().progress;
  if (!p || p.number !== n) return { number: n, status: 'new', elapsedMs: 0 };
  return { number: n, status: p.solved ? 'solved' : 'progress', elapsedMs: p.elapsedMs };
}

export function startIntercept(practice = false): void {
  audio.unlock();
  let c: CipherState;
  if (practice) {
    c = fresh(practicePuzzle(state.cipher?.puzzle.plain), true);
  } else {
    const n = dailyNumber();
    const puzzle = dailyPuzzle(n);
    const saved = load().progress;
    c = fresh(puzzle, false);
    if (saved && saved.number === n) {
      Object.assign(c, {
        assign: saved.assign,
        locked: saved.locked,
        checks: saved.checks,
        hints: saved.hints,
        elapsedMs: saved.elapsedMs,
        solved: saved.solved,
        lastCheck: saved.lastCheck,
      });
      c.selected = c.solved ? null : nextOpen(c, null);
    }
  }
  state.cipher = c;
  state.mode = 'intercept';
  state.screen = 'cipher';
  state.sheet = null;
  state.over = c.solved;
  state.result = c.solved ? buildResult(c, load().stats, 0) : null;
  if (!c.solved) c.clockStart = performance.now();
  emit();
}

export function cipherElapsed(): number {
  return state.cipher ? elapsed(state.cipher) : 0;
}

export function selectCipher(letter: string): void {
  const c = state.cipher;
  if (!c || c.solved) return;
  c.selected = letter;
  audio.play('tick', 1.15);
  emit();
}

export function cipherKey(k: string): void {
  const c = state.cipher;
  if (!c || c.solved || state.sheet === 'result') return;
  if (k === 'ENTER') return check();
  if (k === 'BACK') return erase();
  if (/^[A-Z]$/.test(k)) assign(k);
}

function assign(letter: string): void {
  const c = state.cipher!;
  const target = c.selected;
  if (!target) return;
  if (c.locked.includes(target)) {
    toast('That letter is already decoded', 'info', 1400);
    return;
  }
  const holder = Object.keys(c.assign).find((k) => c.assign[k] === letter);
  if (holder && holder !== target) {
    if (c.locked.includes(holder)) {
      audio.play('invalid');
      toast(`${letter} is already decoded elsewhere`, 'error', 1600);
      return;
    }
    delete c.assign[holder]; // a plain letter can only stand for one cipher letter
  }
  c.assign[target] = letter;
  audio.play('clack', 0.95 + Math.random() * 0.1);
  if (isSolved(c.puzzle, c.assign)) return finish();
  c.selected = nextOpen(c, target) ?? target;
  persist();
  emit();
}

function erase(): void {
  const c = state.cipher!;
  const target = c.selected;
  if (target && c.assign[target] && !c.locked.includes(target)) {
    delete c.assign[target];
  } else {
    // nothing to erase here: step back to the previous letter
    const seq = order(c.puzzle);
    const i = target ? seq.indexOf(target) : 0;
    c.selected = seq[(i - 1 + seq.length) % seq.length];
  }
  audio.play('backspace');
  persist();
  emit();
}

export function check(): void {
  const c = state.cipher;
  if (!c || c.solved) return;
  c.checks += 1;
  c.lastCheck = countCorrect(c.puzzle, c.assign);
  audio.play('reveal', c.lastCheck.correct === c.lastCheck.total ? 1.2 : 0.95);
  persist();
  emit();
}

export function hint(): void {
  const c = state.cipher;
  if (!c || c.solved) return;
  const wrong = (x: string) => c.assign[x] !== c.puzzle.decode[x];
  const target =
    c.selected && !c.locked.includes(c.selected) && wrong(c.selected)
      ? c.selected
      : order(c.puzzle).find((x) => !c.locked.includes(x) && wrong(x));
  if (!target) return;
  const letter = c.puzzle.decode[target];
  const holder = Object.keys(c.assign).find((k) => c.assign[k] === letter);
  if (holder && holder !== target) delete c.assign[holder];
  c.assign[target] = letter;
  c.locked.push(target);
  c.hints += 1;
  audio.play('token');
  if (isSolved(c.puzzle, c.assign)) return finish();
  c.selected = nextOpen(c, target);
  persist();
  emit();
}

export function clearGuesses(): void {
  const c = state.cipher;
  if (!c || c.solved) return;
  for (const k of Object.keys(c.assign)) if (!c.locked.includes(k)) delete c.assign[k];
  c.selected = nextOpen(c, null);
  audio.play('backspace');
  persist();
  emit();
}

function finish(): void {
  const c = state.cipher!;
  pause(c);
  c.solved = true;
  c.selected = null;
  let reward = 0;
  const saved = load();
  if (!c.practice && c.puzzle.number !== null) {
    const n = c.puzzle.number;
    const st = saved.stats;
    st.solved += 1;
    st.streak = st.lastSolved === n - 1 ? st.streak + 1 : 1;
    st.best = Math.max(st.best, st.streak);
    st.lastSolved = n;
    st.fastestMs = st.fastestMs === null ? Math.round(c.elapsedMs) : Math.min(st.fastestMs, Math.round(c.elapsedMs));
    store(saved);
    reward = c.hints === 0 && c.checks <= 1 ? 2 : 1;
    state.stats.tokens += reward;
    saveStats(state.stats);
  }
  persist();
  state.over = true;
  state.result = buildResult(c, saved.stats, reward);
  audio.play('win');
  hooks.celebrate();
  window.setTimeout(() => {
    if (state.cipher === c && state.screen === 'cipher') {
      state.sheet = 'result';
      emit();
    }
  }, 1500);
  emit();
}

function buildResult(c: CipherState, st: InterceptStats, reward: number) {
  const t = formatTime(c.elapsedMs);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  return {
    outcome: 'win' as const,
    title: 'Message decoded',
    subtitle: c.practice ? `Practice intercept · ${t}` : `Intercept No. ${c.puzzle.number} · ${t}`,
    reveal: [{ label: 'Plaintext', word: c.puzzle.plain }],
    lines: [
      `${plural(c.checks, 'check')} · ${plural(c.hints, 'hint')}`,
      ...(c.practice ? [] : [`Streak ${st.streak} · Best ${st.best}`]),
      ...(c.practice ? [] : ['A new intercept arrives tomorrow. Practice ones are always open.']),
    ],
    reward: reward ? `+${reward} token${reward > 1 ? 's' : ''}${reward > 1 ? ' for a clean decode' : ''}` : '',
  };
}

export function shareText(): string {
  const c = state.cipher;
  if (!c) return '';
  const lamps = c.puzzle.letters.map((l) => (c.locked.includes(l) && !c.puzzle.given.includes(l) ? '◇' : '◆')).join('');
  const head = c.practice ? 'Jotto Intercept (practice)' : `Jotto Intercept No. ${c.puzzle.number}`;
  return `${head}\nDecoded in ${formatTime(c.elapsedMs)} · ${c.checks} check${c.checks === 1 ? '' : 's'} · ${c.hints} hint${c.hints === 1 ? '' : 's'}\n${lamps}\njotto.fun`;
}

/** Leaving the screen: stop the clock and save. */
function leave(): void {
  const c = state.cipher;
  if (!c) return;
  if (!c.solved) pause(c);
  persist();
  state.cipher = null;
}

// Plug into the shared game hooks (avoids an import cycle with game.ts).
hooks.cipherKey = cipherKey;
hooks.leaveIntercept = leave;
hooks.startPractice = () => startIntercept(true);

// Save the clock when the tab is hidden; resume it when it's back.
document.addEventListener('visibilitychange', () => {
  const c = state.cipher;
  if (!c || c.solved || state.screen !== 'cipher') return;
  if (document.visibilityState === 'hidden') {
    pause(c);
    persist();
  } else if (c.clockStart === null) {
    c.clockStart = performance.now();
  }
});
