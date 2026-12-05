// Game actions. Every user intent goes through here; views only read state.
import { hasPlayed, markPlayed, maybeIntro } from '../core/intros.js';
import { getSecretPool, isValidDictionaryWord, pickRandomSecret } from '../../shared/dictionary.js';
import { checkWord, duelWinner, scoreGuess, soloReward } from '../../shared/rules.js';
import type { RoomView } from '../../shared/online.js';
import { audio } from '../core/audio.js';
import { CpuSolver } from '../core/solver.js';
import {
  clearOnline,
  saveOnline,
  saveSettings,
  saveStats,
  type Appearance,
  type ThemeName,
} from '../core/storage.js';
import { call, Poller } from '../net/online.js';
import {
  activeBoard,
  elapsed,
  emit,
  freshBoard,
  maxGuesses,
  state,
  type Board,
  type Mark,
  type Mode,
  type Result,
  type Sheet,
} from './store.js';

/** Visual effects the views register (keeps this file free of DOM work). */
export interface OpponentGuessInfo {
  /** 'CPU' or the other player's name. */
  name: string;
  isCpu: boolean;
  word: string;
  overlap: number;
  length: 5 | 6;
  exact: boolean;
  guessNumber: number;
  /** Their best overlap before this guess. */
  prevBest: number;
}

export const hooks = {
  celebrate: (): void => {},
  /** Loud "incoming" alert when the CPU or online opponent makes a guess. */
  opponentGuess: (_info: OpponentGuessInfo): void => {},
  /** Intercept (the cipher game) plugs in here to avoid an import cycle. */
  cipherKey: (_k: string): void => {},
  leaveIntercept: (): void => {},
  startPractice: (): void => {},
  /** Rotor plugs in the same way. */
  rotorKey: (_k: string): void => {},
  leaveRotor: (): void => {},
  startRotorPractice: (): void => {},
  /** And Patchboard. */
  patchKey: (_k: string): void => {},
  leavePatch: (): void => {},
  startPatchPractice: (): void => {},
};

const SIDE_GAMES: Mode[] = ['intercept', 'rotor', 'patch'];

/** The Jotto mode to return to after leaving Intercept. */
let lastJottoMode: Exclude<Mode, 'intercept' | 'rotor' | 'patch'> = 'solo';

const CPU_DELAY_MS = 850;
let cpu: CpuSolver | null = null;
let poller: Poller | null = null;
let toastId = 0;
let toastTimer: number | undefined;

// ---------- small helpers ----------

export function toast(text: string, kind: 'info' | 'error' | 'good' = 'info', ms = 2200): void {
  state.toast = { id: ++toastId, text, kind };
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = null;
    emit();
  }, ms);
  emit();
}

function persistStats(): void {
  saveStats(state.stats);
}

function pauseClock(): void {
  if (state.clockStart === null) return;
  state.boards[state.active].elapsedMs += performance.now() - state.clockStart;
  state.clockStart = null;
}

function startClock(): void {
  if (state.clockStart === null) state.clockStart = performance.now();
}

function modeNames(mode: Mode): [string, string] {
  switch (mode) {
    case 'solo':
      return ['You', ''];
    case 'cpu':
      return ['You', 'CPU'];
    case 'local':
      return ['Player 1', 'Player 2'];
    case 'online':
      return ['You', 'Opponent'];
    case 'intercept':
    case 'rotor':
    case 'patch':
      return ['You', ''];
  }
}

function resetRound(mode: Mode): void {
  stopOnline();
  const [a, b] = modeNames(mode);
  state.mode = mode;
  state.boards = [freshBoard(a), freshBoard(b)];
  state.active = 0;
  state.secrets = ['', ''];
  state.busy = false;
  state.cpuThinking = false;
  state.offerToken = false;
  state.over = false;
  state.result = null;
  state.handoffTo = null;
  state.handoffNote = '';
  state.clockStart = null;
  state.markMode = false;
  state.lastRevealRow = null;
  state.sheet = null;
  state.setup = { seat: 0, input: '', reveal: false, error: '' };
  cpu = null;
}

// ---------- navigation ----------

