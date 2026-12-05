// Opening screens: the object and how to play, for each game. Shown every
// time a game opens until the player makes their first move in it; after
// that, only through the ? button.
import { emit, state } from '../state/store.js';

export type GameId = 'solo' | 'cpu' | 'local' | 'online' | 'rotor' | 'patch';

const STORE_KEY = 'jotto.played.v1';

export interface Intro {
  title: string;
  kicker: string;
  /** The object of the game, in one line. */
  object: string;
  steps: string[];
  /** Optional worked example, as HTML. */
  example?: string;
  /** Show the steps as an example-solve carousel instead of a list. */
  carousel?: boolean;
}

const jottoExample = `<span class="mono">APPLE</span> vs <span class="mono">PAPER</span> → <strong>4</strong> letters shared (A, P, P, E)`;

export function intro(id: GameId, length: number): Intro {
  switch (id) {
    case 'solo':
      return {
        title: 'Solo Jotto',
        kicker: 'Against the clock',
        object: `Find the secret ${length}-letter word in 8 guesses or fewer.`,
        steps: [
          `Guess any real ${length}-letter word.`,
          'The dial tells you how many letters your guess shares with the secret. It never says which ones or where they go.',
          'Mark letters in or out on the keyboard as you work it out.',
          'Solve it fast to earn tokens.',
        ],
        example: jottoExample,
      };
    case 'cpu':
      return {
        title: 'Jotto vs CPU',
        kicker: 'Race the automaton',
        object: 'Crack the CPU’s secret word in fewer guesses than it takes to crack yours.',
        steps: [
          `Pick a secret ${length}-letter word for the CPU to find.`,
          'Then guess its word. Each guess gets a count of shared letters, but not which ones.',
          'Every time the CPU guesses, you’ll see it, and how close it’s getting.',
          'Fewest guesses wins.',
        ],
        example: jottoExample,
      };
    case 'local':
      return {
        title: 'Pass & play',
        kicker: 'Two players, one device',
        object: 'Find your opponent’s secret word in fewer guesses than they need to find yours.',
        steps: [
          `Each player secretly sets a ${length}-letter word, passing the device between turns.`,
          'Take turns guessing. Each guess gets a count of letters it shares with the secret.',
          'Fewest guesses wins. If the first player solves it, the second gets one last turn to tie.',
        ],
        example: jottoExample,
      };
    case 'online':
      return {
        title: 'Jotto online',
        kicker: 'Play a friend anywhere',
        object: 'Find your friend’s secret word in fewer guesses than they need to find yours.',
        steps: [
          'Start a room and send the link, or type in a friend’s room code.',
          `You each set a secret ${length}-letter word.`,
          'Guess at your own pace, live or later. Each guess gets a count of shared letters.',
          'Fewest guesses wins.',
        ],
        example: jottoExample,
      };
    case 'rotor':
      return {
        title: 'Rotor',
        kicker: 'Daily puzzle',
        object: 'Reach the hidden word in as few moves as you can.',
        steps: [
          'The rotors spell a real word. Tap a rotor, then type a letter to turn it.',
          'Every move changes one letter, and the result has to be a real word.',
          'The needle shows how many letters are in the right place.',
          'Par is the fewest moves. Make par for 2 tokens.',
        ],
        example: `<span class="mono">STORM</span> → <span class="mono">STORK</span> → <span class="mono">STARK</span> → …`,
      };
    case 'patch':
      return {
        title: 'Patchboard',
        kicker: 'Daily puzzle',
        object: 'Fill the board with three real words, and score as many points as you can.',
        steps: [
          'Squares joined by a cable hold the same letter. All other squares must be different.',
          'Type a letter and it fills every square on that cable.',
          'Letters score points. Common ones are worth 1, Q and Z are worth 10.',
          'Patch in as often as you like. Beat par, then chase the top score.',
        ],
        carousel: true,
      };
  }
}

function load(): GameId[] {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]') as GameId[];
  } catch {
    return [];
  }
}

export function hasPlayed(id: GameId): boolean {
  return load().includes(id);
}

/** Call on the player's first real move in a game. */
export function markPlayed(id: GameId): void {
  const seen = load();
  if (seen.includes(id)) return;
  seen.push(id);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(seen));
  } catch {
    /* private mode */
  }
}

/** Show the opening screen if this game hasn't been played yet. */
export function maybeIntro(id: GameId): void {
  if (hasPlayed(id)) return;
  state.intro = id;
  state.sheet = 'intro';
  emit();
}
