// Stats and settings in localStorage, with an in-memory fallback for
// private-mode browsers that throw on access.

export type ThemeName = 'workshop' | 'modern';
export type Appearance = 'auto' | 'light' | 'dark';

export interface Stats {
  tokens: number;
  soloGames: number;
  soloWins: number;
  streak: number;
  bestStreak: number;
  bestScore: number;
  fastestMs: number | null;
  cpuWins: number;
  cpuGames: number;
}

export interface Settings {
  theme: ThemeName;
  appearance: Appearance;
  sound: boolean;
  music: boolean;
  name: string;
}

export interface OnlineSession {
  code: string;
  token: string;
  seat: 0 | 1;
}

const DEFAULT_STATS: Stats = {
  tokens: 2,
  soloGames: 0,
  soloWins: 0,
  streak: 0,
  bestStreak: 0,
  bestScore: 0,
  fastestMs: null,
  cpuWins: 0,
  cpuGames: 0,
};

const DEFAULT_SETTINGS: Settings = {
  theme: 'workshop',
  appearance: 'auto',
  sound: true,
  music: false,
  name: '',
};

const memory = new Map<string, string>();

function read<T>(key: string): Partial<T> | null {
  try {
    const raw = localStorage.getItem(key) ?? memory.get(key);
    return raw ? (JSON.parse(raw) as Partial<T>) : null;
  } catch {
    const raw = memory.get(key);
    return raw ? (JSON.parse(raw) as Partial<T>) : null;
  }
}

function write(key: string, value: unknown): void {
  const raw = JSON.stringify(value);
  memory.set(key, raw);
  try {
    localStorage.setItem(key, raw);
  } catch {
    /* storage blocked: keep the in-memory copy */
  }
}

function remove(key: string): void {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Keeps only known keys whose values have the same type as the default. */
function merge<T extends object>(defaults: T, saved: Partial<T> | null): T {
  const out = { ...defaults };
  if (!saved) return out;
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    const v = saved[key];
    const d = defaults[key];
    if (v === undefined) continue;
    if (d === null ? v === null || typeof v === 'number' : typeof v === typeof d) {
      out[key] = v as T[keyof T];
    }
  }
  return out;
}

export const loadStats = (): Stats => merge(DEFAULT_STATS, read<Stats>('jotto.stats.v2'));
export const saveStats = (s: Stats): void => write('jotto.stats.v2', s);

export const loadSettings = (): Settings => merge(DEFAULT_SETTINGS, read<Settings>('jotto.settings.v2'));
export const saveSettings = (s: Settings): void => write('jotto.settings.v2', s);

export function loadOnline(): OnlineSession | null {
  const s = read<OnlineSession>('jotto.online.v2');
  return s && typeof s.code === 'string' && typeof s.token === 'string' && (s.seat === 0 || s.seat === 1)
    ? (s as OnlineSession)
    : null;
}
export const saveOnline = (s: OnlineSession): void => write('jotto.online.v2', s);
export const clearOnline = (): void => remove('jotto.online.v2');