export function goTitle(): void {
  if (state.mode === 'intercept') hooks.leaveIntercept();
  if (state.mode === 'rotor') hooks.leaveRotor();
  if (state.mode === 'patch') hooks.leavePatch();
  if (SIDE_GAMES.includes(state.mode)) state.mode = lastJottoMode;
  resetRound(state.mode);
  state.screen = 'title';
  emit();
}

export function setLength(length: 5 | 6): void {
  state.length = length;
  emit();
}

export function setMode(mode: Mode): void {
  state.mode = mode;
  if (!SIDE_GAMES.includes(mode)) lastJottoMode = mode as typeof lastJottoMode;
  emit();
}

export function openSheet(sheet: Sheet): void {
  state.sheet = state.sheet === sheet ? null : sheet;
  emit();
}

export function closeSheet(): void {
  const was = state.sheet === 'intro' ? state.intro : null;
  state.sheet = null;
  state.intro = null;
  // Clocks wait for the player to finish reading the opening screen.
  if (was === 'solo' && state.screen === 'game' && state.mode === 'solo') startClock();
  if (was === 'rotor' && state.rotor && state.rotor.clockStart === null && !state.rotor.solved) {
    state.rotor.clockStart = performance.now();
  }
  emit();
}

export function start(): void {
  audio.unlock();
  if (SIDE_GAMES.includes(state.mode)) state.mode = lastJottoMode;
  const mode = state.mode;
  if (mode === 'online') {
    resetRound('online');
    state.lobby.error = '';
    state.screen = 'lobby';
    emit();
    maybeIntro('online');
    return;
  }
  resetRound(mode);
  if (mode === 'solo') {
    state.secrets[0] = pickRandomSecret(state.length);
    state.screen = 'game';
    if (hasPlayed('solo')) startClock(); // otherwise it starts when the intro closes
  } else if (mode === 'cpu') {
    state.secrets[0] = pickRandomSecret(state.length); // CPU's word, for you to find
    state.setup.seat = 0;
    state.screen = 'setup';
  } else {
    state.setup.seat = 0;
    state.screen = 'setup';
  }
  emit();
  if (mode === 'solo' || mode === 'cpu' || mode === 'local') maybeIntro(mode);
}

export function playAgain(): void {
  if (state.mode === 'intercept') {
    hooks.startPractice();
    return;
  }
  if (state.mode === 'rotor') {
    hooks.startRotorPractice();
    return;
  }
  if (state.mode === 'patch') {
    hooks.startPatchPractice();
    return;
  }
  if (state.mode === 'online') {
    leaveOnline();
    start();
    return;
  }
  start();
}

// ---------- word setup (CPU, pass & play, online) ----------

export function setupRandom(): void {
  const avoid = state.secrets[state.setup.seat] || undefined;
  state.setup.input = pickRandomSecret(state.length, avoid);
  state.setup.error = '';
  audio.play('tick');
  emit();
}

export function setupToggleReveal(): void {
  state.setup.reveal = !state.setup.reveal;
  emit();
}

function setupKey(key: string): void {
  const s = state.setup;
  if (key === 'BACK') {
    s.input = s.input.slice(0, -1);
    s.error = '';
    audio.play('backspace');
  } else if (key === 'ENTER') {
    void lockSetupWord();
    return;
  } else if (/^[A-Z]$/.test(key) && s.input.length < state.length) {
    s.input += key;
    s.error = '';
    audio.play('clack', 0.95 + Math.random() * 0.1);
  }
  emit();
}

