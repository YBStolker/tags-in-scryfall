import { describe, expect, it } from "vitest";

import {
  DEFAULT_PANEL_STATE,
  UI_STATE_KEY,
  createPanelStateStore,
  normalizePanelState,
  type StateStorage,
} from "./panel-state";

class MemoryStateStorage implements StateStorage {
  readonly data = new Map<string, unknown>();

  async get(keys: string): Promise<Record<string, unknown>> {
    return this.data.has(keys) ? { [keys]: this.data.get(keys) } : {};
  }

  async set(items: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(items)) this.data.set(key, value);
  }
}

describe("normalizePanelState", () => {
  it("defaults to collapsed", () => {
    expect(normalizePanelState(undefined)).toEqual(DEFAULT_PANEL_STATE);
    expect(normalizePanelState({ panelOpen: "yes" })).toEqual(
      DEFAULT_PANEL_STATE,
    );
  });

  it("keeps valid booleans", () => {
    expect(
      normalizePanelState({
        panelOpen: true,
        artOpen: true,
        functionOpen: false,
      }),
    ).toEqual({ panelOpen: true, artOpen: true, functionOpen: false });
  });
});

describe("panel state store", () => {
  it("loads defaults and round-trips state", async () => {
    const storage = new MemoryStateStorage();
    const store = createPanelStateStore(storage);

    expect(await store.load()).toEqual(DEFAULT_PANEL_STATE);

    await store.save({ panelOpen: true, artOpen: true, functionOpen: false });
    expect(await store.load()).toEqual({
      panelOpen: true,
      artOpen: true,
      functionOpen: false,
    });
    expect(storage.data.has(UI_STATE_KEY)).toBe(true);
  });
});
