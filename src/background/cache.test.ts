import { describe, expect, it } from "vitest";

import type { CardTagsResult } from "../shared/types";
import { TagCache, cacheKey, type CacheStorage } from "./cache";

class MemoryStorage implements CacheStorage {
  private readonly data = new Map<string, unknown>();
  writes = 0;

  async get(keys: string | string[] | null): Promise<Record<string, unknown>> {
    if (keys === null) return Object.fromEntries(this.data);
    const list = Array.isArray(keys) ? keys : [keys];
    const out: Record<string, unknown> = {};
    for (const key of list) {
      if (this.data.has(key)) out[key] = this.data.get(key);
    }
    return out;
  }

  async set(items: Record<string, unknown>): Promise<void> {
    this.writes += 1;
    for (const [key, value] of Object.entries(items)) this.data.set(key, value);
  }

  async remove(keys: string | string[]): Promise<void> {
    for (const key of Array.isArray(keys) ? keys : [keys]) this.data.delete(key);
  }

  size(): number {
    return this.data.size;
  }
}

function result(): CardTagsResult {
  return {
    functionTags: [],
    artTags: [],
    inheritedFunctionTags: [],
    inheritedArtTags: [],
  };
}

describe("TagCache", () => {
  it("stores and reads fresh entries", async () => {
    const storage = new MemoryStorage();
    const now = 1_000_000;
    const cache = new TagCache(storage, () => now);
    const key = cacheKey("WOE", "1");

    await cache.set(key, result());
    const hit = await cache.get(key);

    expect(hit?.stale).toBe(false);
    expect(hit?.artTags).toEqual([]);
  });

  it("treats entries older than 24 hours as stale", async () => {
    const storage = new MemoryStorage();
    let now = 1_000_000;
    const cache = new TagCache(storage, () => now);
    const key = cacheKey("woe", "1");

    await cache.set(key, result());
    now += 24 * 60 * 60 * 1000 + 1;

    expect(await cache.get(key)).toBeNull();
    const stale = await cache.getStale(key);
    expect(stale?.stale).toBe(true);
  });

  it("throttles last-access writes", async () => {
    const storage = new MemoryStorage();
    let now = 1_000_000;
    const cache = new TagCache(storage, () => now);
    const key = cacheKey("woe", "1");

    await cache.set(key, result());
    const writesAfterSet = storage.writes;

    await cache.get(key);
    expect(storage.writes).toBe(writesAfterSet);

    now += 5 * 60 * 1000;
    await cache.get(key);
    expect(storage.writes).toBe(writesAfterSet + 1);
  });

  it("clears only tag cache keys", async () => {
    const storage = new MemoryStorage();
    const cache = new TagCache(storage, () => 1);
    await storage.set({ other: true });
    await cache.set(cacheKey("woe", "1"), result());

    await cache.clear();

    expect(await storage.get(null)).toEqual({ other: true });
  });

  it("reports cache stats", async () => {
    const storage = new MemoryStorage();
    let now = 10;
    const cache = new TagCache(storage, () => now);

    expect(await cache.stats()).toEqual({
      entries: 0,
      bytes: 0,
      newest: null,
      oldest: null,
    });

    await cache.set(cacheKey("woe", "1"), result());
    now = 20;
    await cache.set(cacheKey("woe", "2"), result());

    const stats = await cache.stats();
    expect(stats.entries).toBe(2);
    expect(stats.newest).toBe(20);
    expect(stats.oldest).toBe(10);
    expect(stats.bytes).toBeGreaterThan(0);
  });

  it("evicts the oldest entry above the entry limit", async () => {
    const storage = new MemoryStorage();
    const cache = new TagCache(storage, () => 1);

    for (let index = 0; index <= 500; index++) {
      await cache.set(cacheKey("woe", String(index)), result());
    }

    expect(await cache.get(cacheKey("woe", "0"))).toBeNull();
    expect(await cache.get(cacheKey("woe", "500"))).not.toBeNull();
    expect(storage.size()).toBe(500);
  });
});