export async function lockSetupWord(): Promise<void> {
  const s = state.setup;
  const word = s.input.toUpperCase();
  if (word.length !== state.length) {
    s.error = `Enter ${state.length} letters`;
    audio.play('invalid');
    emit();
    return;
  }
  if (!isValidDictionaryWord(word, state.length)) {
    s.error = 'Not in word list';
    audio.play('invalid');
    emit();
    return;
  }
  audio.play('submit');

  if (state.mode === 'cpu') {
    state.secrets[1] = word; // the CPU has to find this
    cpu = new CpuSolver(state.length);
    cpu.include(word);
    state.screen = 'game';
    startClock();
    emit();
    return;
  }

  if (state.mode === 'local') {
    // Seat 0 picks the word Player 2 must find, then seat 1 picks for Player 1.
    if (s.seat === 0) {
      state.secrets[1] = word;
      state.setup = { seat: 1, input: '', reveal: false, error: '' };
      handoff(1, 'Player 1 has locked a word. Player 2, pick a word for Player 1 to find.', 'setup');
    } else {
      state.secrets[0] = word;
      state.setup = { seat: 0, input: '', reveal: false, error: '' };
      handoff(0, 'Both words are locked. Player 1 guesses first.', 'game');
    }
    emit();
    return;
  }

  if (state.mode === 'online' && state.online) {
    // Use this tab's own credentials: another tab may have saved a different seat.
    const session = state.online;
    state.busy = true;
    emit();
    const res = await call({ action: 'lock', code: session.code, token: session.token, word });
    state.busy = false;
    if (!res.ok || !res.view) {
      s.error = res.error ?? 'Could not lock word';
      audio.play('invalid');
    } else {
      applyView(res.view);
    }
    emit();
  }
}

// ---------- pass & play handoff ----------

let handoffNext: 'setup' | 'game' = 'game';

function handoff(to: 0 | 1, note: string, next: 'setup' | 'game'): void {
  pauseClock();
  state.busy = false;
  state.handoffTo = to;
  state.handoffNote = note;
  state.screen = 'handoff';
  state.sheet = null;
  handoffNext = next;
}

export function handoffContinue(): void {
  if (state.handoffTo === null) return;
  audio.play('tick', 1.1);
  if (handoffNext === 'setup') {
    state.screen = 'setup';
  } else {
    state.active = state.handoffTo;
    state.screen = 'game';
    startClock();
  }
  state.handoffTo = null;
  emit();
}

// ---------- typing and marks ----------

export function key(k: string): void {
  audio.unlock();
  if (state.screen === 'cipher') {
    hooks.cipherKey(k);
    return;
  }
  if (state.screen === 'rotor') {
    hooks.rotorKey(k);
    return;
  }
  if (state.screen === 'patch') {
    hooks.patchKey(k);
    return;
  }
  if (state.screen === 'setup') {
    if (!state.busy) setupKey(k);
    return;
  }
  if (state.screen === 'handoff' && k === 'ENTER') {
    handoffContinue();
    return;
  }
  if (state.screen !== 'game' || state.busy || state.over || state.offerToken) return;
  const b = activeBoard();
  if (b.finished) return;

  if (state.markMode && /^[A-Z]$/.test(k)) {
    cycleMark(k);
    return;
  }
  if (k === 'BACK') {
    if (b.input) {
      b.input = b.input.slice(0, -1);
      audio.play('backspace');
    }
  } else if (k === 'ENTER') {
    void submit();
    return;
  } else if (/^[A-Z]$/.test(k) && b.input.length < state.length) {
    b.input += k;
    audio.play('clack', 0.95 + Math.random() * 0.1);
  }
  emit();
}

const NEXT_MARK: Record<Mark, Mark> = { none: 'out', out: 'in', in: 'none' };

export function cycleMark(letter: string): void {
  if (state.screen !== 'game') return;
  const b = activeBoard();
  b.marks[letter] = NEXT_MARK[b.marks[letter] ?? 'none'];
  audio.play('tick', b.marks[letter] === 'in' ? 1.2 : 0.9);
  emit();
}

export function setMarkMode(on: boolean): void {
  state.markMode = on;
  emit();
}

export function clearMarks(): void {
  const b = activeBoard();
  for (const l of Object.keys(b.marks)) b.marks[l] = 'none';
  emit();
}

// ---------- notes panel ----------

export function setNotes(text: string): void {
  activeBoard().notes = text.slice(0, 500);
}

export function pinWord(raw: string): void {
  const word = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (word.length !== state.length) {
    toast(`Pins need ${state.length} letters`, 'error');
    return;
  }
  const b = activeBoard();
  if (!b.pins.some((p) => p.word === word)) b.pins.unshift({ word, crossed: false });
  b.pins = b.pins.slice(0, 12);
  emit();
}

export function togglePin(i: number): void {
  const p = activeBoard().pins[i];
  if (p) p.crossed = !p.crossed;
  emit();
}

export function removePin(i: number): void {
  activeBoard().pins.splice(i, 1);
  emit();
}

