// Rotor game actions: select a rotor, turn it to a letter (the result must
// be a real word), give up, save progress, and build the result.
import { audio } from '../core/audio.js';
import { saveStats } from '../core/storage.js';
import { hasPlayed, markPlayed, maybeIntro } from '../core/intros.js';
import { formatTime, hooks, toast } from '../state/game.js';
import { emit, state, type RotorState } from '../state/store.js';
import { dailyNumber, dailyRotor, isWord, LENGTH, matches, practiceRotor, shortestPath, type RotorPuzzle } from './engine.js';

const STORE_KEY = 'jotto.rotor.v1';

export interface RotorStats {
  solved: number;
  streak: number;
  best: number;
  lastSolved: number | null;
  atOrUnderPar: number;
}

interface Progress {
  number: number;
  path: string[];
  solved: boolean;
  gaveUp: boolean;
  elapsedMs: number;
}

interface Saved {
  stats: RotorStats;
  progress: Progress | null;
}

const EMPTY: Saved = {
  stats: { solved: 0, streak: 0, best: 0, lastSolved: null, atOrUnderPar: 0 },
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
    /* private mode */
  }
}

const elapsed = (r: RotorState) => r.elapsedMs + (r.clockStart === null ? 0 : performance.now() - r.clockStart);

function pause(r: RotorState): void {
  r.elapsedMs = elapsed(r);
  r.clockStart = null;
}

function persist(): void {
  const r = state.rotor;
  if (!r || r.practice || r.puzzle.number === null) return;
  const saved = load();
  saved.progress = {
    number: r.puzzle.number,
    path: r.path,
    solved: r.solved,
    gaveUp: r.gaveUp,
    elapsedMs: Math.round(elapsed(r)),
  };
  store(saved);
}

export const current = (r: RotorState) => r.path[r.path.length - 1];
export const moves = (r: RotorState) => r.path.length - 1;
export const rotorElapsed = () => (state.rotor ? elapsed(state.rotor) : 0);

function fresh(puzzle: RotorPuzzle, practice: boolean): RotorState {
  return {
    puzzle,
    path: [puzzle.start],
    selected: 0,
    solved: false,
    gaveUp: false,
    elapsedMs: 0,
    clockStart: null,
    practice,
    rejects: 0,
  };
}

// ---------- public API ----------

export function rotorStats(): RotorStats {
  return load().stats;
}

export function todayRotor(): { number: number; status: 'new' | 'progress' | 'solved' | 'gaveup'; moves: number; par: number } {
  const n = dailyNumber();
  const p = load().progress;
  const par = dailyRotor(n).par;
  if (!p || p.number !== n) return { number: n, status: 'new', moves: 0, par };
  return {
    number: n,
    status: p.solved ? 'solved' : p.gaveUp ? 'gaveup' : 'progress',
    moves: p.path.length - 1,
    par,
  };
}

export function startRotor(practice = false): void {
  audio.unlock();
  let r: RotorState;
  if (practice) {
    r = fresh(practiceRotor(), true);
  } else {
    const n = dailyNumber();
    r = fresh(dailyRotor(n), false);
    const saved = load().progress;
    if (saved && saved.number === n && saved.path[0] === r.puzzle.start) {
      Object.assign(r, { path: saved.path, solved: saved.solved, gaveUp: saved.gaveUp, elapsedMs: saved.elapsedMs });
    }
  }
  state.rotor = r;
  state.mode = 'rotor';
  state.screen = 'rotor';
  state.sheet = null;
  const done = r.solved || r.gaveUp;
  state.over = done;
  state.result = done ? buildResult(r, load().stats, 0) : null;
  const showIntro = r.path.length === 1 && !done && !hasPlayed('rotor');
  if (!done && !showIntro) r.clockStart = performance.now();
  emit();
  if (showIntro) maybeIntro('rotor');
}

export function selectRotor(i: number): void {
  const r = state.rotor;
  if (!r || r.solved || r.gaveUp) return;
  r.selected = Math.max(0, Math.min(LENGTH - 1, i));
  audio.play('tick', 1.1);
  emit();
}

export function rotorKey(k: string): void {
  const r = state.rotor;
  if (!r || r.solved || r.gaveUp || state.sheet === 'result') return;
  if (k === 'LEFT') return selectRotor(r.selected - 1);
  if (k === 'RIGHT' || k === 'ENTER') return selectRotor((r.selected + 1) % LENGTH);
  if (k === 'BACK') return selectRotor(r.selected - 1);
  if (/^[A-Z]$/.test(k)) turn(k);
}

function reject(msg: string): void {
  const r = state.rotor!;
  r.rejects += 1;
  audio.play('invalid');
  toast(msg, 'error', 1500);
  emit();
}

