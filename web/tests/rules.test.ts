import { describe, expect, it, beforeEach } from 'vitest';
import { computeOverlap, getSecretPool } from '../shared/dictionary.js';
import { checkWord, conflictsWith, duelWinner, scoreGuess } from '../shared/rules.js';
import { CpuSolver } from '../src/core/solver.js';
import { GET, POST } from '../api/room.js';
import { resetMemoryStore } from '../api/_lib/store.js';
import type { RoomResponse } from '../shared/online.js';

describe('overlap', () => {
  it('counts shared letters including repeats', () => {
    expect(computeOverlap('PAPER', 'APPLE')).toBe(4);
    expect(computeOverlap('CRANE', 'CRANE')).toBe(5);
    expect(computeOverlap('XYLYL', 'ABCDE')).toBe(0);
    expect(computeOverlap('EERIE', 'THREE')).toBe(3);
  });
});

describe('rules', () => {
  it('validates words', () => {
    expect(checkWord('CRANE', 5)).toBe('ok');
    expect(checkWord('CRAN', 5)).toBe('length');
    expect(checkWord('QQQQQ', 5)).toBe('unknown');
    expect(checkWord('QQQQQ', 5, 'QQQQQ')).toBe('ok');
  });
  it('picks duel winners', () => {
    const g = (w: string, s: string) => scoreGuess(w, s);
    expect(duelWinner({ won: true, guesses: [g('A', 'A')] }, { won: false, guesses: [] })).toBe(0);
    expect(
      duelWinner({ won: true, guesses: [g('X', 'Y'), g('Y', 'Y')] }, { won: true, guesses: [g('Y', 'Y')] }),
    ).toBe(1);
    expect(duelWinner({ won: false, guesses: [] }, { won: false, guesses: [] })).toBe('tie');
  });
  it('finds conflicts', () => {
    const history = [scoreGuess('CRANE', 'APPLE')];
    expect(conflictsWith('APPLE', history)).toEqual([]);
    expect(conflictsWith('CRANE', history)).toEqual([1]);
  });
});

describe('cpu solver', () => {
  it('solves common words within the guess limit most of the time', () => {
    const pool = getSecretPool(5);
    let solved = 0;
    const trials = 60;
    for (let t = 0; t < trials; t++) {
      const secret = pool[(t * 37) % pool.length];
      const cpu = new CpuSolver(5);
      for (let i = 0; i < 8; i++) {
        const w = cpu.next();
        const o = computeOverlap(w, secret);
        if (w === secret) {
          solved++;
          break;
        }
        cpu.learn(w, o);
      }
    }
    // Jotto is hard; the original CPU wasn't a perfect solver either.
    expect(solved / trials).toBeGreaterThan(0.2);
  });
});

async function post(body: unknown): Promise<RoomResponse> {
  const res = await POST(new Request('http://x/api/room', { method: 'POST', body: JSON.stringify(body) }));
  return res.json() as Promise<RoomResponse>;
}

describe('online room api', () => {
  beforeEach(() => resetMemoryStore());

  it('runs a full game and keeps secrets hidden until the end', async () => {
    const a = await post({ action: 'create', length: 5, name: 'Irwin' });
    expect(a.ok).toBe(true);
    const code = a.view!.code;
    expect(a.view!.status).toBe('waiting');

    const b = await post({ action: 'join', code, name: 'Kai' });
    expect(b.view!.status).toBe('setup');
    expect((await post({ action: 'join', code })).error).toBe('Room is full');

    expect((await post({ action: 'lock', code, token: a.token, word: 'QQQQQ' })).error).toBe('Not in word list');
    await post({ action: 'lock', code, token: a.token, word: 'APPLE' }); // Kai must find APPLE
    const locked = await post({ action: 'lock', code, token: b.token, word: 'CRANE' }); // Irwin must find CRANE
    expect(locked.view!.status).toBe('playing');
    expect(locked.view!.secrets).toBeNull();
    expect(locked.view!.myWordForOpponent).toBe('CRANE');

    const g1 = await post({ action: 'guess', code, token: a.token, word: 'TRACE' });
    expect(g1.view!.guesses[0][0]).toEqual({ word: 'TRACE', overlap: 4, exact: false });
    await post({ action: 'guess', code, token: a.token, word: 'CRANE' });
    const afterWin = await post({ action: 'guess', code, token: a.token, word: 'SLATE' });
    expect(afterWin.error).toBe('You have no guesses left');

    await post({ action: 'guess', code, token: b.token, word: 'APPLE' });
    const res = await GET(new Request(`http://x/api/room?code=${code}&token=${a.token}`));
    const final = (await res.json()) as RoomResponse;
    expect(final.view!.status).toBe('over');
    expect(final.view!.winner).toBe(1); // Kai solved in 1, Irwin in 2
    expect(final.view!.secrets).toEqual(['CRANE', 'APPLE']);
  });

  it('rejects strangers', async () => {
    const a = await post({ action: 'create', length: 6 });
    const res = await GET(new Request(`http://x/api/room?code=${a.view!.code}&token=nope`));
    expect(res.status).toBe(403);
  });
});

import { toRecord } from '../api/_lib/store.js';

describe('redis hgetall parsing', () => {
  it('handles the flat list Upstash returns without deserialization', () => {
    expect(toRecord(['created', '1', 'length', '6', 'n0', 'Irwin'])).toEqual({ created: '1', length: '6', n0: 'Irwin' });
    expect(toRecord([])).toBeNull();
    expect(toRecord(null)).toBeNull();
    expect(toRecord({ a: 'b' })).toEqual({ a: 'b' });
  });
});

import { getSecretPool as pool, getValidWordsList, isValidDictionaryWord } from '../shared/dictionary.js';

describe('rude words', () => {
  it('are valid guesses, possible secrets, and in the CPU word list', () => {
    expect(isValidDictionaryWord('PENIS', 5)).toBe(true);
    expect(isValidDictionaryWord('VAGINA', 6)).toBe(true);
    expect(checkWord('PENIS', 5)).toBe('ok');
    expect(pool(5)).toContain('PENIS');
    expect(pool(6)).toContain('VAGINA');
    expect(getValidWordsList(5)).toContain('PENIS');
    expect(new Set(pool(5)).size).toBe(pool(5).length); // no duplicates
  });
});
