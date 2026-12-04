// CPU opponent. Keeps the list of words still consistent with every overlap
// it has seen, and guesses from the common-word pool when it can.
import {
  computeOverlap,
  getSecretPool,
  getValidWordsList,
  pickRandomSecret,
  type WordLength,
} from '../../shared/dictionary.js';

const OPENERS: Record<WordLength, string[]> = {
  5: ['CRANE', 'SLATE', 'STARE', 'TRACE', 'ROAST', 'SHORE', 'PLEAT'],
  6: ['PLANET', 'MASTER', 'STREAM', 'CASTLE', 'GARDEN', 'SILVER', 'BRIGHT'],
};

export class CpuSolver {
  private candidates: string[];
  private readonly common: Set<string>;
  private readonly valid: Set<string>;
  private moves = 0;

  constructor(private readonly length: WordLength) {
    this.candidates = getValidWordsList(length);
    this.valid = new Set(this.candidates);
    this.common = new Set(getSecretPool(length));
  }

  get remaining(): number {
    return this.candidates.length;
  }

  /** Narrows the candidate list after a scored guess. */
  learn(word: string, overlap: number): void {
    this.candidates = this.candidates.filter((w) => w !== word && computeOverlap(word, w) === overlap);
  }

  /** Adds the real secret if the player picked a word outside the dictionary. */
  include(secret: string): void {
    if (!this.valid.has(secret)) {
      this.valid.add(secret);
      this.candidates.push(secret);
    }
  }

  next(): string {
    this.moves += 1;
    if (this.moves === 1) {
      const openers = OPENERS[this.length].filter((w) => this.valid.has(w));
      if (openers.length) return openers[Math.floor(Math.random() * openers.length)];
    }
    if (this.candidates.length === 0) return pickRandomSecret(this.length);
    if (this.candidates.length === 1) return this.candidates[0];

    const common = this.candidates.filter((w) => this.common.has(w));
    const pool = common.length ? common : this.candidates;

    // Prefer words with more distinct letters: they split the pool better.
    let best = pool[0];
    let bestScore = -1;
    const samples = Math.min(24, pool.length);
    for (let i = 0; i < samples; i++) {
      const w = pool.length <= 24 ? pool[i] : pool[Math.floor(Math.random() * pool.length)];
      const score = new Set(w).size + Math.random() * 0.45;
      if (score > bestScore) {
        bestScore = score;
        best = w;
      }
    }
    return best;
  }
}
