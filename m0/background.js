const api = globalThis.browser ?? globalThis.chrome;

/* M0 spike: try the service-worker fetch, then fall back to a Tagger tab. */

const TAGGER_ORIGIN = "https://tagger.scryfall.com";

const CARD_QUERY = `
  query M0CardTags($set: String!, $number: String!, $back: Boolean = false) {
    card: cardBySet(set: $set, number: $number, back: $back) {
      name
      set
      collectorNumber
      taggings {
        weight
        annotation
        tag {
          id
          name
          slug
          namespace
          type
          description
          ancestorTags {
            id
            name
            slug
            namespace
            type
            description
          }
        }
      }
    }
  }
`;

function isTaggerCardUrl(value) {
  try {
    const url = new URL(value);
    return (
      url.origin === TAGGER_ORIGIN &&
      /^\/card\/[^/]+\/[^/]+(?:\/back)?\/?$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

function extractCsrfToken(html) {
  const direct = html.match(
    /<meta[^>]+name=["']csrf-token["'][^>]*content=["']([^"']+)["']/i
  );
  if (direct) return direct[1];

  const reversed = html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']csrf-token["']/i
  );
  return reversed ? reversed[1] : null;
}

function waitForTabComplete(tabId, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      api.tabs.onUpdated.removeListener(listener);
    };

    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };

    const listener = (id, info) => {
      if (id === tabId && info.status === "complete") finish();
    };

    const timer = setTimeout(
      () => finish(new Error("Timed out waiting for the Tagger tab")),
      timeoutMs
    );

    api.tabs.onUpdated.addListener(listener);
    api.tabs
      .get(tabId)
      .then((tab) => {
        if (tab.status === "complete") finish();
      })
      .catch(() => {});
  });
}

/* Runs inside the tagger.scryfall.com tab, so it is a same-origin request. */
async function fetchTagsInTaggerTab(query, variables) {
  const token =
    document
      .querySelector('meta[name="csrf-token"]')
      ?.getAttribute("content") || null;

  if (!token) {
    return { status: 0, tokenFound: false, error: "csrf-token meta missing" };
  }

  const response = await fetch("https://tagger.scryfall.com/graphql", {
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
      operationName: "M0CardTags",
    }),
  });

  return {
    status: response.status,
    tokenFound: true,
    text: await response.text(),
  };
}

async function fetchTaggerPage(taggerUrl) {
  const response = await fetch(taggerUrl, {
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "text/html" },
  });
  const html = await response.text();
  return {
    status: response.status,
    ok: response.ok,
    token: extractCsrfToken(html),
    htmlLength: html.length,
  };
}

async function postCardQuery(token, set, number) {
  const response = await fetch(`${TAGGER_ORIGIN}/graphql`, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": token,
    },
    body: JSON.stringify({
      query: CARD_QUERY,
      variables: { set, number, back: false },
      operationName: "M0CardTags",
    }),
  });

  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Keep the raw body for the error report.
  }

  return {
    status: response.status,
    ok: response.ok,
    json,
    bodySnippet: json ? null : text.slice(0, 500),
  };
}

function groupTags(tags) {
  const artwork = tags.filter((tag) => tag.namespace === "artwork");
  const card = tags.filter((tag) => tag.namespace === "card");
  return {
    counts: { artwork: artwork.length, card: card.length },
    names: {
      artwork: artwork.map((tag) => tag.name),
      card: card.map((tag) => tag.name),
    },
  };
}

function analyseResult(payload) {
  const taggings = payload?.data?.card?.taggings ?? [];
  const directTags = taggings.map((tagging) => tagging.tag).filter(Boolean);
  const directIds = new Set(directTags.map((tag) => tag.id));

  const inheritedById = new Map();
  for (const tag of directTags) {
    for (const ancestor of tag.ancestorTags ?? []) {
      if (!directIds.has(ancestor.id)) inheritedById.set(ancestor.id, ancestor);
    }
  }
  const inheritedTags = [...inheritedById.values()];

  const direct = groupTags(directTags);
  const inherited = groupTags(inheritedTags);

  return {
    cardName: payload?.data?.card?.name ?? null,
    directCounts: direct.counts,
    inheritedCounts: inherited.counts,
    directTags: direct.names,
    inheritedTags: inherited.names,
    directTotal: directTags.length,
    inheritedTotal: inheritedTags.length,
  };
}

