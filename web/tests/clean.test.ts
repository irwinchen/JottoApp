import { describe, expect, it } from 'vitest';
import { isRude, isValidDictionaryWord } from '../shared/dictionary.js';
import { dailyRotor, isWord as rotorIsWord, practiceRotor, shortestPath } from '../src/rotor/engine.js';
import { dailyPatchboard, isWord as patchIsWord, practicePatchboard, wiring } from '../src/patchboard/engine.js';

const clean = (words: string[]) => words.every((w) => !isRude(w));

describe('daily puzzles never pick or show rude words', () => {
  it('knows what counts as rude', () => {
    for (const w of ['QUEEF', 'PORNY', 'FECKS', 'SQUAW']) expect(isRude(w)).toBe(true);
    for (const w of ['CRANE', 'FAIRY', 'VERVE']) expect(isRude(w)).toBe(false);
    // Jotto still accepts them.
    expect(isValidDictionaryWord('QUEEF', 5)).toBe(true);
  });

  it('Rotor: start, target and every route shown are clean', () => {
    for (let n = 1; n <= 120; n++) {
      const pz = dailyRotor(n);
      const route = shortestPath(pz.start, pz.target)!;
      expect(clean([pz.start, pz.target, ...route])).toBe(true);
      expect(route.length - 1).toBe(pz.par);
    }
    const pz = practiceRotor();
    expect(clean([pz.start, pz.target, ...shortestPath(pz.start, pz.target)!])).toBe(true);
  });

  it('Rotor: players may still move onto a rude word, and the route out of it is clean', () => {
    expect(rotorIsWord('BOOBS')).toBe(true);
    const route = shortestPath('BOOBS', 'CRANE')!;
    expect(route[0]).toBe('BOOBS');
    expect(route[route.length - 1]).toBe('CRANE');
    expect(clean(route.slice(1))).toBe(true);
  });

  it('Patchboard: example, par and top answer are clean', () => {
    for (let n = 1; n <= 60; n++) {
      const p = dailyPatchboard(n);
      expect(clean([...p.example, ...p.par, ...p.best])).toBe(true);
      expect(p.bestScore).toBeGreaterThanOrEqual(p.parScore);
    }
    const p = practicePatchboard();
    expect(clean([...p.example, ...p.par, ...p.best])).toBe(true);
    expect(patchIsWord('QUEEF')).toBe(true);
  });
});

describe('released puzzles keep their layout', () => {
  it('Rotor No. 1 and No. 2 keep start and target', () => {
    expect(dailyRotor(1)).toMatchObject({ start: 'HOLLY', target: 'FAIRY', par: 5 });
    expect(dailyRotor(2)).toMatchObject({ start: 'PALER', target: 'LIVES', par: 6 });
  });

  it('Patchboard No. 1 and No. 2 keep their wiring', () => {
    expect(dailyPatchboard(1).groups).toEqual(wiring(['VERVE', 'DRIER', 'SLEEP']));
    expect(dailyPatchboard(2).groups).toEqual(wiring(['RALLY', 'CANAL', 'PORNY']));
    expect(dailyPatchboard(1).par).not.toContain('QUEEF');
  });
});
