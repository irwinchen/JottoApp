// Wire format for online rooms, shared by client and API.
import type { Guess } from './rules.js';

export type RoomStatus = 'waiting' | 'setup' | 'playing' | 'over';

export interface RoomView {
  code: string;
  length: 5 | 6;
  seat: 0 | 1;
  status: RoomStatus;
  names: [string, string];
  /** True once each seat has locked the word for the other seat. */
  locked: [boolean, boolean];
  /** guesses[i] are the guesses made by seat i. */
  guesses: [Guess[], Guess[]];
  finished: [boolean, boolean];
  won: [boolean, boolean];
  winner: 0 | 1 | 'tie' | null;
  /** The word this seat set for the opponent, if any. */
  myWordForOpponent: string | null;
  /** Only filled in once the game is over: secrets[i] is the word seat i had to find. */
  secrets: [string, string] | null;
  maxGuesses: number;
}

export type RoomAction =
  | { action: 'create'; length: 5 | 6; name?: string }
  | { action: 'join'; code: string; name?: string }
  | { action: 'lock'; code: string; token: string; word: string }
  | { action: 'guess'; code: string; token: string; word: string };

export interface RoomResponse {
  ok: boolean;
  error?: string;
  token?: string;
  view?: RoomView;
}