export function useWord(raw: string): void {
  const word = raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, state.length);
  const b = activeBoard();
  if (state.screen !== 'game' || b.finished || state.busy) return;
  b.input = word;
  state.sheet = null;
  emit();
}

// ---------- submitting guesses ----------

function reject(msg: string): void {
  audio.play('invalid');
  state.shakeRow++;
  toast(msg, 'error', 1600);
}

async function submit(): Promise<void> {
  const b = activeBoard();
  const word = b.input;
  if (state.mode === 'online') {
    await submitOnline(word);
    return;
  }
  const secret = state.secrets[state.active];
  const verdict = checkWord(word, state.length, secret);
  if (verdict === 'length') return reject(`Enter ${state.length} letters`);
  if (verdict === 'unknown') return reject('Not in word list');
  if (state.mode === 'solo' || state.mode === 'cpu' || state.mode === 'local') markPlayed(state.mode);

  const g = scoreGuess(word, secret);
  b.guesses.push(g);
  b.input = '';
  state.lastRevealRow = b.guesses.length - 1;
  audio.play('submit');

  if (g.exact) {
    b.won = true;
    b.finished = true;
    audio.play('win');
    hooks.celebrate();
  } else {
    window.setTimeout(() => audio.play('reveal', g.overlap >= state.length - 1 ? 1.15 : 1), 120);
    if (g.overlap === state.length) toast('Every letter matches. Unscramble it!', 'info');
  }
  emit();

  if (state.mode === 'cpu') {
    await afterCpuDuelMove();
  } else if (state.mode === 'local') {
    afterLocalMove();
  } else {
    afterSoloMove();
  }
}

/** True when the result can no longer change. */
function decided(): boolean {
  const [a, b] = state.boards;
  if (state.mode === 'solo') return a.finished;
  if (a.finished && b.finished) return true;
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as [Board, Board][]) {
    if (x.won && (y.finished || y.guesses.length >= x.guesses.length)) return true;
  }
  return false;
}

/** Board is out of guesses: offer a token, or close it out. Returns true if waiting on the offer. */
function outOfGuesses(b: Board): boolean {
  if (b.finished || b.guesses.length < maxGuesses(b)) return false;
  if (!b.extra && state.stats.tokens > 0) {
    state.offerToken = true;
    pauseClock();
    emit();
    return true;
  }
  b.finished = true;
  return false;
}

function afterSoloMove(): void {
  const b = state.boards[0];
  if (outOfGuesses(b)) return;
  if (b.finished) finishGame();
  emit();
}

async function afterCpuDuelMove(): Promise<void> {
  const you = state.boards[0];
  const bot = state.boards[1];
  if (!decided() && !bot.finished && bot.guesses.length < you.guesses.length) {
    await cpuMove();
  }
  if (decided()) return finishGame();
  if (outOfGuesses(you)) return;
  if (decided()) return finishGame();
  emit();
}

async function cpuMove(): Promise<void> {
  if (!cpu) return;
  const bot = state.boards[1];
  state.busy = true;
  state.cpuThinking = true;
  pauseClock();
  emit();
  await new Promise((r) => window.setTimeout(r, CPU_DELAY_MS));
  const word = cpu.next();
  const g = scoreGuess(word, state.secrets[1]);
  const prevBest = Math.max(0, ...bot.guesses.map((x) => x.overlap));
  bot.guesses.push(g);
  cpu.learn(word, g.overlap);
  if (g.exact) {
    bot.won = true;
    bot.finished = true;
  } else if (bot.guesses.length >= 8) {
    bot.finished = true;
  }
  state.busy = false;
  state.cpuThinking = false;
  if (!state.boards[0].finished) startClock();
  hooks.opponentGuess({
    name: 'CPU',
    isCpu: true,
    word,
    overlap: g.overlap,
    length: state.length,
    exact: g.exact,
    guessNumber: bot.guesses.length,
    prevBest,
  });
}

function afterLocalMove(): void {
  const cur = state.boards[state.active];
  if (outOfGuesses(cur)) return;
  continueLocal();
}

