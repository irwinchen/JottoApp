import { describe, expect, it } from 'vitest';
import { bfs, dailyRotor, isWord, matches, neighbors, practiceRotor, shortestPath } from '../src/rotor/engine.js';

describe('rotor engine', () => {
  it('links words that differ by one letter', () => {
    expect(neighbors('STORM')).toContain('STORK');
    expect(neighbors('STORM').every((w) => w !== 'STORM' && isWord(w))).toBe(true);
    for (const n of neighbors('STORM')) expect(matches(n, 'STORM')).toBe(4);
  });

  it('finds shortest paths of valid single-letter steps', () => {
    const p = shortestPath('STORM', 'STARK')!;
    expect(p[0]).toBe('STORM');
    expect(p[p.length - 1]).toBe('STARK');
    for (let i = 1; i < p.length; i++) expect(matches(p[i - 1], p[i])).toBe(4);
    expect(p.length - 1).toBe(bfs('STORM', 'common').get('STARK')!.d);
  });

  it('makes stable, solvable daily puzzles within the par range', () => {
    for (let n = 1; n <= 40; n++) {
      const pz = dailyRotor(n);
      expect(dailyRotor(n)).toEqual(pz);
      expect(pz.par).toBeGreaterThanOrEqual(4);
      expect(pz.par).toBeLessThanOrEqual(6);
      expect(5 - matches(pz.start, pz.target)).toBeGreaterThanOrEqual(4);
      expect(shortestPath(pz.start, pz.target, 'common')!.length - 1).toBe(pz.par);
      // any valid word may be used, so the true shortest can only be shorter
      expect(shortestPath(pz.start, pz.target, 'all')!.length - 1).toBeLessThanOrEqual(pz.par);
    }
  });

  it('makes practice puzzles', () => {
    const pz = practiceRotor();
    expect(pz.number).toBeNull();
    expect(shortestPath(pz.start, pz.target)).not.toBeNull();
  });
});
