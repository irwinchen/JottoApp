// Intercept engine: pure functions, no DOM. A puzzle is a phrase enciphered
// with a simple letter substitution. Like the Enigma (thanks to its
// reflector), no letter ever enciphers to itself.
import { PHRASES } from './phrases.js';

/** Puzzle No. 1 is December 4, 2026 (local date), the day Intercept launched. */
const EPOCH_UTC = Date.UTC(2026, 11, 4);
/** Bump if PHRASES changes, so the daily order reshuffles predictably. */
const PHRASE_SET_VERSION = 1;
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface Puzzle {
  /** Daily number, or null for a practice puzzle. */
  number: number | null;
  plain: string;
  cipher: string;
  /** cipher letter -> plain letter */
  decode: Record<string, string>;
  /** Cipher letters revealed for free at the start. */
  given: string[];
  /** Distinct cipher letters in the message. */
  letters: string[];
}

/** Small deterministic PRNG so every player gets the same daily puzzle. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Days since the epoch in the player's local calendar, starting at 1. */
export function dailyNumber(now: Date = new Date()): number {
  const local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(1, Math.floor((local - EPOCH_UTC) / 86_400_000) + 1);
}

const letterCount = (s: string) => s.replace(/[^A-Z]/g, '').length;
const usable = PHRASES.map((p) => p.toUpperCase()).filter((p) => letterCount(p) >= 18);
const dailyOrder = shuffle(usable, mulberry32(20261205 + PHRASE_SET_VERSION));

/** A random substitution where no letter maps to itself (a derangement). */
export function makeKey(rng: () => number): Record<string, string> {
  const letters = ALPHA.split('');
  for (;;) {
    const perm = shuffle(letters, rng);
    if (perm.every((c, i) => c !== letters[i])) {
      return Object.fromEntries(letters.map((p, i) => [p, perm[i]]));
    }
  }
}

function build(plain: string, number: number | null, rng: () => number): Puzzle {
  const key = makeKey(rng); // plain -> cipher
  const cipher = plain.replace(/[A-Z]/g, (c) => key[c]);
  const decode: Record<string, string> = {};
  for (const [p, c] of Object.entries(key)) decode[c] = p;
  const letters = [...new Set(cipher.replace(/[^A-Z]/g, ''))];
  // Give away one letter to get started: one that appears at least twice,
  // but not the most frequent (that would give too much away).
  const counts = letters
    .map((c) => ({ c, n: cipher.split(c).length - 1 }))
    .sort((a, b) => b.n - a.n);
  const pool = counts.slice(1).filter((x) => x.n >= 2);
  const pick = pool.length ? pool[Math.floor(rng() * pool.length)].c : counts[counts.length - 1].c;
  return { number, plain, cipher, decode, given: [pick], letters };
}

export function dailyPuzzle(number: number): Puzzle {
  const plain = dailyOrder[(number - 1) % dailyOrder.length];
  return build(plain, number, mulberry32(number * 7919 + 17));
}

export function practicePuzzle(avoid?: string): Puzzle {
  const rng = mulberry32(Math.floor(Math.random() * 2 ** 31));
  let plain = usable[Math.floor(rng() * usable.length)];
  if (plain === avoid && usable.length > 1) plain = usable[(usable.indexOf(plain) + 1) % usable.length];
  return build(plain, null, rng);
}

/** How many distinct cipher letters are decoded correctly. Never says which. */
export function countCorrect(p: Puzzle, assign: Record<string, string>): { correct: number; total: number } {
  let correct = 0;
  for (const c of p.letters) if (assign[c] === p.decode[c]) correct++;
  return { correct, total: p.letters.length };
}

export function isSolved(p: Puzzle, assign: Record<string, string>): boolean {
  return p.letters.every((c) => assign[c] === p.decode[c]);
}

/** How often each cipher letter appears: the classic codebreaker's aid. */
export function frequency(p: Puzzle): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ch of p.cipher) if (/[A-Z]/.test(ch)) out[ch] = (out[ch] ?? 0) + 1;
  return out;
}