async function runDirect(url, set, number) {
  const started = performance.now();
  const page = await fetchTaggerPage(url);
  if (!page.ok) {
    return {
      ok: false,
      stage: "tagger-page",
      transport: "service-worker",
      taggerPageStatus: page.status,
      elapsedMs: Math.round(performance.now() - started),
    };
  }
  if (!page.token) {
    return {
      ok: false,
      stage: "csrf-token",
      transport: "service-worker",
      taggerPageStatus: page.status,
      htmlLength: page.htmlLength,
      elapsedMs: Math.round(performance.now() - started),
    };
  }

  let retriedOn422 = false;
  let query = await postCardQuery(page.token, set, number);

  if (query.status === 422) {
    retriedOn422 = true;
    const refreshed = await fetchTaggerPage(url);
    if (refreshed.ok && refreshed.token) {
      query = await postCardQuery(refreshed.token, set, number);
    }
  }

  const errors = query.json?.errors ?? null;
  if (!query.ok || errors) {
    return {
      ok: false,
      stage: "graphql",
      transport: "service-worker",
      taggerPageStatus: page.status,
      httpStatus: query.status,
      retriedOn422,
      graphqlErrors: errors,
      bodySnippet: query.bodySnippet,
      elapsedMs: Math.round(performance.now() - started),
    };
  }

  return {
    ok: true,
    stage: "done",
    transport: "service-worker",
    taggerPageStatus: page.status,
    tokenFound: true,
    httpStatus: query.status,
    retriedOn422,
    ...analyseResult(query.json),
    elapsedMs: Math.round(performance.now() - started),
  };
}

async function runInTaggerTab(url, set, number) {
  const started = performance.now();
  let tabId = null;

  try {
    const tab = await api.tabs.create({ url, active: false });
    tabId = tab.id;
    if (tabId == null) throw new Error("Tagger tab has no id");

    await waitForTabComplete(tabId);

    const [injection] = await api.scripting.executeScript({
      target: { tabId },
      func: fetchTagsInTaggerTab,
      args: [CARD_QUERY, { set, number, back: false }],
    });

    const payload = injection?.result;
    if (!payload) {
      return {
        ok: false,
        stage: "tab-relay",
        transport: "tagger-tab",
        error: "No result returned from the Tagger tab",
        elapsedMs: Math.round(performance.now() - started),
      };
    }
    if (!payload.tokenFound) {
      return {
        ok: false,
        stage: "csrf-token",
        transport: "tagger-tab",
        error: payload.error,
        elapsedMs: Math.round(performance.now() - started),
      };
    }

    let json = null;
    try {
      json = JSON.parse(payload.text);
    } catch {
      // Fall through to the raw body report.
    }

    const errors = json?.errors ?? null;
    if (payload.status !== 200 || !json || errors) {
      return {
        ok: false,
        stage: "graphql",
        transport: "tagger-tab",
        httpStatus: payload.status,
        graphqlErrors: errors,
        bodySnippet: json ? null : payload.text.slice(0, 500),
        elapsedMs: Math.round(performance.now() - started),
      };
    }

    return {
      ok: true,
      stage: "done",
      transport: "tagger-tab",
      tokenFound: true,
      httpStatus: payload.status,
      retriedOn422: false,
      ...analyseResult(json),
      elapsedMs: Math.round(performance.now() - started),
    };
  } catch (error) {
    return {
      ok: false,
      stage: "tab-relay",
      transport: "tagger-tab",
      error: String(error?.stack || error),
      elapsedMs: Math.round(performance.now() - started),
    };
  } finally {
    if (tabId != null) {
      api.tabs.remove(tabId).catch(() => {});
    }
  }
}

async function runSpike({ set, number, taggerUrl }) {
  const url = isTaggerCardUrl(taggerUrl)
    ? taggerUrl
    : `${TAGGER_ORIGIN}/card/${encodeURIComponent(set)}/${encodeURIComponent(number)}`;

  const direct = await runDirect(url, set, number);
  if (direct.ok) return direct;

  const viaTab = await runInTaggerTab(url, set, number);
  return {
    ...viaTab,
    taggerUrl: url,
    directStage: direct.stage,
    directHttpStatus: direct.httpStatus,
    directRetriedOn422: direct.retriedOn422,
    directError: direct.error,
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "M0_FETCH_TAGS") return false;

  const { set, number, taggerUrl } = message;
  if (!set || !number) {
    sendResponse({ ok: false, stage: "message", error: "Missing set/number." });
    return false;
  }

  runSpike({ set, number, taggerUrl })
    .then(sendResponse)
    .catch((error) => {
      sendResponse({
        ok: false,
        stage: "exception",
        error: String(error?.stack || error),
      });
    });

  return true;
});

