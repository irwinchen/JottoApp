// One plain state object. Actions mutate it and call emit(); each view keeps
// a cheap signature of the slice it draws and skips work when nothing changed.
import type { Guess } from '../../shared/rules.js';
import type { RoomView } from '../../shared/online.js';
import type { Puzzle } from '../intercept/engine.js';
import { loadSettings, loadStats, type Settings, type Stats } from '../core/storage.js';

export type Mode = 'solo' | 'cpu' | 'local' | 'online' | 'intercept';
export type Mark = 'none' | 'out' | 'in';
export type Screen = 'title' | 'setup' | 'handoff' | 'game' | 'lobby' | 'waiting' | 'cipher';
export type Sheet = null | 'notes' | 'opponent' | 'help' | 'settings' | 'result';

export interface Pin {
  word: string;
  crossed: boolean;
}

export interface Board {
  name: string;
  guesses: Guess[];
  input: string;
  marks: Record<string, Mark>;
  notes: string;
  pins: Pin[];
  extra: boolean;
  finished: boolean;
  won: boolean;
  elapsedMs: number;
}

export interface Result {
  outcome: 'win' | 'lose' | 'tie';
  title: string;
  subtitle: string;
  reveal: { label: string; word: string }[];
  lines: string[];
  reward: string;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'good';
}

export interface CipherState {
  puzzle: Puzzle;
  /** cipher letter -> the plain letter the player assigned */
  assign: Record<string, string>;
  /** Cipher letters given free or revealed by hints; can't be changed. */
  locked: string[];
  selected: string | null;
  checks: number;
  hints: number;
  elapsedMs: number;
  clockStart: number | null;
  solved: boolean;
  lastCheck: { correct: number; total: number } | null;
  practice: boolean;
}

export interface State {
  screen: Screen;
  sheet: Sheet;
  mode: Mode;
  length: 5 | 6;
  boards: [Board, Board];
  /** Index of the board taking input. */
  active: 0 | 1;
  /** secrets[i] is the word board i has to find ('' when unknown, e.g. online). */
  secrets: [string, string];
  busy: boolean;
  cpuThinking: boolean;
  offerToken: boolean;
  over: boolean;
  result: Result | null;
  handoffTo: 0 | 1 | null;
  handoffNote: string;
  setup: { seat: 0 | 1; input: string; reveal: boolean; error: string };
  /** When the active board's clock last started (performance.now), or null if paused. */
  clockStart: number | null;
  markMode: boolean;
  shakeRow: number;
  toast: Toast | null;
  lastRevealRow: number | null;
  online: { code: string; token: string; seat: 0 | 1; view: RoomView | null } | null;
  lobby: { code: string; error: string; busy: boolean };
  /** The Intercept cipher puzzle in play, if any. */
  cipher: CipherState | null;
  stats: Stats;
  settings: Settings;
}

export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function freshMarks(): Record<string, Mark> {
  return Object.fromEntries(ALPHABET.map((l) => [l, 'none'])) as Record<string, Mark>;
}

export function freshBoard(name: string): Board {
  return {
    name,
    guesses: [],
    input: '',
    marks: freshMarks(),
    notes: '',
    pins: [],
    extra: false,
    finished: false,
    won: false,
    elapsedMs: 0,
  };
}

export const state: State = {
  screen: 'title',
  sheet: null,
  mode: 'solo',
  length: 5,
  boards: [freshBoard('You'), freshBoard('CPU')],
  active: 0,
  secrets: ['', ''],
  busy: false,
  cpuThinking: false,
  offerToken: false,
  over: false,
  result: null,
  handoffTo: null,
  handoffNote: '',
  setup: { seat: 0, input: '', reveal: false, error: '' },
  clockStart: null,
  markMode: false,
  shakeRow: 0,
  toast: null,
  lastRevealRow: null,
  online: null,
  lobby: { code: '', error: '', busy: false },
  cipher: null,
  stats: loadStats(),
  settings: loadSettings(),
};

type Listener = (s: State) => void;
const listeners = new Set<Listener>();
let queued = false;

export function subscribe(fn: Listener): void {
  listeners.add(fn);
}

/** Batches renders to one per animation frame. */
export function emit(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    for (const fn of listeners) fn(state);
  });
}

export function activeBoard(): Board {
  return state.boards[state.active];
}

export function maxGuesses(b: Board): number {
  return b.extra ? 9 : 8;
}

/** Elapsed time on a board, including the running segment if it's the active clock. */
export function elapsed(i: 0 | 1): number {
  const b = state.boards[i];
  if (i === state.active && state.clockStart !== null) {
    return b.elapsedMs + (performance.now() - state.clockStart);
  }
  return b.elapsedMs;
}