function continueLocal(): void {
  if (decided()) return finishGame();
  const cur = state.active;
  const other: 0 | 1 = cur === 0 ? 1 : 0;
  const curBoard = state.boards[cur];
  const otherBoard = state.boards[other];
  if (!otherBoard.finished) {
    const note = curBoard.won
      ? `${curBoard.name} solved it in ${curBoard.guesses.length}. ${otherBoard.name} gets an equalizing turn.`
      : `${otherBoard.name}'s turn.`;
    pauseClock();
    state.busy = true;
    window.setTimeout(() => {
      handoff(other, note, 'game');
      emit();
    }, 900);
  }
  emit();
}

export function acceptToken(): void {
  if (!state.offerToken || state.stats.tokens < 1) return;
  const b = activeBoard();
  state.stats.tokens -= 1;
  b.extra = true;
  state.offerToken = false;
  persistStats();
  audio.play('token');
  toast('Ninth guess unlocked', 'good');
  startClock();
  emit();
}

export function declineToken(): void {
  if (!state.offerToken) return;
  const b = activeBoard();
  state.offerToken = false;
  b.finished = true;
  if (state.mode === 'local') continueLocal();
  else if (decided()) finishGame();
  emit();
}

// ---------- results ----------

function finishGame(): void {
  pauseClock();
  state.over = true;
  state.busy = false;
  state.result = buildResult();
  persistStats();
  window.setTimeout(
    () => {
      if (state.over) {
        state.sheet = 'result';
        emit();
      }
    },
    state.result.outcome === 'win' ? 1200 : 600,
  );
  emit();
}

function buildResult(): Result {
  const [a, b] = state.boards;
  const st = state.stats;

  if (state.mode === 'solo') {
    st.soloGames += 1;
    const reveal = [{ label: 'The word', word: state.secrets[0] }];
    if (a.won) {
      const ms = a.elapsedMs;
      const r = soloReward(a.guesses.length, ms, state.length);
      st.soloWins += 1;
      st.streak += 1;
      st.bestStreak = Math.max(st.bestStreak, st.streak);
      st.bestScore = Math.max(st.bestScore, r.score);
      st.fastestMs = st.fastestMs === null ? Math.round(ms) : Math.min(st.fastestMs, Math.round(ms));
      st.tokens += r.tokens;
      return {
        outcome: 'win',
        title: 'Solved',
        subtitle: `${a.guesses.length} guesses in ${formatTime(ms)}`,
        reveal,
        lines: [`Score ${r.score}`, `Streak ${st.streak}`, `Best ${st.bestScore}`],
        reward: `+${r.tokens} token${r.tokens > 1 ? 's' : ''}: ${r.reasons.join(', ')}`,
      };
    }
    st.streak = 0;
    return {
      outcome: 'lose',
      title: 'Out of guesses',
      subtitle: 'Better luck next round.',
      reveal,
      lines: [`Wins ${st.soloWins} of ${st.soloGames}`],
      reward: '',
    };
  }

  const w = duelWinner(
    { won: a.won, guesses: a.guesses, elapsedMs: state.mode === 'local' ? a.elapsedMs : undefined },
    { won: b.won, guesses: b.guesses, elapsedMs: state.mode === 'local' ? b.elapsedMs : undefined },
  );
  const line = (x: Board) => `${x.name}: ${x.won ? `solved in ${x.guesses.length}` : `best ${Math.max(0, ...x.guesses.map((g) => g.overlap))} of ${state.length}`}`;

  if (state.mode === 'cpu') {
    st.cpuGames += 1;
    let reward = '';
    if (w === 0) {
      st.cpuWins += 1;
      const t = a.guesses.length <= 5 ? 3 : 2;
      st.tokens += t;
      reward = `+${t} tokens for beating the CPU`;
    } else if (w === 'tie' && a.won) {
      st.tokens += 1;
      reward = '+1 token for the tie';
    }
    return {
      outcome: w === 0 ? 'win' : w === 1 ? 'lose' : 'tie',
      title: w === 0 ? 'You beat the CPU' : w === 1 ? 'The CPU wins' : 'Dead heat',
      subtitle: `CPU record: ${st.cpuWins} wins in ${st.cpuGames}`,
      reveal: [
        { label: "CPU's word", word: state.secrets[0] },
        { label: 'Your word', word: state.secrets[1] },
      ],
      lines: [line(a), line(b)],
      reward,
    };
  }

  // pass & play
  if (w !== 'tie') st.tokens += 1;
  const winner = w === 'tie' ? null : state.boards[w];
  return {
    outcome: w === 'tie' ? 'tie' : 'win',
    title: winner ? `${winner.name} wins` : 'Dead heat',
    subtitle: winner?.won && w !== 'tie' && a.won && b.won ? 'Same number of guesses: decided on time.' : '',
    reveal: [
      { label: "Player 1's word", word: state.secrets[0] },
      { label: "Player 2's word", word: state.secrets[1] },
    ],
    lines: [line(a), line(b), `Time: ${formatTime(a.elapsedMs)} vs ${formatTime(b.elapsedMs)}`],
    reward: winner ? '+1 token' : '',
  };
}

