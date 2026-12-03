import { CARD_TAGS_QUERY, type GraphQLPayload } from "../shared/tagger";

const TAGGER_ORIGIN = "https://tagger.scryfall.com";
const TAB_TIMEOUT_MS = 20_000;
const RELAY_ATTEMPTS = 2;

function buildTaggerCardUrl(set: string, number: string): string {
  return `${TAGGER_ORIGIN}/card/${encodeURIComponent(set)}/${encodeURIComponent(number)}`;
}

interface InTabResult {
  status: number;
  tokenFound: boolean;
  text: string;
}

export class RelayError extends Error {
  constructor(
    readonly code:
      | "tab"
      | "load"
      | "csrf"
      | "graphql"
      | "parse"
      | "network"
      | "unknown",
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "RelayError";
  }
}

let queue: Promise<void> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function waitForTabComplete(tabId: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = (): void => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
    };

    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };

    const listener = (id: number, info: { status?: string }): void => {
      if (id === tabId && info.status === "complete") finish();
    };

    const timer = setTimeout(
      () => finish(new RelayError("load", "Timed out waiting for Tagger tab")),
      TAB_TIMEOUT_MS,
    );

    chrome.tabs.onUpdated.addListener(listener);
    void chrome.tabs
      .get(tabId)
      .then((tab) => {
        if (tab.status === "complete") finish();
      })
      .catch(() => {});
  });
}

/* Runs inside the tagger.scryfall.com tab, so the POST is same-origin. */
async function fetchInTaggerTab(
  query: string,
  variables: Record<string, unknown>,
  origin: string,
): Promise<InTabResult> {
  const token =
    document
      .querySelector('meta[name="csrf-token"]')
      ?.getAttribute("content") ?? null;

  if (!token) {
    return { status: 0, tokenFound: false, text: "" };
  }

  const response = await fetch(`${origin}/graphql`, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": token,
    },
    body: JSON.stringify({
      query,
      variables,
      operationName: "CardTags",
    }),
  });

  return {
    status: response.status,
    tokenFound: true,
    text: await response.text(),
  };
}

async function attemptRelay(
  set: string,
  number: string,
): Promise<GraphQLPayload> {
  const url = buildTaggerCardUrl(set, number);
  const tab = await chrome.tabs.create({ url, active: false });
  const tabId = tab.id;

  if (tabId == null) {
    throw new RelayError("tab", "Tagger tab has no id");
  }

  try {
    await waitForTabComplete(tabId);

    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      func: fetchInTaggerTab,
      args: [CARD_TAGS_QUERY, { set, number, back: false }, TAGGER_ORIGIN],
    });

    const result = injection?.result as InTabResult | undefined;
    if (!result) {
      throw new RelayError("tab", "No result returned from Tagger tab");
    }
    if (!result.tokenFound) {
      throw new RelayError("csrf", "CSRF token meta tag missing");
    }

    let payload: GraphQLPayload;
    try {
      payload = JSON.parse(result.text) as GraphQLPayload;
    } catch {
      throw new RelayError(
        "parse",
        `Invalid GraphQL response: ${result.text.slice(0, 200)}`,
        result.status,
      );
    }

    if (result.status !== 200) {
      throw new RelayError(
        "graphql",
        `GraphQL HTTP ${result.status}`,
        result.status,
      );
    }

    if (payload.errors?.length) {
      throw new RelayError(
        "graphql",
        payload.errors.map((error) => error.message).filter(Boolean).join("; "),
        result.status,
      );
    }

    return payload;
  } finally {
    await chrome.tabs.remove(tabId).catch(() => {});
  }
}

export function relayCardTags(
  set: string,
  number: string,
): Promise<GraphQLPayload> {
  return enqueue(async () => {
    let lastError: unknown;

    for (let attempt = 1; attempt <= RELAY_ATTEMPTS; attempt++) {
      try {
        return await attemptRelay(set, number);
      } catch (error) {
        lastError = error;
        if (
          attempt === RELAY_ATTEMPTS ||
          !(error instanceof RelayError) ||
          error.status !== 422
        ) {
          break;
        }
      }
    }

    if (lastError instanceof Error) throw lastError;
    throw new RelayError("unknown", "Tagger relay failed");
  });
}
