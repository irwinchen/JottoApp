// Patchboard engine: pure functions, no DOM.
// Three rows of five squares. Squares joined by a cable hold the same
// letter; squares in different groups hold different letters. Fill every
// row with a real word. Score = sum of letter values. Many answers work;
// the game is finding a better one.
import { getCleanSecretPool, getCleanValidList, getSecretPool, getValidWordsList } from '../../shared/dictionary.js';
import { dailyNumber, mulberry32 } from '../rotor/engine.js';

export { dailyNumber };

export const ROWS = 3;
export const COLS = 5;
export const CELLS = ROWS * COLS;

/** Classic word-game letter values. */
export const VALUES: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};

export interface Patchboard {
  number: number | null;
  /** Group id for each of the 15 squares (0-based, in reading order of first appearance). */
  groups: number[];
  /** One example answer (the generator's; never rude). */
  example: string[];
  /** The highest-scoring answer without rude words, and its score. Sets the gauge's full swing. */
  best: string[];
  bestScore: number;
  /** How many distinct answers exist. */
  answers: number;
  /** Best answer using everyday, non-rude words only, and its score. */
  par: string[];
  parScore: number;
}

export const valueOf = (l: string) => VALUES[l] ?? 0;

export function score(rows: string[]): number {
  let n = 0;
  for (const r of rows) for (const ch of r) n += valueOf(ch);
  return n;
}

/** Group ids from a set of words: equal letters share a group. */
export function wiring(rows: string[]): number[] {
  const ids = new Map<string, number>();
  const out: number[] = [];
  for (const r of rows) {
    for (const ch of r) {
      if (!ids.has(ch)) ids.set(ch, ids.size);
      out.push(ids.get(ch)!);
    }
  }
  return out;
}

/** Cables to draw: each multi-square group as a chain in reading order. */
export function cables(groups: number[]): Array<{ group: number; from: number; to: number }> {
  const members = new Map<number, number[]>();
  groups.forEach((g, i) => members.set(g, [...(members.get(g) ?? []), i]));
  const out: Array<{ group: number; from: number; to: number }> = [];
  for (const [g, cells] of members) for (let k = 1; k < cells.length; k++) out.push({ group: g, from: cells[k - 1], to: cells[k] });
  return out;
}

/** Groups that span more than one square. */
export function wiredGroups(groups: number[]): number[] {
  const counts = new Map<number, number>();
  for (const g of groups) counts.set(g, (counts.get(g) ?? 0) + 1);
  return [...counts].filter(([, n]) => n > 1).map(([g]) => g);
}

let clean: string[] | null = null;
/** Every valid word except rude ones: what the game's top answer may use. */
export function cleanWords(): string[] {
  clean ??= getCleanValidList(COLS);
  return clean;
}

let validSet: Set<string> | null = null;
/** Players may patch in any valid word, rude ones included. */
export function isWord(w: string): boolean {
  validSet ??= new Set([...getValidWordsList(COLS), ...getSecretPool(COLS)]);
  return validSet.has(w);
}

/** Does this set of rows obey the wiring exactly? */
export function fits(rows: string[], groups: number[]): boolean {
  const flat = rows.join('');
  if (flat.length !== CELLS) return false;
  const letterOf = new Map<number, string>();
  const groupOf = new Map<string, number>();
  for (let i = 0; i < CELLS; i++) {
    const g = groups[i];
    const l = flat[i];
    if (letterOf.has(g) && letterOf.get(g) !== l) return false;
    if (groupOf.has(l) && groupOf.get(l) !== g) return false;
    letterOf.set(g, l);
    groupOf.set(l, g);
  }
  return true;
}

// ---------- solving ----------

/** Words whose own letter pattern matches one row of the wiring. */
function rowCandidates(words: string[], groups: number[], row: number): string[] {
  const g = groups.slice(row * COLS, row * COLS + COLS);
  return words.filter((w) => {
    for (let i = 0; i < COLS; i++) {
      for (let j = i + 1; j < COLS; j++) {
        if ((g[i] === g[j]) !== (w[i] === w[j])) return false;
      }
    }
    return true;
  });
}

