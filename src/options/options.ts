import type {
  CacheStatus,
  CacheStatusResponse,
  ClearTagCacheResponse,
} from "../shared/messages";
import {
  createSettingsStore,
  DEFAULT_SETTINGS,
  type Settings,
} from "../shared/settings";

const settingsStore = createSettingsStore();

const defaultQuery = document.getElementById(
  "default-query",
) as HTMLInputElement | null;
const useDefaultQueryForCopy = document.getElementById(
  "use-default-query-copy",
) as HTMLInputElement | null;
const useDefaultQueryForSearch = document.getElementById(
  "use-default-query-search",
) as HTMLInputElement | null;
const debug = document.getElementById("debug") as HTMLInputElement | null;
const clearCache = document.getElementById(
  "clear-cache",
) as HTMLButtonElement | null;
const cacheStatus = document.getElementById("cache-status");
const status = document.getElementById("status");

let settings: Settings = DEFAULT_SETTINGS;
let saveTimer: number | undefined;

function setStatus(message: string): void {
  if (status) status.textContent = message;
}

function persistSettings(): void {
  void settingsStore
    .save(settings)
    .then(() => setStatus("Saved."))
    .catch((error) => setStatus(`Could not save: ${String(error)}`));
}

function scheduleSave(): void {
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    persistSettings();
  }, 150);
}

// Closing the popup within the debounce window would otherwise drop the last
// edit, so flush any pending save when focus or the page goes away.
function flushSave(): void {
  if (saveTimer === undefined) return;
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  persistSettings();
}

window.addEventListener("pagehide", flushSave);
window.addEventListener("blur", flushSave, true);

function renderSettings(): void {
  if (defaultQuery) defaultQuery.value = settings.defaultQuery;
  if (useDefaultQueryForCopy) {
    useDefaultQueryForCopy.checked = settings.useDefaultQueryForCopy;
  }
  if (useDefaultQueryForSearch) {
    useDefaultQueryForSearch.checked = settings.useDefaultQueryForSearch;
  }
  if (debug) debug.checked = settings.debug;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderCacheStatus(cache: CacheStatus): void {
  if (!cacheStatus) return;
  if (cache.entries === 0) {
    cacheStatus.textContent = "Cache is empty.";
    return;
  }

  const newest = cache.newest
    ? new Date(cache.newest).toLocaleString()
    : "unknown";
  cacheStatus.textContent =
    `${cache.entries} card(s), ${formatBytes(cache.bytes)}. ` +
    `Most recent: ${newest}.`;
}

function requestCacheStatus(): void {
  chrome.runtime.sendMessage(
    { type: "GET_CACHE_STATUS" },
    (response: CacheStatusResponse) => {
      if (chrome.runtime.lastError) {
        if (cacheStatus) {
          cacheStatus.textContent = `Cache unavailable: ${chrome.runtime.lastError.message}`;
        }
        return;
      }
      if (!response?.ok) {
        if (cacheStatus) cacheStatus.textContent = response?.error ?? "Cache error.";
        return;
      }
      renderCacheStatus(response.status);
    },
  );
}

defaultQuery?.addEventListener("input", () => {
  settings = { ...settings, defaultQuery: defaultQuery.value };
  scheduleSave();
});

useDefaultQueryForCopy?.addEventListener("change", () => {
  settings = {
    ...settings,
    useDefaultQueryForCopy: useDefaultQueryForCopy.checked,
  };
  scheduleSave();
});

useDefaultQueryForSearch?.addEventListener("change", () => {
  settings = {
    ...settings,
    useDefaultQueryForSearch: useDefaultQueryForSearch.checked,
  };
  scheduleSave();
});

debug?.addEventListener("change", () => {
  settings = { ...settings, debug: debug.checked };
  scheduleSave();
});

clearCache?.addEventListener("click", () => {
  if (clearCache) clearCache.disabled = true;
  chrome.runtime.sendMessage(
    { type: "CLEAR_TAG_CACHE" },
    (response: ClearTagCacheResponse) => {
      if (clearCache) clearCache.disabled = false;

      if (chrome.runtime.lastError) {
        setStatus(`Could not clear cache: ${chrome.runtime.lastError.message}`);
        return;
      }
      if (!response?.ok) {
        setStatus(`Could not clear cache: ${response?.error ?? "unknown error"}`);
        return;
      }
      setStatus("Tag cache cleared.");
      requestCacheStatus();
    },
  );
});

async function start(): Promise<void> {
  try {
    settings = await settingsStore.load();
  } catch {
    settings = DEFAULT_SETTINGS;
  }
  renderSettings();
  requestCacheStatus();
}

void start();
