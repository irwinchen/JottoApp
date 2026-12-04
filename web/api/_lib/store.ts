// Key-value store for online rooms. Uses Upstash Redis when its env vars are
// set (Vercel Marketplace sets KV_REST_API_URL / KV_REST_API_TOKEN), and an
// in-memory map otherwise, for local development and tests.
import { Redis } from '@upstash/redis';

export interface Store {
  hgetall(key: string): Promise<Record<string, string> | null>;
  hsetnx(key: string, field: string, value: string): Promise<boolean>;
  hset(key: string, values: Record<string, string>): Promise<void>;
  rpush(key: string, value: string): Promise<number>;
  lrange(key: string): Promise<string[]>;
  expire(key: string, seconds: number): Promise<void>;
}

class RedisStore implements Store {
  constructor(private readonly r: Redis) {}
  async hgetall(key: string) {
    return (await this.r.hgetall<Record<string, string>>(key)) ?? null;
  }
  async hsetnx(key: string, field: string, value: string) {
    return (await this.r.hsetnx(key, field, value)) === 1;
  }
  async hset(key: string, values: Record<string, string>) {
    await this.r.hset(key, values);
  }
  async rpush(key: string, value: string) {
    return this.r.rpush(key, value);
  }
  async lrange(key: string) {
    return this.r.lrange<string>(key, 0, -1);
  }
  async expire(key: string, seconds: number) {
    await this.r.expire(key, seconds);
  }
}

class MemoryStore implements Store {
  private hashes = new Map<string, Record<string, string>>();
  private lists = new Map<string, string[]>();
  async hgetall(key: string) {
    const h = this.hashes.get(key);
    return h ? { ...h } : null;
  }
  async hsetnx(key: string, field: string, value: string) {
    const h = this.hashes.get(key) ?? {};
    if (field in h) return false;
    h[field] = value;
    this.hashes.set(key, h);
    return true;
  }
  async hset(key: string, values: Record<string, string>) {
    this.hashes.set(key, { ...(this.hashes.get(key) ?? {}), ...values });
  }
  async rpush(key: string, value: string) {
    const l = this.lists.get(key) ?? [];
    l.push(value);
    this.lists.set(key, l);
    return l.length;
  }
  async lrange(key: string) {
    return [...(this.lists.get(key) ?? [])];
  }
  async expire() {
    /* no expiry in memory */
  }
}

let store: Store | null = null;

export class StoreMissingError extends Error {}

export function getStore(): Store {
  if (store) return store;
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
  const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
  // On Vercel, memory isn't shared between function instances, so rooms would
  // vanish at random. Refuse rather than half-work until Redis is connected.
  if (env.VERCEL && !(url && token)) {
    throw new StoreMissingError('Online play needs Upstash Redis. Connect it in Vercel Storage.');
  }
  store =
    url && token
      ? new RedisStore(new Redis({ url, token, automaticDeserialization: false }))
      : new MemoryStore();
  return store;
}

/** Test hook: start from an empty in-memory store. */
export function resetMemoryStore(): void {
  store = new MemoryStore();
}
