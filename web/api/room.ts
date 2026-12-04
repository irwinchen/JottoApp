// Online Jotto rooms.
//   GET  /api/room?code=ABCD&token=...   -> current view for that seat
//   POST /api/room  { action: create | join | lock | guess, ... }
//
// Both secret words live only here. The client never sees the word it has to
// find until the game is over, so nobody can read it from devtools.
// Each seat plays at its own pace (works live or async); fewer guesses wins.
import { getStore, StoreMissingError } from './_lib/store.js';
import { BASE_MAX_GUESSES, checkWord, duelWinner, scoreGuess, type Guess } from '../shared/rules.js';
import { isValidDictionaryWord } from '../shared/dictionary.js';
import type { RoomAction, RoomResponse, RoomStatus, RoomView } from '../shared/online.js';

const TTL_SECONDS = 60 * 60 * 24 * 14; // rooms last two weeks
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O
const CODE_RE = /^[A-HJ-NP-Z]{4}$/;
const WORD_RE = /^[A-Z]{5,6}$/;

const roomKey = (code: string) => `jotto:room:${code}`;
const listKey = (code: string, seat: 0 | 1) => `jotto:room:${code}:g${seat}`;

function json(body: RoomResponse, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

const fail = (error: string, status = 400) => json({ ok: false, error }, status);

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function cleanName(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? raw.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16) : '';
  return s || fallback;
}

type Room = Record<string, string>;

function seatFor(room: Room, token: string): 0 | 1 | null {
  if (token && room.t0 === token) return 0;
  if (token && room.t1 === token) return 1;
  return null;
}

async function loadGuesses(code: string): Promise<[Guess[], Guess[]]> {
  const store = getStore();
  const [a, b] = await Promise.all([store.lrange(listKey(code, 0)), store.lrange(listKey(code, 1))]);
  // Two fast submits can race past the limit; trim to the rules here.
  const parse = (rows: string[]) => {
    const out: Guess[] = [];
    for (const r of rows) {
      if (out.length >= BASE_MAX_GUESSES || out.some((g) => g.exact)) break;
      out.push((typeof r === 'string' ? JSON.parse(r) : r) as Guess);
    }
    return out;
  };
  return [parse(a), parse(b)];
}

function buildView(code: string, room: Room, seat: 0 | 1, guesses: [Guess[], Guess[]]): RoomView {
  const length = room.length === '6' ? 6 : 5;
  const locked: [boolean, boolean] = [Boolean(room.s1), Boolean(room.s0)]; // seat 0 locks s1, seat 1 locks s0
  const won: [boolean, boolean] = [guesses[0].some((g) => g.exact), guesses[1].some((g) => g.exact)];
  const finished: [boolean, boolean] = [
    won[0] || guesses[0].length >= BASE_MAX_GUESSES,
    won[1] || guesses[1].length >= BASE_MAX_GUESSES,
  ];
  let status: RoomStatus;
  if (!room.t1) status = 'waiting';
  else if (!locked[0] || !locked[1]) status = 'setup';
  else if (finished[0] && finished[1]) status = 'over';
  else status = 'playing';

  const winner =
    status === 'over'
      ? duelWinner({ won: won[0], guesses: guesses[0] }, { won: won[1], guesses: guesses[1] })
      : null;

  return {
    code,
    length,
    seat,
    status,
    names: [room.n0 ?? 'Player 1', room.n1 ?? 'Player 2'],
    locked,
    guesses,
    finished,
    won,
    winner,
    myWordForOpponent: room[`s${1 - seat}`] ?? null,
    secrets: status === 'over' ? [room.s0, room.s1] : null,
    maxGuesses: BASE_MAX_GUESSES,
  };
}

async function viewFor(code: string, token: string): Promise<Response> {
  const room = await getStore().hgetall(roomKey(code));
  if (!room || !room.created) return fail('Room not found', 404);
  const seat = seatFor(room, token);
  if (seat === null) return fail('Not a player in this room', 403);
  return json({ ok: true, view: buildView(code, room, seat, await loadGuesses(code)) });
}

