// Rotor engine: pure functions, no DOM.
// Words are nodes; two words are neighbors if they differ in exactly one
// letter. A puzzle is a start word and a hidden target a few moves apart.
import { getCleanSecretPool, getCleanValidList, getValidWordsList } from '../../shared/dictionary.js';

export const LENGTH = 5;
/** Rotor No. 1 is December 4, 2026 (local date). */
const EPOCH_UTC = Date.UTC(2026, 11, 4);
const MIN_PAR = 4;
const MAX_PAR = 6;

export interface RotorPuzzle {
  /** Daily number, or null for practice. */
  number: number | null;
  start: string;
  target: string;
  /** Fewest moves from start to target. */
  par: number;
}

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

export function dailyNumber(now: Date = new Date()): number {
  const local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(1, Math.floor((local - EPOCH_UTC) / 86_400_000) + 1);
}

// ---------- the word graph ----------
// Three graphs: "all" (every valid word, what players may use, rude ones
// included), "clean" (every valid word except rude ones, for routes the game
// shows) and "common" (familiar, non-rude words, used to pick puzzles and set
// par so par is humanly reachable).

export type Kind = 'all' | 'clean' | 'common';

const WORDS: Record<Kind, () => string[]> = {
  all: () => getValidWordsList(LENGTH),
  clean: () => getCleanValidList(LENGTH),
  common: () => getCleanSecretPool(LENGTH),
};
const graphs = new Map<Kind, { words: Set<string>; buckets: Map<string, string[]> }>();

function graph(kind: Kind) {
  const g = graphs.get(kind);
  if (g) return g;
  const words = new Set(WORDS[kind]());
  const buckets = new Map<string, string[]>();
  for (const w of words) {
    for (let i = 0; i < LENGTH; i++) {
      const key = `${w.slice(0, i)}_${w.slice(i + 1)}`;
      const list = buckets.get(key);
      if (list) list.push(w);
      else buckets.set(key, [w]);
    }
  }
  const built = { words, buckets };
  graphs.set(kind, built);
  return built;
}

export function isWord(w: string): boolean {
  return graph('all').words.has(w.toUpperCase()) || graph('common').words.has(w.toUpperCase());
}

/** Every word one letter away. */
export function neighbors(w: string, kind: Kind = 'all'): string[] {
  const { buckets } = graph(kind);
  const out: string[] = [];
  for (let i = 0; i < LENGTH; i++) {
    for (const n of buckets.get(`${w.slice(0, i)}_${w.slice(i + 1)}`) ?? []) if (n !== w) out.push(n);
  }
  return out;
}

/** Breadth-first search: distance and predecessor for every reachable word. */
export function bfs(start: string, kind: Kind = 'all'): Map<string, { d: number; prev: string | null }> {
  const seen = new Map<string, { d: number; prev: string | null }>([[start, { d: 0, prev: null }]]);
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const w = queue[qi];
    const d = seen.get(w)!.d;
    for (const n of neighbors(w, kind)) {
      if (!seen.has(n)) {
        seen.set(n, { d: d + 1, prev: w });
        queue.push(n);
      }
    }
  }
  return seen;
}

/**
 * Shortest route; prefers common words, falls back to any non-rude word.
 * `from` may be a word outside the graph (a rude word the player moved to):
 * the route then steps from it to its closest neighbor inside the graph.
 */
export function shortestPath(from: string, to: string, kind?: Kind): string[] | null {
  for (const k of kind ? [kind] : (['common', 'clean'] as Kind[])) {
    const tree = bfs(to, k); // search from the target so we can walk forward from `from`
    let first = from;
    if (!tree.has(from)) {
      if (from === to) continue;
      let bestD = Infinity;
      for (const n of neighbors(from, 'all')) {
        const d = tree.get(n)?.d;
        if (d !== undefined && d < bestD) {
          bestD = d;
          first = n;
        }
      }
      if (bestD === Infinity) continue;
    }
    const path = first === from ? [from] : [from, first];
    let cur = first;
    while (cur !== to) {
      cur = tree.get(cur)!.prev!;
      path.push(cur);
    }
    return path;
  }
  return null;
}

export function matches(word: string, target: string): number {
  let n = 0;
  for (let i = 0; i < LENGTH; i++) if (word[i] === target[i]) n++;
  return n;
}

const hamming = (a: string, b: string) => LENGTH - matches(a, b);

// ---------- puzzles ----------

// Rotor No. 1 and No. 2 went out before rude words were taken out of the
// pool. Keep their start and target so saved games and share text still
// match; par is recomputed over clean words.
const RELEASED: Record<number, [string, string]> = {
  1: ['HOLLY', 'FAIRY'],
  2: ['PALER', 'LIVES'],
};

function generate(rng: () => number, number: number | null): RotorPuzzle {
  const fixed = number !== null ? RELEASED[number] : undefined;
  if (fixed) {
    const [start, target] = fixed;
    return { number, start, target, par: bfs(start, 'common').get(target)!.d };
  }
  const pool = getCleanSecretPool(LENGTH);
  for (let attempt = 0; attempt < 200; attempt++) {
    const start = pool[Math.floor(rng() * pool.length)];
    const tree = bfs(start, 'common'); // par counts familiar words only
    const candidates = pool.filter((w) => {
      const d = tree.get(w)?.d;
      return d !== undefined && d >= MIN_PAR && d <= MAX_PAR && hamming(start, w) >= 4;
    });
    if (candidates.length) {
      const target = candidates[Math.floor(rng() * candidates.length)];
      return { number, start, target, par: tree.get(target)!.d };
    }
  }
  // Practically unreachable; a known-good fallback.
  return { number, start: 'GRANT', target: 'BLACK', par: 5 };
}

const cache = new Map<number, RotorPuzzle>();

export function dailyRotor(n: number): RotorPuzzle {
  if (!cache.has(n)) cache.set(n, generate(mulberry32(n * 104729 + 3), n));
  return cache.get(n)!;
}

export function practiceRotor(): RotorPuzzle {
  return generate(mulberry32(Math.floor(Math.random() * 2 ** 31)), null);
}