export function formatTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** For the solo clock gauge. */
export function soloElapsed(): number {
  return elapsed(0);
}

// ---------- online ----------

function stopOnline(): void {
  poller?.stop();
  poller = null;
  state.online = null;
}

export function setLobbyCode(code: string): void {
  state.lobby.code = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  state.lobby.error = '';
}

export function setName(name: string): void {
  state.settings.name = name.slice(0, 16);
  saveSettings(state.settings);
}

export async function createRoom(): Promise<void> {
  state.lobby.busy = true;
  state.lobby.error = '';
  emit();
  const res = await call({ action: 'create', length: state.length, name: state.settings.name });
  state.lobby.busy = false;
  if (!res.ok || !res.view || !res.token) {
    state.lobby.error = res.error ?? 'Could not create a room';
    emit();
    return;
  }
  enterRoom(res.view, res.token);
}

export async function joinRoom(): Promise<void> {
  const code = state.lobby.code;
  if (code.length !== 4) {
    state.lobby.error = 'Room codes are 4 letters';
    emit();
    return;
  }
  state.lobby.busy = true;
  state.lobby.error = '';
  emit();
  const res = await call({ action: 'join', code, name: state.settings.name });
  state.lobby.busy = false;
  if (!res.ok || !res.view || !res.token) {
    state.lobby.error = res.error ?? 'Could not join';
    emit();
    return;
  }
  enterRoom(res.view, res.token);
}

function enterRoom(view: RoomView, token: string): void {
  saveOnline({ code: view.code, token, seat: view.seat });
  resumeOnline(view.code, token, view.seat, view);
}

/** Resumes a saved online game (also used after reload). */
export function resumeOnline(code: string, token: string, seat: 0 | 1, view?: RoomView): void {
  resetRound('online');
  state.length = view?.length ?? state.length;
  state.online = { code, token, seat, view: null };
  state.screen = 'waiting';
  poller = new Poller(
    code,
    token,
    (v) => {
      applyView(v);
      emit();
    },
    (error) => {
      toast(error, 'error', 3000);
      leaveOnline();
    },
  );
  if (view) applyView(view);
  poller.start();
  emit();
}

export function leaveOnline(): void {
  clearOnline();
  stopOnline();
  resetRound('online');
  state.screen = 'title';
  emit();
}

function applyView(v: RoomView): void {
  if (!state.online) return;
  const prev = state.online.view;
  state.online.view = v;
  state.length = v.length;
  const me = v.seat;
  const them: 0 | 1 = me === 0 ? 1 : 0;
  const [mine, theirs] = state.boards;
  mine.name = v.names[me] || 'You';
  theirs.name = v.names[them] || 'Opponent';

  const myGuesses = v.guesses[me];
  if (myGuesses.length > mine.guesses.length) state.lastRevealRow = myGuesses.length - 1;
  if (prev && v.guesses[them].length > prev.guesses[them].length) {
    const g = v.guesses[them][v.guesses[them].length - 1];
    hooks.opponentGuess({
      name: theirs.name,
      isCpu: false,
      word: g.word,
      overlap: g.overlap,
      length: v.length,
      exact: g.exact,
      guessNumber: v.guesses[them].length,
      prevBest: Math.max(0, ...prev.guesses[them].map((x) => x.overlap)),
    });
  }
  mine.guesses = myGuesses;
  theirs.guesses = v.guesses[them];
  mine.won = v.won[me];
  mine.finished = v.finished[me];
  theirs.won = v.won[them];
  theirs.finished = v.finished[them];
  state.secrets = v.secrets ? [v.secrets[me], v.secrets[them]] : ['', v.myWordForOpponent ?? ''];

  if (v.status === 'waiting') {
    state.screen = 'waiting';
  } else if (v.status === 'setup') {
    // Lock my word first, then wait for theirs.
    const iLocked = v.locked[me];
    if (!iLocked) {
      if (state.screen !== 'setup') state.setup = { seat: 0, input: '', reveal: false, error: '' };
      state.screen = 'setup';
    } else {
      state.screen = 'waiting';
    }
  } else {
    if (state.screen !== 'game') {
      state.screen = 'game';
      if (prev && prev.status !== 'playing' && v.status === 'playing') toast('Both words locked. Go!', 'good');
    }
    if (v.status === 'over' && !state.over) {
      poller?.stop();
      clearOnline();
      onlineResult(v);
    }
  }
}