async function create(body: Extract<RoomAction, { action: 'create' }>): Promise<Response> {
  const store = getStore();
  const length = body.length === 6 ? 6 : 5;
  const token = crypto.randomUUID();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    if (await store.hsetnx(roomKey(code), 'created', String(Date.now()))) {
      await store.hset(roomKey(code), { length: String(length), t0: token, n0: cleanName(body.name, 'Player 1') });
      await store.expire(roomKey(code), TTL_SECONDS);
      const room = (await store.hgetall(roomKey(code)))!;
      return json({ ok: true, token, view: buildView(code, room, 0, [[], []]) });
    }
  }
  return fail('Could not allocate a room, try again', 503);
}

async function join(body: Extract<RoomAction, { action: 'join' }>): Promise<Response> {
  const store = getStore();
  const code = String(body.code ?? '').toUpperCase();
  if (!CODE_RE.test(code)) return fail('Room codes are 4 letters');
  const room = await store.hgetall(roomKey(code));
  if (!room || !room.created) return fail('Room not found', 404);
  const token = crypto.randomUUID();
  if (!(await store.hsetnx(roomKey(code), 't1', token))) return fail('Room is full', 409);
  await store.hset(roomKey(code), { n1: cleanName(body.name, 'Player 2') });
  const fresh = (await store.hgetall(roomKey(code)))!;
  return json({ ok: true, token, view: buildView(code, fresh, 1, await loadGuesses(code)) });
}

async function lock(body: Extract<RoomAction, { action: 'lock' }>): Promise<Response> {
  const store = getStore();
  const code = String(body.code ?? '').toUpperCase();
  const room = CODE_RE.test(code) ? await store.hgetall(roomKey(code)) : null;
  if (!room || !room.created) return fail('Room not found', 404);
  const seat = seatFor(room, String(body.token ?? ''));
  if (seat === null) return fail('Not a player in this room', 403);
  const word = String(body.word ?? '').toUpperCase();
  const length = room.length === '6' ? 6 : 5;
  if (!WORD_RE.test(word) || word.length !== length) return fail(`Pick a ${length}-letter word`);
  if (!isValidDictionaryWord(word, length)) return fail('Not in word list');
  // Seat 0 sets the word seat 1 must find (s1) and vice versa. Locking is final.
  if (!(await store.hsetnx(roomKey(code), `s${1 - seat}`, word))) return fail('Word already locked', 409);
  return viewFor(code, String(body.token));
}

async function guess(body: Extract<RoomAction, { action: 'guess' }>): Promise<Response> {
  const store = getStore();
  const code = String(body.code ?? '').toUpperCase();
  const token = String(body.token ?? '');
  const room = CODE_RE.test(code) ? await store.hgetall(roomKey(code)) : null;
  if (!room || !room.created) return fail('Room not found', 404);
  const seat = seatFor(room, token);
  if (seat === null) return fail('Not a player in this room', 403);

  const guesses = await loadGuesses(code);
  const view = buildView(code, room, seat, guesses);
  if (view.status !== 'playing') return fail('Game is not in play', 409);
  if (view.finished[seat]) return fail('You have no guesses left', 409);

  const secret = room[`s${seat}`];
  const length = view.length;
  const word = String(body.word ?? '').toUpperCase();
  const verdict = WORD_RE.test(word) ? checkWord(word, length, secret) : 'length';
  if (verdict === 'length') return fail(`Enter ${length} letters`);
  if (verdict === 'unknown') return fail('Not in word list');

  const count = await store.rpush(listKey(code, seat), JSON.stringify(scoreGuess(word, secret)));
  if (count === 1) await store.expire(listKey(code, seat), TTL_SECONDS);
  return viewFor(code, token);
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const code = (url.searchParams.get('code') ?? '').toUpperCase();
  const token = url.searchParams.get('token') ?? '';
  if (!CODE_RE.test(code)) return fail('Room codes are 4 letters');
  try {
    return await viewFor(code, token);
  } catch (err) {
    return serverError(err);
  }
}

function serverError(err: unknown): Response {
  if (err instanceof StoreMissingError) return fail(err.message, 503);
  console.error('room error', err);
  return fail('Server error', 500);
}

export async function POST(request: Request): Promise<Response> {
  let body: RoomAction;
  try {
    body = (await request.json()) as RoomAction;
  } catch {
    return fail('Bad JSON');
  }
  try {
    switch (body?.action) {
      case 'create':
        return await create(body);
      case 'join':
        return await join(body);
      case 'lock':
        return await lock(body);
      case 'guess':
        return await guess(body);
      default:
        return fail('Unknown action');
    }
  } catch (err) {
    return serverError(err);
  }
}
