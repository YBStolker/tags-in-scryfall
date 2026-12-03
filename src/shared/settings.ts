export interface Settings {
  defaultQuery: string;
  useDefaultQuery: boolean;
  debug: boolean;
}

export interface SettingsStorage {
  get(keys: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export const SETTINGS_KEY = "settings:v1";

export const DEFAULT_SETTINGS: Settings = {
  defaultQuery: "",
  useDefaultQuery: false,
  debug: false,
};

export function normalizeSettings(value: unknown): Settings {
  const candidate = (value ?? {}) as Partial<Settings>;
  return {
    defaultQuery:
      typeof candidate.defaultQuery === "string" ? candidate.defaultQuery : "",
    useDefaultQuery: candidate.useDefaultQuery === true,
    debug: candidate.debug === true,
  };
}

export function createSettingsStore(
  storage: SettingsStorage = chrome.storage.local as unknown as SettingsStorage,
) {
  return {
    async load(): Promise<Settings> {
      const data = await storage.get(SETTINGS_KEY);
      return normalizeSettings(data[SETTINGS_KEY]);
    },

    async save(settings: Settings): Promise<void> {
      await storage.set({ [SETTINGS_KEY]: settings });
    },
  };
}
