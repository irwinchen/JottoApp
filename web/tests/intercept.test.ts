import { describe, expect, it } from 'vitest';
import {
  countCorrect,
  dailyNumber,
  dailyPuzzle,
  frequency,
  isSolved,
  makeKey,
  mulberry32,
  practicePuzzle,
} from '../src/intercept/engine.js';

describe('intercept engine', () => {
  it('numbers days from Dec 4, 2026 (launch day)', () => {
    expect(dailyNumber(new Date(2026, 11, 4, 23, 30))).toBe(1);
    expect(dailyNumber(new Date(2026, 11, 5, 0, 1))).toBe(2);
    expect(dailyNumber(new Date(2026, 11, 5, 23, 59))).toBe(2);
    expect(dailyNumber(new Date(2027, 0, 1))).toBe(29);
  });

  it('never enciphers a letter to itself', () => {
    for (let s = 0; s < 200; s++) {
      const key = makeKey(mulberry32(s));
      for (const [p, c] of Object.entries(key)) expect(c).not.toBe(p);
      expect(new Set(Object.values(key)).size).toBe(26);
    }
  });

  it('gives everyone the same daily puzzle', () => {
    expect(dailyPuzzle(12)).toEqual(dailyPuzzle(12));
    expect(dailyPuzzle(12).plain).not.toBe(dailyPuzzle(13).plain);
  });

  it('keeps spaces and punctuation and decodes back to the phrase', () => {
    for (let n = 1; n <= 120; n++) {
      const p = dailyPuzzle(n);
      expect(p.cipher.replace(/[A-Z]/g, '#')).toBe(p.plain.replace(/[A-Z]/g, '#'));
      expect(p.cipher.replace(/[A-Z]/g, (c) => p.decode[c])).toBe(p.plain);
      for (let i = 0; i < p.plain.length; i++) {
        if (/[A-Z]/.test(p.plain[i])) expect(p.cipher[i]).not.toBe(p.plain[i]);
      }
      expect(p.given).toHaveLength(1);
      expect(p.letters).toContain(p.given[0]);
    }
  });

  it('counts correct letters without revealing which', () => {
    const p = practicePuzzle();
    const empty = countCorrect(p, {});
    expect(empty.correct).toBe(0);
    expect(empty.total).toBe(p.letters.length);
    const full = Object.fromEntries(p.letters.map((c) => [c, p.decode[c]]));
    expect(isSolved(p, full)).toBe(true);
    expect(countCorrect(p, full).correct).toBe(p.letters.length);
    const freq = frequency(p);
    expect(Object.values(freq).reduce((a, b) => a + b, 0)).toBe(p.cipher.replace(/[^A-Z]/g, '').length);
  });
});
