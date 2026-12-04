import type { CardTagsResult } from "../shared/types";

export interface CacheStorage {
  get(keys: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

interface CacheEntry {
  result: CardTagsResult;
  fetchedAt: number;
  lastAccess: number;
}

const PREFIX = "v1:tags:";
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;
const MAX_BYTES = 5 * 1024 * 1024;
const LAST_ACCESS_WRITE_INTERVAL_MS = 5 * 60 * 1000;

export interface CacheStats {
  entries: number;
  bytes: number;
  newest: number | null;
  oldest: number | null;
}

export function cacheKey(set: string, number: string): string {
  return `${PREFIX}${set.toLowerCase()}:${number}`;
}

export class TagCache {
  constructor(
    private readonly storage: CacheStorage = chrome.storage.local as unknown as CacheStorage,
    private readonly now: () => number = () => Date.now(),
  ) {}

  async get(key: string, allowStale = false): Promise<CardTagsResult | null> {
    const data = await this.storage.get(key);
    const entry = data[key] as CacheEntry | undefined;
    if (!entry) return null;

    const now = this.now();
    const age = now - entry.fetchedAt;
    const fresh = age < TTL_MS;
    if (!fresh && !allowStale) return null;

    if (now - entry.lastAccess >= LAST_ACCESS_WRITE_INTERVAL_MS) {
      entry.lastAccess = now;
      void this.storage.set({ [key]: entry });
    }

    return {
      ...entry.result,
      stale: !fresh,
    };
  }

  async getStale(key: string): Promise<CardTagsResult | null> {
    return this.get(key, true);
  }

  async set(key: string, result: CardTagsResult): Promise<void> {
    const now = this.now();
    const entry: CacheEntry = {
      result,
      fetchedAt: now,
      lastAccess: now,
    };
    await this.storage.set({ [key]: entry });
    await this.evict(key);
  }

  async clear(): Promise<void> {
    const data = await this.storage.get(null);
    const keys = Object.keys(data).filter((key) => key.startsWith(PREFIX));
    if (keys.length > 0) await this.storage.remove(keys);
  }

  async stats(): Promise<CacheStats> {
    const data = await this.storage.get(null);
    const entries = Object.entries(data).filter(([key]) =>
      key.startsWith(PREFIX),
    );
    const times = entries.map(([, value]) => {
      const entry = value as CacheEntry;
      return entry.fetchedAt;
    });

    return {
      entries: entries.length,
      bytes: entries.reduce(
        (sum, [, value]) => sum + JSON.stringify(value).length,
        0,
      ),
      newest: times.length > 0 ? Math.max(...times) : null,
      oldest: times.length > 0 ? Math.min(...times) : null,
    };
  }

  private async evict(keepKey: string): Promise<void> {
    const data = await this.storage.get(null);
    const entries = Object.entries(data)
      .filter(([key]) => key.startsWith(PREFIX))
      .map(([key, value]) => ({
        key,
        entry: value as CacheEntry,
        size: JSON.stringify(value).length,
      }))
      .sort((a, b) => a.entry.lastAccess - b.entry.lastAccess);

    let remainingEntries = entries.length;
    let remainingBytes = entries.reduce((sum, item) => sum + item.size, 0);
    const remove: string[] = [];

    for (const item of entries) {
      if (item.key === keepKey) continue;
      if (remainingEntries <= MAX_ENTRIES && remainingBytes <= MAX_BYTES) {
        break;
      }
      remove.push(item.key);
      remainingEntries -= 1;
      remainingBytes -= item.size;
    }

    if (remove.length > 0) await this.storage.remove(remove);
  }
}
