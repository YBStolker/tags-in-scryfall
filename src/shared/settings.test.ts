import { describe, expect, it } from "vitest";

import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  createSettingsStore,
  normalizeSettings,
  type SettingsStorage,
} from "./settings";

class MemorySettingsStorage implements SettingsStorage {
  readonly data = new Map<string, unknown>();

  async get(keys: string): Promise<Record<string, unknown>> {
    return this.data.has(keys) ? { [keys]: this.data.get(keys) } : {};
  }

  async set(items: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(items)) this.data.set(key, value);
  }
}

describe("normalizeSettings", () => {
  it("uses defaults for missing or invalid values", () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ useDefaultQuery: "yes", debug: 1 })).toEqual(
      DEFAULT_SETTINGS,
    );
  });

  it("keeps valid settings", () => {
    expect(
      normalizeSettings({
        defaultQuery: "f:commander",
        useDefaultQueryForCopy: true,
        useDefaultQueryForSearch: false,
        debug: true,
      }),
    ).toEqual({
      defaultQuery: "f:commander",
      useDefaultQueryForCopy: true,
      useDefaultQueryForSearch: false,
      debug: true,
    });
  });

  it("migrates the old shared toggle to both actions", () => {
    expect(normalizeSettings({ useDefaultQuery: true })).toEqual({
      ...DEFAULT_SETTINGS,
      useDefaultQueryForCopy: true,
      useDefaultQueryForSearch: true,
    });
  });

  it("lets explicit new toggles override the legacy value", () => {
    expect(
      normalizeSettings({
        useDefaultQuery: true,
        useDefaultQueryForCopy: false,
        useDefaultQueryForSearch: true,
      }),
    ).toEqual({
      ...DEFAULT_SETTINGS,
      useDefaultQueryForCopy: false,
      useDefaultQueryForSearch: true,
    });
  });
});

describe("settings store", () => {
  it("round-trips settings", async () => {
    const storage = new MemorySettingsStorage();
    const store = createSettingsStore(storage);

    expect(await store.load()).toEqual(DEFAULT_SETTINGS);
    await store.save({
      defaultQuery: "f:commander id:naya",
      useDefaultQueryForCopy: true,
      useDefaultQueryForSearch: false,
      debug: false,
    });
    expect(await store.load()).toEqual({
      defaultQuery: "f:commander id:naya",
      useDefaultQueryForCopy: true,
      useDefaultQueryForSearch: false,
      debug: false,
    });
    expect(storage.data.has(SETTINGS_KEY)).toBe(true);
  });
});
