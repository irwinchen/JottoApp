// Patchboard game actions: pick a square, type a letter (it fills every
// square on that cable), patch in an answer, keep improving, close the board.
import { audio } from '../core/audio.js';
import { saveStats } from '../core/storage.js';
import { markPlayed, maybeIntro } from '../core/intros.js';
import { hooks, toast } from '../state/game.js';
import { emit, state, type PatchState } from '../state/store.js';
import { CELLS, COLS, dailyNumber, dailyPatchboard, isWord, practicePatchboard, ROWS, score, type Patchboard } from './engine.js';

const STORE_KEY = 'jotto.patch.v1';

export interface PatchStats {
  played: number;
  parDays: number;
  topDays: number;
  streak: number;
  bestStreak: number;
  lastPlayed: number | null;
}

interface Progress {
  number: number;
  cells: string[];
  subs: Array<{ rows: string[]; score: number }>;
  finished: boolean;
  /** Rewards already paid today: 'first' and/or 'par'. */
  paid: string[];
}

interface Saved {
  stats: PatchStats;
  progress: Progress | null;
}

const EMPTY: Saved = {
  stats: { played: 0, parDays: 0, topDays: 0, streak: 0, bestStreak: 0, lastPlayed: null },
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

function persist(paid?: string[]): void {
  const p = state.patch;
  if (!p || p.practice || p.puzzle.number === null) return;
  const saved = load();
  const prev = saved.progress && saved.progress.number === p.puzzle.number ? saved.progress.paid : [];
  saved.progress = { number: p.puzzle.number, cells: p.cells, subs: p.subs, finished: p.finished, paid: paid ?? prev };
  store(saved);
}

export const bestSub = (p: PatchState) => p.subs.reduce((m, s) => Math.max(m, s.score), 0);
export const rowsOf = (cells: string[]) => [0, 1, 2].map((r) => cells.slice(r * COLS, r * COLS + COLS).join(''));
export const fillScore = (p: PatchState) => score(p.cells);

function fresh(puzzle: Patchboard, practice: boolean): PatchState {
  return { puzzle, cells: Array(CELLS).fill(''), selected: 0, subs: [], finished: false, practice, rejects: 0 };
}

// ---------- public API ----------

export function patchStats(): PatchStats {
  return load().stats;
}

export function todayPatch(): { number: number; status: 'new' | 'progress' | 'done'; best: number; par: number; top: number } {
  const n = dailyNumber();
  const pz = dailyPatchboard(n);
  const p = load().progress;
  const base = { number: n, par: pz.parScore, top: pz.bestScore };
  if (!p || p.number !== n) return { ...base, status: 'new', best: 0 };
  const best = p.subs.reduce((m, s) => Math.max(m, s.score), 0);
  return { ...base, status: p.finished ? 'done' : 'progress', best };
}

export function startPatchboard(practice = false): void {
  audio.unlock();
  let p: PatchState;
  if (practice) {
    p = fresh(practicePatchboard(), true);
  } else {
    const n = dailyNumber();
    p = fresh(dailyPatchboard(n), false);
    const saved = load().progress;
    if (saved && saved.number === n && saved.cells.length === CELLS) {
      Object.assign(p, { cells: saved.cells, subs: saved.subs, finished: saved.finished });
    }
  }
  p.selected = Math.max(0, p.cells.indexOf(''));
  state.patch = p;
  state.mode = 'patch';
  state.screen = 'patch';
  state.sheet = null;
  state.over = p.finished;
  state.result = p.finished ? buildResult(p, 0) : null;
  emit();
  if (!p.finished && !p.subs.length && p.cells.every((c) => !c)) maybeIntro('patch');
}

export function selectCell(i: number): void {
  const p = state.patch;
  if (!p || p.finished) return;
  p.selected = Math.max(0, Math.min(CELLS - 1, i));
  audio.play('tick', 1.1);
  emit();
}

function move(d: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN'): void {
  const p = state.patch!;
  const r = Math.floor(p.selected / COLS);
  const c = p.selected % COLS;
  if (d === 'LEFT') selectCell(c > 0 ? p.selected - 1 : p.selected);
  if (d === 'RIGHT') selectCell(c < COLS - 1 ? p.selected + 1 : p.selected);
  if (d === 'UP') selectCell(r > 0 ? p.selected - COLS : p.selected);
  if (d === 'DOWN') selectCell(r < ROWS - 1 ? p.selected + COLS : p.selected);
}

export function patchKey(k: string): void {
  const p = state.patch;
  if (!p || p.finished || state.sheet === 'result') return;
  if (k === 'LEFT' || k === 'RIGHT' || k === 'UP' || k === 'DOWN') return move(k);
  if (k === 'ENTER') return patchIn();
  if (k === 'BACK') return erase();
  if (/^[A-Z]$/.test(k)) type(k);
}

function reject(msg: string): void {
  state.patch!.rejects += 1;
  audio.play('invalid');
  toast(msg, 'error', 1700);
  emit();
}

/** Put `letter` on every square of the selected square's cable. */
export function type(letter: string): void {
  const p = state.patch;
  if (!p || p.finished) return;
  const g = p.puzzle.groups[p.selected];
  const clash = p.cells.findIndex((l, i) => l === letter && p.puzzle.groups[i] !== g);
  if (clash >= 0) {
    reject(`${letter} is already on another square. Unjoined squares must differ`);
    return;
  }
  p.puzzle.groups.forEach((gg, i) => {
    if (gg === g) p.cells[i] = letter;
  });
  audio.play('clack', 0.9 + Math.random() * 0.15);
  markPlayed('patch');
  // Next empty square after this one, wrapping.
  for (let k = 1; k <= CELLS; k++) {
    const i = (p.selected + k) % CELLS;
    if (!p.cells[i]) {
      p.selected = i;
      break;
    }
  }
  persist();
  emit();
}

function erase(): void {
  const p = state.patch!;
  if (!p.cells[p.selected] && p.selected > 0) p.selected -= 1;
  const g = p.puzzle.groups[p.selected];
  p.puzzle.groups.forEach((gg, i) => {
    if (gg === g) p.cells[i] = '';
  });
  audio.play('backspace');
  persist();
  emit();
}

export function clearBoard(): void {
  const p = state.patch;
  if (!p || p.finished) return;
  p.cells = Array(CELLS).fill('');
  p.selected = 0;
  persist();
  emit();
}

/** Submit the board as it stands. */
export function patchIn(): void {
  const p = state.patch;
  if (!p || p.finished) return;
  const empty = p.cells.indexOf('');
  if (empty >= 0) {
    p.selected = empty;
    reject('Fill every square first');
    return;
  }
  const rows = rowsOf(p.cells);
  const bad = rows.find((w) => !isWord(w));
  if (bad) {
    reject(`${bad} isn't a word`);
    return;
  }
  if (p.subs.some((s) => s.rows.join() === rows.join())) {
    reject('Already patched in. Try something new');
    return;
  }
  const before = bestSub(p);
  const sc = score(rows);
  p.subs.push({ rows, score: sc });
  audio.play('submit');

  let reward = 0;
  let paid: string[] | undefined;
  if (!p.practice && p.puzzle.number !== null) {
    const saved = load();
    paid = saved.progress && saved.progress.number === p.puzzle.number ? [...saved.progress.paid] : [];
    const st = saved.stats;
    if (!paid.includes('first')) {
      paid.push('first');
      reward += 1;
      const n = p.puzzle.number;
      st.played += 1;
      st.streak = st.lastPlayed === n - 1 ? st.streak + 1 : 1;
      st.bestStreak = Math.max(st.bestStreak, st.streak);
      st.lastPlayed = n;
    }
    if (sc >= p.puzzle.parScore && !paid.includes('par')) {
      paid.push('par');
      reward += 1;
      st.parDays += 1;
    }
    if (sc >= p.puzzle.bestScore && !paid.includes('top')) {
      paid.push('top');
      st.topDays += 1;
    }
    store(saved);
    if (reward) {
      state.stats.tokens += reward;
      saveStats(state.stats);
    }
  }
  persist(paid);

  if (sc >= p.puzzle.bestScore) {
    window.setTimeout(() => audio.play('win'), 150);
    hooks.celebrate();
    finish(reward);
    return;
  }
  const parNote = sc > p.puzzle.parScore ? ' · over par' : sc === p.puzzle.parScore ? ' · par' : '';
  const tokenNote = reward ? ` · +${reward} token${reward > 1 ? 's' : ''}` : '';
  toast(sc > before ? `${sc} points${parNote}${tokenNote}` : `${sc} points (best so far ${before})${tokenNote}`, 'info', 2200);
  window.setTimeout(() => audio.play('reveal', sc > before ? 1.15 : 0.9), 160);
  emit();
}

/** Close the board and see the top answer. */
export function finish(reward = 0): void {
  const p = state.patch;
  if (!p || p.finished) return;
  p.finished = true;
  persist();
  state.over = true;
  state.result = buildResult(p, reward);
  const show = () => {
    if (state.patch === p && state.screen === 'patch') {
      state.sheet = 'result';
      emit();
    }
  };
  if (bestSub(p) >= p.puzzle.bestScore) window.setTimeout(show, 1500);
  else state.sheet = 'result';
  emit();
}

function buildResult(p: PatchState, reward: number) {
  const best = bestSub(p);
  const { parScore, bestScore } = p.puzzle;
  const label = p.practice ? 'Practice board' : `Patchboard No. ${p.puzzle.number}`;
  const mine = p.subs.find((s) => s.score === best);
  const st = load().stats;
  const title =
    best >= bestScore ? 'Top score' : best > parScore ? 'Over par' : best === parScore ? 'At par' : best > 0 ? 'Board closed' : 'Board unplugged';
  return {
    outcome: best >= parScore ? ('win' as const) : ('lose' as const),
    title,
    subtitle: `${label} · ${best} of ${bestScore} points · par ${parScore}`,
    reveal: [{ label: 'Top answer', word: p.puzzle.best.join(' ') }],
    lines: [
      ...(mine ? [`Your best: ${mine.rows.join(' · ')} (${best})`] : ['No answer patched in']),
      `Par with everyday words: ${p.puzzle.par.join(' · ')} (${parScore})`,
      `${p.puzzle.answers.toLocaleString()} answers fit this board`,
      ...(p.practice ? [] : [`Streak ${st.streak} · Best ${st.bestStreak}`]),
    ],
    reward: reward ? `+${reward} token${reward > 1 ? 's' : ''}` : '',
  };
}

export function patchShareText(): string {
  const p = state.patch;
  if (!p) return '';
  const best = bestSub(p);
  const top = p.puzzle.bestScore;
  const filled = Math.round((best / top) * 10);
  const bar = '▰'.repeat(filled) + '▱'.repeat(10 - filled);
  const head = p.practice ? 'Jotto Patchboard (practice)' : `Jotto Patchboard No. ${p.puzzle.number}`;
  return `${head}\n${best} points · par ${p.puzzle.parScore} · top ${top}\n${bar}  ${p.subs.length} patch${p.subs.length === 1 ? '' : 'es'}\njotto.fun`;
}

hooks.patchKey = patchKey;
hooks.leavePatch = () => {
  persist();
  state.patch = null;
};
hooks.startPatchPractice = () => startPatchboard(true);
