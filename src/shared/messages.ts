import type { CardTagsResult, TagError } from "./types";

export interface M1Ping {
  type: "M1_PING";
}

export interface M1Pong {
  ok: boolean;
  name: string;
  version: string;
}

export interface GetCardTagsRequest {
  type: "GET_CARD_TAGS";
  set: string;
  number: string;
  force?: boolean;
}

export type GetCardTagsResponse =
  | { ok: true; result: CardTagsResult }
  | { ok: false; error: TagError };

export interface ClearTagCacheRequest {
  type: "CLEAR_TAG_CACHE";
}

export interface GetCacheStatusRequest {
  type: "GET_CACHE_STATUS";
}

export interface CacheStatus {
  entries: number;
  bytes: number;
  newest: number | null;
  oldest: number | null;
}

export type CacheStatusResponse =
  | { ok: true; status: CacheStatus }
  | { ok: false; error: string };

export type ClearTagCacheResponse = { ok: true } | { ok: false; error: string };

export function isM1Ping(message: unknown): message is M1Ping {
  return (
    typeof message === "object" &&
    message !== null &&
    "type" in message &&
    (message as { type?: unknown }).type === "M1_PING"
  );
}

export function isClearTagCacheRequest(
  message: unknown,
): message is ClearTagCacheRequest {
  return (
    typeof message === "object" &&
    message !== null &&
    "type" in message &&
    (message as { type?: unknown }).type === "CLEAR_TAG_CACHE"
  );
}

export function isGetCacheStatusRequest(
  message: unknown,
): message is GetCacheStatusRequest {
  return (
    typeof message === "object" &&
    message !== null &&
    "type" in message &&
    (message as { type?: unknown }).type === "GET_CACHE_STATUS"
  );
}

export function isGetCardTagsRequest(
  message: unknown,
): message is GetCardTagsRequest {
  if (typeof message !== "object" || message === null) return false;
  const candidate = message as Partial<GetCardTagsRequest>;
  return (
    candidate.type === "GET_CARD_TAGS" &&
    typeof candidate.set === "string" &&
    candidate.set.length > 0 &&
    typeof candidate.number === "string" &&
    candidate.number.length > 0
  );
}
