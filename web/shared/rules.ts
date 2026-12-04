// Game rules shared by the browser and the online API.
import { computeOverlap, isValidDictionaryWord, type GuessEntry, type WordLength } from './dictionary.js';

export const BASE_MAX_GUESSES = 8;
export const EXTRA_GUESS_LIMIT = 9;

export type Verdict = 'ok' | 'length' | 'unknown';

export interface Guess extends GuessEntry {
  word: string;
  overlap: number;
  exact: boolean;
}

/** Validates a guess. The secret itself always counts as a valid word. */
export function checkWord(word: string, length: WordLength, secret?: string): Verdict {
  const w = word.toUpperCase();
  if (w.length !== length) return 'length';
  if (secret && w === secret) return 'ok';
  return isValidDictionaryWord(w, length) ? 'ok' : 'unknown';
}

export function scoreGuess(word: string, secret: string): Guess {
  const w = word.toUpperCase();
  return { word: w, overlap: computeOverlap(w, secret), exact: w === secret };
}

export function bestOverlap(guesses: Guess[]): number {
  return guesses.reduce((m, g) => Math.max(m, g.overlap), 0);
}

export interface SideResult {
  won: boolean;
  guesses: Guess[];
  elapsedMs?: number;
}

/**
 * Picks a duel winner: a solver beats a non-solver; between two solvers, fewer
 * guesses wins, then less time (if both times are known). Between two
 * non-solvers, the higher best overlap wins.
 */
export function duelWinner(a: SideResult, b: SideResult): 0 | 1 | 'tie' {
  if (a.won !== b.won) return a.won ? 0 : 1;
  if (a.won && b.won) {
    if (a.guesses.length !== b.guesses.length) return a.guesses.length < b.guesses.length ? 0 : 1;
    if (a.elapsedMs != null && b.elapsedMs != null && a.elapsedMs !== b.elapsedMs) {
      return a.elapsedMs < b.elapsedMs ? 0 : 1;
    }
    return 'tie';
  }
  const ba = bestOverlap(a.guesses);
  const bb = bestOverlap(b.guesses);
  if (ba === bb) return 'tie';
  return ba > bb ? 0 : 1;
}

/** Solo score and token reward, kept from the original game. */
export function soloReward(guessCount: number, elapsedMs: number, length: WordLength) {
  const seconds = elapsedMs / 1000;
  const score =
    500 +
    Math.max(0, 9 - guessCount) * 120 +
    Math.max(0, Math.round((150 - seconds) * 4)) +
    (length === 6 ? 150 : 0);
  const reasons: string[] = [];
  let tokens: number;
  if (seconds <= 45) {
    tokens = 3;
    reasons.push('Under 45 seconds +3');
  } else if (seconds <= 90) {
    tokens = 2;
    reasons.push('Under 90 seconds +2');
  } else {
    tokens = 1;
    reasons.push('Solved +1');
  }
  if (guessCount <= 5) {
    tokens += 1;
    reasons.push('5 guesses or fewer +1');
  }
  return { score, tokens, reasons };
}

/** Checks which earlier guesses a candidate word contradicts (1-based row numbers). */
export function conflictsWith(candidate: string, history: Guess[]): number[] {
  const out: number[] = [];
  history.forEach((g, i) => {
    if (computeOverlap(g.word, candidate) !== g.overlap) out.push(i + 1);
  });
  return out;
}
