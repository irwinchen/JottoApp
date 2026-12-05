import { describe, expect, it } from 'vitest';
import { cables, dailyPatchboard, fits, isWord, practicePatchboard, score, solve, wiring } from '../src/patchboard/engine.js';

describe('patchboard engine', () => {
  it('wires equal letters together and scores letters', () => {
    const g = wiring(['VERVE', 'DRIER', 'SLEEP']);
    expect(g[0]).toBe(g[3]); // V V
    expect(g[1]).toBe(g[4]); // E E
    expect(g[1]).not.toBe(g[2]);
    expect(fits(['VERVE', 'DRIER', 'SLEEP'], g)).toBe(true);
    expect(fits(['VERVE', 'DRIER', 'SLEPT'], g)).toBe(false);
    expect(score(['QUIZ'])).toBe(10 + 1 + 1 + 10);
    expect(cables(wiring(['AAAAB'])).length).toBe(3);
  });

  it('makes stable daily boards whose answers obey the wiring', () => {
    for (let n = 1; n <= 12; n++) {
      const p = dailyPatchboard(n);
      expect(dailyPatchboard(n)).toEqual(p);
      for (const rows of [p.example, p.best, p.par]) {
        expect(fits(rows, p.groups)).toBe(true);
        for (const w of rows) expect(isWord(w)).toBe(true);
      }
      expect(score(p.best)).toBe(p.bestScore);
      expect(p.parScore).toBeLessThan(p.bestScore);
      expect(p.parScore).toBeGreaterThanOrEqual(score(p.example));
      expect(solve(p.groups).count).toBe(p.answers);
    }
  });

  it('makes practice boards', () => {
    const p = practicePatchboard();
    expect(p.number).toBeNull();
    expect(p.answers).toBeGreaterThan(0);
  });
});
