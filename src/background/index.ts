import {
  isClearTagCacheRequest,
  isGetCacheStatusRequest,
  isGetCardTagsRequest,
  type CacheStatusResponse,
  type ClearTagCacheResponse,
  type GetCardTagsResponse,
} from "../shared/messages";
import { normalizeSettings, SETTINGS_KEY } from "../shared/settings";
import { normalizeCardTags } from "../shared/tagger";
import type { CardTagsResult, TagError } from "../shared/types";
import { TagCache, cacheKey } from "./cache";
import { RelayError, relayCardTags } from "./tagger-relay";

const cache = new TagCache();
const inFlight = new Map<string, Promise<CardTagsResult>>();
let debugEnabled = false;

void chrome.storage.local.get(SETTINGS_KEY).then((data) => {
  debugEnabled = normalizeSettings(data[SETTINGS_KEY]).debug;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[SETTINGS_KEY]) return;
  debugEnabled = normalizeSettings(changes[SETTINGS_KEY].newValue).debug;
});

function debug(...args: unknown[]): void {
  if (debugEnabled) console.info("[tags-in-scryfall]", ...args);
}

function toTagError(error: unknown): TagError {
  if (error instanceof RelayError) {
    return {
      code: error.code,
      message: error.message,
      status: error.status,
    };
  }
  return {
    code: "unknown",
    message: error instanceof Error ? error.message : String(error),
  };
}

async function getCardTags(
  set: string,
  number: string,
  force: boolean,
): Promise<CardTagsResult> {
  const key = cacheKey(set, number);

  const running = inFlight.get(key);
  if (running) return running;

  if (!force) {
    const cached = await cache.get(key);
    if (cached) {
      debug("cache hit", key);
      return cached;
    }
  }

  const secondCheck = inFlight.get(key);
  if (secondCheck) return secondCheck;

  const promise = (async () => {
    try {
      const payload = await relayCardTags(set, number);
      const result = normalizeCardTags(payload);
      await cache.set(key, result);
      debug("relay loaded", key, result.artTags.length, result.functionTags.length);
      return result;
    } catch (error) {
      const stale = await cache.getStale(key);
      if (stale) {
        debug("relay failed; serving stale", key, error);
        return { ...stale, stale: true };
      }
      throw error;
    }
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, promise);
  return promise;
}

let optionsWindowId: number | null = null;

async function openOptionsWindow(): Promise<void> {
  if (optionsWindowId !== null) {
    try {
      await chrome.windows.update(optionsWindowId, { focused: true });
      return;
    } catch {
      optionsWindowId = null;
    }
  }

  const created = await chrome.windows.create({
    url: chrome.runtime.getURL("src/options/index.html"),
    type: "popup",
    width: 560,
    height: 720,
  });
  optionsWindowId = created?.id ?? null;
}

chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === optionsWindowId) optionsWindowId = null;
});

chrome.action.onClicked.addListener(() => {
  void openOptionsWindow().catch((error) => {
    console.error("[tags-in-scryfall] could not open options", error);
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (isClearTagCacheRequest(message)) {
    cache
      .clear()
      .then(() => {
        const response: ClearTagCacheResponse = { ok: true };
        sendResponse(response);
      })
      .catch((error) => {
        const response: ClearTagCacheResponse = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
        sendResponse(response);
      });
    return true;
  }

  if (isGetCacheStatusRequest(message)) {
    cache
      .stats()
      .then((status) => {
        const response: CacheStatusResponse = { ok: true, status };
        sendResponse(response);
      })
      .catch((error) => {
        const response: CacheStatusResponse = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
        sendResponse(response);
      });
    return true;
  }

  if (!isGetCardTagsRequest(message)) return false;

  getCardTags(message.set, message.number, message.force === true)
    .then((result) => {
      const response: GetCardTagsResponse = { ok: true, result };
      sendResponse(response);
    })
    .catch((error) => {
      const response: GetCardTagsResponse = {
        ok: false,
        error: toTagError(error),
      };
      sendResponse(response);
    });

  return true;
});

console.info("[tags-in-scryfall] M3 background ready");