/** Every answer, via rows filtered by pattern then indexed by linked squares. Defaults to non-rude words. */
export function solve(
  groups: number[],
  words: string[] = cleanWords(),
  limit = 50_000,
): { count: number; best: string[]; bestScore: number } {
  const cand = [0, 1, 2].map((r) => rowCandidates(words, groups, r));
  // Squares in row r whose group already appeared in an earlier row.
  const linked = [0, 1, 2].map((r) => {
    const earlier = new Set(groups.slice(0, r * COLS));
    return [...Array(COLS).keys()].filter((i) => earlier.has(groups[r * COLS + i]));
  });
  const index = [1, 2].map((r) => {
    const m = new Map<string, string[]>();
    for (const w of cand[r]) {
      const key = linked[r].map((i) => w[i]).join('');
      const list = m.get(key);
      if (list) list.push(w);
      else m.set(key, [w]);
    }
    return m;
  });
  const keyFor = (r: number, letters: Map<number, string>) => linked[r].map((i) => letters.get(groups[r * COLS + i])).join('');

  let count = 0;
  let best: string[] = [];
  let bestScore = -1;
  const letters = new Map<number, string>();
  const used = new Map<string, number>();

  const place = (r: number, w: string): number[] | null => {
    const added: number[] = [];
    for (let i = 0; i < COLS; i++) {
      const g = groups[r * COLS + i];
      const l = w[i];
      if (letters.has(g)) continue;
      if (used.has(l)) {
        for (const a of added) {
          used.delete(letters.get(a)!);
          letters.delete(a);
        }
        return null;
      }
      letters.set(g, l);
      used.set(l, g);
      added.push(g);
    }
    return added;
  };
  const unplace = (added: number[]) => {
    for (const a of added) {
      used.delete(letters.get(a)!);
      letters.delete(a);
    }
  };

  const rows: string[] = [];
  const walk = (r: number) => {
    if (count >= limit) return;
    const pool = r === 0 ? cand[0] : (index[r - 1].get(keyFor(r, letters)) ?? []);
    for (const w of pool) {
      const added = place(r, w);
      if (!added) continue;
      rows[r] = w;
      if (r === ROWS - 1) {
        count++;
        const sc = score(rows);
        if (sc > bestScore) {
          bestScore = sc;
          best = [...rows];
        }
      } else {
        walk(r + 1);
      }
      unplace(added);
      if (count >= limit) return;
    }
  };
  walk(0);
  return { count, best, bestScore };
}

// ---------- puzzles ----------

function acceptable(groups: number[]): boolean {
  const wired = wiredGroups(groups);
  if (wired.length < 3 || wired.length > 6) return false;
  // At least two cables into row 2 from row 1, and into row 3 from rows 1-2,
  // so the board feels joined up (and solving stays quick).
  for (const r of [1, 2]) {
    const earlier = new Set(groups.slice(0, r * COLS));
    const n = groups.slice(r * COLS, r * COLS + COLS).filter((g) => earlier.has(g)).length;
    if (n < 2 || n > 3) return false;
  }
  return true;
}

// Patchboard No. 1 and No. 2 went out before rude words were taken out of
// the pool. Keep their wiring so saved boards still line up; par and the top
// answer are recomputed over clean words.
const RELEASED: Record<number, string[]> = {
  1: ['VERVE', 'DRIER', 'SLEEP'],
  2: ['RALLY', 'CANAL', 'PORNY'],
};

function build(number: number | null, groups: number[], example: string[], pool: string[]): Patchboard {
  const s = solve(groups);
  const p = solve(groups, pool);
  return { number, groups, example, best: s.best, bestScore: s.bestScore, answers: s.count, par: p.best, parScore: p.bestScore };
}

function generate(rng: () => number, number: number | null): Patchboard {
  const pool = getCleanSecretPool(COLS);
  const fixed = number !== null ? RELEASED[number] : undefined;
  if (fixed) {
    const groups = wiring(fixed);
    // The original example could be rude (No. 2's was); show par instead.
    return build(number, groups, solve(groups, pool).best, pool);
  }
  const pick = () => pool[Math.floor(rng() * pool.length)];
  for (let attempt = 0; attempt < 4000; attempt++) {
    const rows = [pick(), pick(), pick()];
    if (new Set(rows).size < 3) continue;
    const groups = wiring(rows);
    if (!acceptable(groups)) continue;
    const s = solve(groups);
    // Open-ended, but not wide open.
    if (s.count < 6 || s.count > 4000) continue;
    const p = solve(groups, pool);
    if (p.bestScore >= s.bestScore) continue; // obscure words should be worth hunting for
    return { number, groups, example: rows, best: s.best, bestScore: s.bestScore, answers: s.count, par: p.best, parScore: p.bestScore };
  }
  const rows = ['VERVE', 'DRIER', 'SLEEP'];
  return build(number, wiring(rows), rows, pool);
}

const cache = new Map<number, Patchboard>();

export function dailyPatchboard(n: number): Patchboard {
  if (!cache.has(n)) cache.set(n, generate(mulberry32(n * 7919 + 11), n));
  return cache.get(n)!;
}

export function practicePatchboard(): Patchboard {
  return generate(mulberry32(Math.floor(Math.random() * 2 ** 31)), null);
}