function onlineResult(v: RoomView): void {
  const me = v.seat;
  const them: 0 | 1 = me === 0 ? 1 : 0;
  const [mine, theirs] = state.boards;
  const outcome: Result['outcome'] = v.winner === 'tie' ? 'tie' : v.winner === me ? 'win' : 'lose';
  if (outcome === 'win') {
    state.stats.tokens += 1;
    hooks.celebrate();
  }
  const line = (b: Board) =>
    `${b.name}: ${b.won ? `solved in ${b.guesses.length}` : `best ${Math.max(0, ...b.guesses.map((g) => g.overlap))} of ${v.length}`}`;
  state.result = {
    outcome,
    title: outcome === 'win' ? 'You win' : outcome === 'lose' ? `${theirs.name} wins` : 'Dead heat',
    subtitle: 'Fewer guesses wins.',
    reveal: [
      { label: 'Your word to find', word: v.secrets?.[me] ?? '' },
      { label: `${theirs.name}'s word to find`, word: v.secrets?.[them] ?? '' },
    ],
    lines: [line(mine), line(theirs)],
    reward: outcome === 'win' ? '+1 token' : '',
  };
  state.over = true;
  persistStats();
  window.setTimeout(() => {
    state.sheet = 'result';
    emit();
  }, 900);
}

async function submitOnline(word: string): Promise<void> {
  const session = state.online;
  if (!session) return;
  if (word.length !== state.length) return reject(`Enter ${state.length} letters`);
  state.busy = true;
  emit();
  const res = await call({ action: 'guess', code: session.code, token: session.token, word });
  if (res.ok) markPlayed('online');
  state.busy = false;
  if (!res.ok || !res.view) {
    reject(res.error ?? 'Could not send guess');
    emit();
    return;
  }
  const b = activeBoard();
  b.input = '';
  audio.play('submit');
  applyView(res.view);
  const last = b.guesses[b.guesses.length - 1];
  if (last?.exact) {
    audio.play('win');
    hooks.celebrate();
    if (!state.over) toast(`Solved! Waiting for ${state.boards[1].name} to finish.`, 'good', 3000);
  } else if (last) {
    window.setTimeout(() => audio.play('reveal'), 120);
    if (b.finished && !state.over) toast(`Out of guesses. Waiting for ${state.boards[1].name}.`, 'info', 3000);
  }
  emit();
}

export function shareLink(): string {
  const code = state.online?.code ?? '';
  return `${location.origin}${location.pathname}?room=${code}`;
}

// ---------- settings ----------

export function setTheme(theme: ThemeName): void {
  state.settings.theme = theme;
  saveSettings(state.settings);
  emit();
}

export function setAppearance(a: Appearance): void {
  state.settings.appearance = a;
  saveSettings(state.settings);
  emit();
}

export function setSound(on: boolean): void {
  state.settings.sound = on;
  audio.setSound(on);
  saveSettings(state.settings);
  emit();
}

export function setMusic(on: boolean): void {
  state.settings.music = on;
  audio.unlock();
  audio.setMusic(on);
  saveSettings(state.settings);
  emit();
}

/** Used by the title screen to show how many common words there are. */
export function poolSize(length: 5 | 6): number {
  return getSecretPool(length).length;
}