/** Turn the selected rotor to `letter`. The new word must be real. */
export function turn(letter: string): void {
  const r = state.rotor;
  if (!r || r.solved || r.gaveUp) return;
  const word = current(r);
  if (word[r.selected] === letter) {
    reject(`Rotor ${r.selected + 1} already shows ${letter}`);
    return;
  }
  const next = word.slice(0, r.selected) + letter + word.slice(r.selected + 1);
  if (!isWord(next)) {
    reject(`${next} isn't a word`);
    return;
  }
  r.path.push(next);
  markPlayed('rotor');
  audio.play('clack', 0.9 + Math.random() * 0.15);
  const m = matches(next, r.puzzle.target);
  const prev = matches(word, r.puzzle.target);
  window.setTimeout(() => audio.play('reveal', m > prev ? 1.15 : m < prev ? 0.8 : 1), 140);
  if (next === r.puzzle.target) return finish();
  persist();
  emit();
}

export function giveUp(): void {
  const r = state.rotor;
  if (!r || r.solved || r.gaveUp) return;
  pause(r);
  r.gaveUp = true;
  const saved = load();
  if (!r.practice) {
    saved.stats.streak = 0;
    store(saved);
  }
  persist();
  state.over = true;
  state.result = buildResult(r, saved.stats, 0);
  state.sheet = 'result';
  emit();
}

function finish(): void {
  const r = state.rotor!;
  pause(r);
  r.solved = true;
  let reward = 0;
  const saved = load();
  if (!r.practice && r.puzzle.number !== null) {
    const n = r.puzzle.number;
    const st = saved.stats;
    st.solved += 1;
    st.streak = st.lastSolved === n - 1 ? st.streak + 1 : 1;
    st.best = Math.max(st.best, st.streak);
    st.lastSolved = n;
    if (moves(r) <= r.puzzle.par) st.atOrUnderPar += 1;
    store(saved);
    reward = moves(r) <= r.puzzle.par ? 2 : 1;
    state.stats.tokens += reward;
    saveStats(state.stats);
  }
  persist();
  state.over = true;
  state.result = buildResult(r, saved.stats, reward);
  audio.play('win');
  hooks.celebrate();
  window.setTimeout(() => {
    if (state.rotor === r && state.screen === 'rotor') {
      state.sheet = 'result';
      emit();
    }
  }, 1500);
  emit();
}

function verdict(m: number, par: number): string {
  if (m < par) return `${par - m} under par`;
  if (m === par) return 'Par';
  return `${m - par} over par`;
}

function buildResult(r: RotorState, st: RotorStats, reward: number) {
  const m = moves(r);
  const par = r.puzzle.par;
  const best = shortestPath(current(r), r.puzzle.target) ?? [];
  const fromStart = shortestPath(r.puzzle.start, r.puzzle.target) ?? [];
  const label = r.practice ? 'Practice rotor' : `Rotor No. ${r.puzzle.number}`;
  if (r.gaveUp) {
    return {
      outcome: 'lose' as const,
      title: 'Rotor jammed',
      subtitle: `${label} · gave up after ${m} move${m === 1 ? '' : 's'}`,
      reveal: [{ label: 'Hidden word', word: r.puzzle.target }],
      lines: [`From ${current(r)}: ${best.join(' › ')}`, `Par route: ${fromStart.join(' › ')}`],
      reward: '',
    };
  }
  return {
    outcome: 'win' as const,
    title: m < par ? 'Unlocked under par' : m === par ? 'Unlocked at par' : 'Unlocked',
    subtitle: `${label} · ${m} moves · ${verdict(m, par)} · ${formatTime(r.elapsedMs)}`,
    reveal: [{ label: 'Hidden word', word: r.puzzle.target }],
    lines: [
      `Your route: ${r.path.join(' › ')}`,
      ...(m > par ? [`A par route: ${fromStart.join(' › ')}`] : []),
      ...(r.practice ? [] : [`Streak ${st.streak} · Best ${st.best}`]),
    ],
    reward: reward ? `+${reward} token${reward > 1 ? 's' : ''}${reward > 1 ? ' for making par' : ''}` : '',
  };
}

const BARS = ['▁', '▂', '▃', '▅', '▆', '█'];

export function rotorShareText(): string {
  const r = state.rotor;
  if (!r) return '';
  const readings = r.path.map((w) => BARS[matches(w, r.puzzle.target)]).join('');
  const head = r.practice ? 'Jotto Rotor (practice)' : `Jotto Rotor No. ${r.puzzle.number}`;
  const line = r.gaveUp ? `Jammed after ${moves(r)} moves` : `${moves(r)} moves · ${verdict(moves(r), r.puzzle.par)}`;
  return `${head}\n${line}\n${readings}\njotto.fun`;
}

function leave(): void {
  const r = state.rotor;
  if (!r) return;
  if (!r.solved && !r.gaveUp) pause(r);
  persist();
  state.rotor = null;
}

hooks.rotorKey = rotorKey;
hooks.leaveRotor = leave;
hooks.startRotorPractice = () => startRotor(true);

document.addEventListener('visibilitychange', () => {
  const r = state.rotor;
  if (!r || r.solved || r.gaveUp || state.screen !== 'rotor') return;
  if (document.visibilityState === 'hidden') {
    pause(r);
    persist();
  } else if (r.clockStart === null) {
    r.clockStart = performance.now();
  }
});
