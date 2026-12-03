export interface PanelUiState {
  panelOpen: boolean;
  artOpen: boolean;
  functionOpen: boolean;
}

export interface StateStorage {
  get(keys: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export const UI_STATE_KEY = "ui:v1";

export const DEFAULT_PANEL_STATE: PanelUiState = {
  panelOpen: false,
  artOpen: false,
  functionOpen: false,
};

export function normalizePanelState(value: unknown): PanelUiState {
  const candidate = (value ?? {}) as Partial<PanelUiState>;
  return {
    panelOpen: candidate.panelOpen === true,
    artOpen: candidate.artOpen === true,
    functionOpen: candidate.functionOpen === true,
  };
}

export function createPanelStateStore(
  storage: StateStorage = chrome.storage.local as unknown as StateStorage,
) {
  return {
    async load(): Promise<PanelUiState> {
      const data = await storage.get(UI_STATE_KEY);
      return normalizePanelState(data[UI_STATE_KEY]);
    },

    async save(state: PanelUiState): Promise<void> {
      await storage.set({ [UI_STATE_KEY]: state });
    },
  };
}
