# tags-in-scryfall — Development Plan

**Status:** draft v0.1 · 2026-12-02  
**Target project:** browser extension that shows Scryfall Tagger tags on Scryfall card detail pages.

---

## 1. Summary

`tags-in-scryfall` adds a "Tagger tags" panel to Scryfall card pages. When the
user opens a card detail page, the extension:

1. detects that the page is a Scryfall card page,
2. finds that card's sibling page on `tagger.scryfall.com`,
3. fetches the card's function (`otag`) and art (`art`) tags,
4. inserts a collapsed-by-default panel above the printings block, with
   expandable direct and inherited Art/Function sections, selectable tag chips,
   and Copy/Search actions.

The aim is convenience: the data already exists on Tagger, but today it takes a
separate navigation to see it.

**Data-source decision (2026-12-02):** the official Scryfall API has no
per-card tag endpoint (tags are bulk-only). v1 therefore uses Tagger's card
GraphQL endpoint. **Transport decision (2026-12-03): use the Tagger-tab relay.**
The extension opens an inactive tab on the sibling Tagger page, runs the GraphQL
request from that first-party context, then closes the tab. The direct
service-worker transport was disproven in M0. A truncated meta-description
preview is **not an acceptable fallback**: if the full tag set cannot be loaded,
the panel shows a clean error with a link to Tagger instead. Building an official
bulk-data index
is explicitly **out of scope** (§2.5).

### Product goal

Make the tags visible **without leaving Scryfall**, while keeping the page fast,
the UI unobtrusive, and the implementation resilient to Scryfall/Tagger changes.

### Success criteria

- A card detail page shows a "Tagger tags" panel with Function and Art tags,
  each split into direct and inherited sections.
- The panel starts collapsed; the panel and the direct Art/Function sections
  always restore their open state on later pages and after restarts. The two
  inherited sections always start collapsed and are never persisted.
- Checking tag chips and pressing Copy yields space-separated Scryfall syntax
  (`otag:<slug>` / `art:<slug>`); pressing Search opens Scryfall search for the
  checked tags. If "Use default query" is enabled, the saved default query is
  prefixed to both actions.
- Cached visits render the panel in well under 1 second. An uncached card opens
  one inactive Tagger tab, performs one same-origin GraphQL POST, and closes the
  tab; no cross-origin POST is made from the service worker.
- No panel, no errors, and no requests on non-card pages.
- Localized pages and double-faced cards do not break detection.
- Offline / Tagger failure produces a clear, retryable state — never a broken page.
- No analytics, no accounts, no data collection beyond the card's set/number.
- Only narrow host permissions are requested.

### Non-goals for v1

- Creating, editing, voting on, or moderating tags.
- Scryfall login or Tagger login integration.
- Showing tags on search results, deck pages, or collection pages.
- Per-tag hiding/moderation controls (future item; v1 shows all tags).
- Translating tag names, tag data, or the extension UI. If Scryfall/Tagger later
  exposes localization, the extension may consume it as-is; translating on our
  side is never in scope.
- **Downloading, indexing, or shipping the official Scryfall tag bulk data**
  (no bulk-index mode, no offline index, no bundled tag database).
- Supporting browsers other than Chromium until the data layer is proven
  (see open questions).

---

## 2. Verified research findings (2026-12-02)

These were checked against the live sites while writing this plan. Re-verify in
milestone M0; Scryfall/Tagger internals can change without notice.

### 2.1 Scryfall card page

- Card URL shape: `https://scryfall.com/card/{set}/{number}[/{lang}][/{slug}]`
  (e.g. `/card/woe/1/archon-of-the-wild-rose`,
  `/card/woe/1/es/arconte-de-las-rosas-salvajes-(archon-of-the-wild-rose)`).
- The page is server-rendered. It contains a stable sibling link in the toolbox:

  ```html
  <a class="button-n" title="Tag card" rel="nofollow"
     href="https://tagger.scryfall.com/card/woe/1">…</a>
  ```

- The toolbox is `<div class="toolbox"> … <ul class="toolbox-links"> … </ul></div>`;
  it is used to locate the sibling Tagger URL, not to place the panel.
- The printings block is `<div class="prints"> … </div>` (current set, language
  links, prints table). The tags panel belongs immediately **above** it.
- Use the link's `href` as the source of truth for the Tagger URL; construct it
  from set/number only as a fallback. This automatically handles weird collector
  numbers and any future URL changes on Scryfall's side.
- **Do not touch that link.** The extension only reads it; it must not modify,
  restyle, hide, wrap, or replace Scryfall's "Open on Scryfall Tagger" link.

### 2.2 Tagger card page

- Tagger URL: `https://tagger.scryfall.com/card/{set}/{number}[/back]`.
- The page body is a JavaScript app shell (`<div id="app"></div>`); tags are not
  in the HTML. Parsing the DOM document therefore does **not** yield tags.
- The `<meta name="description">` / `og:description` is server-rendered and does
  contain a truncated tag preview, e.g.:

  ```
  Art Tags:
  • antler
  • archon
  • eldraine
  • hooded figure
  • and 9 more

  Card Tags:
  • evasion
  • gives flying
  • keyword anthem
  • shapechange
  • synergy-aura
  ```

  This preview is **not used**. It is capped and loses slugs, weights,
  annotations, and descriptions, so a partial view is not acceptable
  (decision 2026-12-03). The page is still fetched to obtain the CSRF token.

### 2.3 Tagger GraphQL (the complete data source)

The Tagger frontend fetches card data from an internal GraphQL endpoint:

- Endpoint: `POST https://tagger.scryfall.com/graphql`
- Request body: `{ "query": "...", "variables": {...}, "operationName": "..." }`
- Required header: `X-CSRF-Token` copied from
  `<meta name="csrf-token" content="…">` on any Tagger page.
- The token is bound to the Tagger session cookie
  `_scryfall_tagger_session` (`Secure; HttpOnly; SameSite=Lax`).
  A POST with a valid token but **without** that cookie returns
  `422 {"success":false,"message":"invalid authenticity token"}`.
- The token and cookie must be used in the same first-party Tagger context.
  Running the request from an inactive Tagger tab satisfies this: the tab's
  document loads the card page, reads the token, and POSTs to `/graphql`
  same-origin.
- **M0 result (2026-12-03, Chrome 158 + Firefox 143):** a direct POST from the
  MV3 service worker returned `422` in both browsers (cold and after a Tagger
  visit; `SameSite=None` and a DNR cookie-header attempt did not help).
  **Decision: the Tagger-tab relay is the v1 transport.**

Verified working query (returns `taggings` for a printing):

```graphql
query CardTags($set: String!, $number: String!, $back: Boolean = false) {
  card: cardBySet(set: $set, number: $number, back: $back) {
    name
    set
    collectorNumber
    taggings {
      weight
      annotation
      tag {
        id name slug namespace type description
        ancestorTags { id name slug namespace type description }
      }
    }
  }
}
```

Verified response shape (trimmed):

```json
{
  "data": {
    "card": {
      "name": "Archon of the Wild Rose",
      "set": "woe",
      "collectorNumber": "1",
      "taggings": [
        {
          "weight": "MEDIAN",
          "annotation": null,
          "tag": {
            "id": "5d12773c-2ae0-4efb-bec3-bac05c1a2735",
            "name": "antler",
            "slug": "antler",
            "namespace": "artwork",
            "type": "ILLUSTRATION_TAG",
            "description": null,
            "ancestorTags": []
          }
        }
      ]
    }
  }
}
```

Notes:

- Group by `tag.namespace`: `"artwork"` → Art tags, `"card"` → Function tags.
  `type` (`ILLUSTRATION_TAG` / `ORACLE_CARD_TAG`) can be used as a fallback.
  Ignore `PRINTING_TAG` / other namespaces for v1.
  Do **not** group by `tag.category` — it was `false` on every tag observed.
- `tag.ancestorTags` returns the hierarchy parents of each direct tag. Tagger's
  UI unions them, removes tags that are already directly tagged, and shows the
  remainder as "Inherits" (verified: `gives flying` inherits `gives evasion`;
  `rose` inherits `flower` and `plant`). The plan mirrors that rule.
- `weight` is uppercase: `VERY_STRONG`, `STRONG`, `MEDIAN`, `WEAK`.
  Inherited tags have no tagging weight or annotation.
- `tag.name` is Tagger's display name (often lowercase, may contain punctuation).
- Tagger tag permalinks are `https://tagger.scryfall.com/tags/{namespace}/{slug}`
  (verified: `/tags/card/evasion`, `/tags/artwork/antler`). v1 chips do not use
  them because clicking a chip toggles selection instead.
- The card page is also the link target for "view/edit on Tagger", which is
  useful in empty and error states.

### 2.4 Official Scryfall Tags API and bulk data

Documentation checked on 2026-12-02: `/docs/api`, `/docs/api/cards`,
`/docs/api/tags`, `/docs/api/bulk-data`, and the API changelog.

Findings:

- **Tags are documented as bulk data only.** `/docs/api/tags` defines tag and
  tagging objects and explains how to join them to cards, but defines no
  per-card lookup method.
- **Card objects contain no `tags` field.** A live `/cards/woe/1` response has
  no tag data; the undocumented `?include_tags=true` parameter is ignored.
- **No per-card tag routes are exposed.** `/cards/{id}/tags` and `/tags/{id}`
  return 404. The API endpoint list contains only the card, set, ruling, symbol,
  catalog, bulk-data, and migration methods.
- **Bulk tag files are now gzipped JSONL** (`.jsonl.gz`), updated daily, served
  from `data.scryfall.io`. Sizes and contents measured on 2026-12-02:

  | File | Compressed | JSONL | Tags | Taggings | Distinct cards | Tags/card |
  | --- | --- | --- | --- | --- | --- | --- |
  | Art Tags | 13.6 MB | ~43 MB | 11,874 | 518,414 | 54,184 illustrations | 9.6 |
  | Oracle Tags | 6.1 MB | ~18 MB | 4,609 | 241,897 | 36,575 oracle IDs | 6.6 |

- **Join keys:** art taggings use `illustration_id` (matches a card's
  `illustration_id`); oracle taggings use `oracle_id`. Tag `id` is the stable
  identifier; slugs/labels can change.
- Bulk `weight` values are lowercase (`median`); the Tagger GraphQL values are
  uppercase (`MEDIAN`). Normalise in one place.
- **Spot check:** joining the bulk files for WOE #1 produced exactly the same
  13 art tags and 5 oracle tags as the GraphQL query (section 2.3).
- **A local index would be feasible, but is out of scope.** Estimated
  ~30–40 MB in IndexedDB, 2–5 s to stream/parse in a worker, and ~20 MB of
  downloads per refresh. Per-card lookup would also need `illustration_id` /
  `oracle_id` from the official `GET /cards/{set}/{number}` (one small
  cacheable request, with the required `User-Agent` and `Accept` headers).
  This plan does not implement it.
- **`/bulk-data` requires headers too** and returns `jsonl_download_uri` plus
  `compressed_size`; the old JSON URLs are deprecated.
- **Undocumented `/private/tags/oracle` and `/private/tags/illustration`**
  endpoints are reachable without auth and return `{ object: "list", data: [...] }`
  with `oracle_ids` / `illustration_ids` arrays (23.8 MB and 63.2 MB of JSON,
  unweighted ID lists). Query parameters are ignored and no per-card sub-route
  exists, so they are larger, less complete, and less stable than the official
  JSONL bulk files. Do not rely on them.

### 2.5 Is there a better way? Assessment

| Approach | Official | Per-card | First-use cost | Steady-state cost | Stability |
| --- | --- | --- | --- | --- | --- |
| Tagger GraphQL (`/graphql`) via tab relay | No (internal) | **Yes** | 1 inactive tab + 1 page load + 1 POST | 1 tab + 1 POST per uncached card | Medium |
| Tagger page meta description | Semi | Partial (capped) — **rejected** | 1 GET | 1 GET | Low |
| Undocumented `/private/tags/*` | No | No | ~87 MB JSON | — | Low |
| Scryfall bulk tags + local index | **Yes** | Via local lookup | ~20 MB download, ~2–5 s build, ~30–40 MB storage | 1 card API GET + local lookup | High — **not implemented (non-goal)** |
| Scryfall card API alone | **Yes** | No tag fields | — | — | — |

**Conclusion:** as of 2026-12-02 there is **no official per-card tag endpoint**.
The GraphQL query is the only practical way to get a card's complete tag list in
one small request, so it is the v1 approach. It is executed through the
**Tagger-tab relay** because the direct service-worker request fails CSRF. If
GraphQL fails, the panel shows an error with a link to Tagger; the truncated meta
preview is not shown. The official bulk-index mode is **explicitly not
implemented**; it remains a documented option only if the project later decides
to require official-only data or if GraphQL becomes unusable. That would be a
separate scope change, not a v1 fallback.

### 2.6 What this means for architecture

- Scraping Tagger HTML DOM is not viable (JS shell), so "fetch the sibling page"
  becomes: open it in an inactive tab and run GraphQL from that first-party
  document.
- The page's meta description is not used as a fallback; GraphQL failure shows
  an error state with a Tagger link.
- The official bulk data is the only documented route, but it is tag-centric
  and requires a local index; it is a non-goal for this project.
- The background service worker orchestrates the tab and owns caching, while the
  actual GraphQL request runs in the Tagger tab (same-origin, with cookies).

---

## 3. Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│ Scryfall card page                                               │
│  content script                                                  │
│   • parse /card/{set}/{number}                                   │
│   • read a[href^="https://tagger.scryfall.com/card/"]            │
│   • chrome.runtime.sendMessage({ type: "getCardTags", … })       │
│   • insert <section id="tis-panel"> atop .prints                 │
└───────────────────────────────┬──────────────────────────────────┘
                                │ message
┌───────────────────────────────▼──────────────────────────────────┐
│ MV3 service worker                                               │
│   • validate + normalise request                                 │
│   • in-memory + chrome.storage.local cache (24 h TTL)            │
│   • single-flight per card                                       │
│   • open inactive tagger.scryfall.com tab (or reuse worker tab)  │
│   • scripting.executeScript → same-origin POST /graphql          │
│   • close the tab                                                │
│   • normalise, dedupe, weight-sort, return                       │
└──────────────────────────────────────────────────────────────────┘
```

### 3.1 Manifest / permissions

Manifest V3, TypeScript, no remote code. Proposed minimum:

```json
{
  "manifest_version": 3,
  "name": "Tags in Scryfall",
  "version": "0.1.0",
  "description": "Show Scryfall Tagger tags on Scryfall card pages.",
  "permissions": ["storage", "scripting"],
  "host_permissions": [
    "https://scryfall.com/*",
    "https://www.scryfall.com/*",
    "https://tagger.scryfall.com/*"
  ],
  "background": { "service_worker": "background.js", "type": "module" },
  "content_scripts": [
    {
      "matches": ["https://scryfall.com/card/*", "https://www.scryfall.com/card/*"],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ],
  "options_ui": { "page": "options.html", "open_in_tab": false },
  "icons": { "16": "icons/16.png", "32": "icons/32.png", "48": "icons/48.png", "128": "icons/128.png" }
}
```

- `scripting` is required to execute the same-origin GraphQL fetch inside the
  Tagger tab. No `tabs`, no `cookies`, no `webRequest`, no analytics.
- `www.scryfall.com` is included because it redirects, but keep the narrowest
  set that actually works.
- Firefox (if in scope) adds `browser_specific_settings.gecko.id`, a
  `background.scripts` fallback for MV3 compatibility, and a separate build/
  validation pass.

### 3.2 Page detection

- Match `location.pathname` against `^/card/([^/]+)/([^/]+)` and reject
  `/card/random` (redirects anyway).
- Read (do not modify) the DOM link `a[title="Tag card"]` /
  `a[href^="https://tagger.scryfall.com/card/"]` inside `.toolbox-links`.
  Validate its host is exactly `tagger.scryfall.com` and its path starts with
  `/card/`.
- Fallback: build `https://tagger.scryfall.com/card/{set}/{number}` with
  `encodeURIComponent`, after validating both segments are non-empty and
  reasonable (`^[A-Za-z0-9][A-Za-z0-9._-]*$` for set; looser for collector
  number, e.g. allow `★`/`†`).
- Do not touch pages that lack both anchors and a valid card URL.

Navigation handling:

- Run on load, `pageshow`, `popstate`, and `turbo:load`.
- Patch `history.pushState`/`replaceState` to dispatch a custom event.
- Add a short-lived `MutationObserver` as a safety net if Scryfall starts doing
  client-side navigation without those hooks.
- Mount exactly once per URL: keep a `lastRenderedKey = "{set}/{number}"`;
  remove the previous panel before rendering a new one.
- Ignore stale async responses: the content script keeps a request generation
  counter and drops results for a card the user already navigated away from.

### 3.3 Background data flow

Transport: **Tagger-tab relay** (decided 2026-12-03). The GraphQL request must
come from a first-party `tagger.scryfall.com` document; a service-worker fetch
gets `422` because the session cookie is not applied.

1. Receive `{ type: "getCardTags", set, number, taggerUrl, force? }`.
2. Cache key: `v1:tags:{set.toLowerCase()}:{number}`.
3. If a fresh cached entry exists and `force !== true`, return it.
4. Coalesce duplicate in-flight requests for the same key and serialize relay
   tabs so rapid navigation cannot open many at once.
5. Open `https://tagger.scryfall.com/card/{set}/{number}` in an **inactive tab**
   (`active: false`).
6. Wait for the tab to reach `status: "complete"` (timeout ~20 s).
7. Run `chrome.scripting.executeScript` in that tab. The injected function:
   - reads `<meta name="csrf-token">` from the loaded Tagger document,
   - POSTs the `CardTags` query to `/graphql` with `credentials: "include"`,
     `X-CSRF-Token`, and `Content-Type: application/json`,
   - returns the HTTP status and response body.
8. Close the tab in a `finally` block, on every success/error path.
9. Parse the response, normalise, cache, and return.
10. On GraphQL or relay failure: return a typed error so the panel can show
    retry + "Open on Tagger". Do not substitute a partial/meta payload.
11. On network failure: serve stale cache if present (marked stale), else error.

Politeness / limits:

- One inactive tab + one same-origin POST per uncached card. 24 h cache;
  single-flight; no prefetching; no crawling.
- Serialize relay jobs (queue) to keep tab churn low.
- Exponential backoff on 429/5xx (never retry more than once automatically).
- Keep traffic far below Scryfall's published API limits.
- v1 uses a temporary tab per request. A single long-lived worker tab is a
  future optimization, not part of this plan.

### 3.4 Normalisation

```ts
type TagWeight = "VERY_STRONG" | "STRONG" | "MEDIAN" | "WEAK";

interface TaggerTag {
  id: string;
  name: string;
  slug: string;
  namespace: "card" | "artwork" | string;
  type: "ORACLE_CARD_TAG" | "ILLUSTRATION_TAG" | "PRINTING_TAG" | string;
  weight: TagWeight | null; // null for inherited tags
  annotation: string | null;
  description: string | null;
}

interface CardTagsResult {
  set: string;
  number: string;
  cardName: string | null;
  functionTags: TaggerTag[];          // direct taggings
  artTags: TaggerTag[];               // direct taggings
  inheritedFunctionTags: TaggerTag[]; // union of ancestor tags, direct tags removed
  inheritedArtTags: TaggerTag[];      // union of ancestor tags, direct tags removed
  dataSource: "graphql" | "cache";
  stale?: boolean;
  fetchedAt: number;
}
```

Rules:

- Deduplicate by `tag.id` (a tag should not appear twice).
- Direct tags: split by `namespace`: `"artwork"` → `artTags`, `"card"` →
  `functionTags`. Ignore printing/other namespaces in v1.
- Inherited tags: collect `ancestorTags` from **all** direct taggings, remove any
  tag whose `id` is already in the direct list, dedupe by `id`, split by
  namespace, and sort by `name`. These are the same "Inherits" tags Tagger shows.
- Sort direct groups by weight (`VERY_STRONG` → `WEAK`), then `name`
  (locale-aware). Sort inherited groups by `name` only.
- Keep all four sections even when empty; show a small "No tags" message instead
  of hiding a section.
- Display tag names exactly as Tagger supplies them; do not translate or
  transliterate. Panel labels are English for v1.
- Never render fetched strings with `innerHTML`; use `textContent` and validated
  `href`s. Tag names can contain `&`, quotes, and non-Latin scripts.

### 3.5 Cache

- `chrome.storage.local`, key versioned (`v1:`), value includes `fetchedAt`.
- TTL: 24 h (matches Scryfall's daily tag import). Provide a manual "Refresh"
  action that bypasses the TTL for the current card.
- Serve stale data immediately when offline/failing, marked as stale.
- Evict least-recently-used entries above ~500 cards or ~5 MB.
- Keep an in-memory `Map` in the service worker to avoid storage reads on
  rapid navigation; it is allowed to disappear when the worker sleeps.
- Cache schema version bump invalidates old entries after extension updates.

### 3.6 UI

Placement: insert a new `<section id="tis-panel" class="tis-panel">` as the
**first child of `<div class="prints">`**:

```ts
const prints = document.querySelector<HTMLElement>("div.prints");
prints?.insertBefore(panel, prints.firstElementChild);
```

`.prints` is itself a flex column in Scryfall's card layout, so becoming its
first child renders the panel above the printings without creating a new flex
column or squeezing the print table. The print content and language links stay
untouched. Fallbacks if `.prints` is absent: before `.toolbox`, then after the
card text container, then at the end of `<main>`.

**Collapsed by default.** On a fresh install the panel shows only its header
button ("Tagger tags" with a chevron). The body is hidden until the user
expands it. The panel and direct-section state is always restored from storage;
inherited-section state is never restored and those sections start collapsed
(§3.6.1).

```
Collapsed (default):
┌ Tagger tags ▸ ────────────────────┐
└───────────────────────────────────┘

Expanded:
┌ Tagger tags ▾ ────────────────────┐
│ ▸ Art tags (13)                   │
│ ▸ Inherited Art tags (6)          │
│ ▸ Function tags (5)               │
│ ▸ Inherited Function tags (2)     │
│ [ Copy ] [ Search ]    0 selected │
└───────────────────────────────────┘

Art tags section expanded:
│ ▾ Art tags (13)                   │
│ [☑ antler] [☐ archon] [☑ rose] …  │
```

**Layout and behaviour**

- Header is one large toggle button with `aria-expanded` / `aria-controls`.
- When expanded, the body contains, in order:
  1. "Art tags" toggle button + its chip list (direct art taggings).
  2. "Inherited Art tags" toggle button + its chip list.
  3. "Function tags" toggle button + its chip list (direct function taggings).
  4. "Inherited Function tags" toggle button + its chip list.
  5. Action row with "Copy" and "Search" buttons.
- All four sections are independently expandable; any combination may be open.
  Direct Art/Function open state is always persisted. The two Inherited
  sections always start collapsed and are never persisted. See §3.6.1.
- All four sections are always present, even when empty ("No tags" or
  "No inherited tags").
- **All** tags of a category are rendered as chips when its section is open —
  no "show first N" truncation. For extremely long lists the section body
  scrolls vertically; no tag is hidden behind a "show more" control.
- Counts in section labels are informative only.

**Chips and selection**

- A chip is one tag, rendered as a `<label>` containing a native checkbox, a
  custom check indicator, and the tag name:

  ```html
  <label class="tis-chip">
    <input type="checkbox" class="tis-chip-input" data-tag-id="…" />
    <span class="tis-chip-check" aria-hidden="true"></span>
    <span class="tis-chip-label">antler</span>
  </label>
  ```

- Clicking anywhere on the chip toggles the checkbox (native label behaviour).
  Selected chips get a visible selected style. Keyboard: Tab focuses the
  checkbox and Space toggles it; the focus ring must be visible.
- Chips are **not** links. The previous per-tag Tagger links conflict with
  click-to-select and are removed. The panel adds no Tagger footer link because
  Scryfall's existing "Open on Scryfall Tagger" toolbox link already covers it,
  and that link is left completely untouched.
- Weight is conveyed through `title` / `aria-description` on direct chips
  (`Very strong · exemplary`, `Strong · primary focus`, `Weak · minor detail`);
  `MEDIAN` stays neutral. Inherited chips have no weight; their tooltip says
  "Inherited tag". No separate weight badge.
- Selection state is per card/page and is **not** persisted; navigating to
  another card resets checked tags. Collapsing a section or the panel does not
  clear selections.

**Copy and Search**

- The action row applies to all checked chips across all four sections,
  including inherited tags.
- Build Scryfall tokens from each tag's `slug`:
  `art:<slug>` for Art and Inherited Art tags, `otag:<slug>` for Function and
  Inherited Function tags. Join tokens with a single space in section order
  (Art, Inherited Art, Function, Inherited Function), e.g.
  `art:antler art:rose otag:evasion otag:gives-evasion`.
- If the **Use default query** setting is enabled, prefix the saved
  **Default query** text to every Copy/Search payload:

  ```ts
  const query = [settings.useDefaultQuery ? settings.defaultQuery.trim() : "", tokens]
    .filter(Boolean)
    .join(" ");
  ```

  An empty default query, or the checkbox being off, leaves the payload
  unchanged. The default query is not shown in the panel; it lives only in the
  options page. Buttons remain disabled when no tag chips are checked, even if a
  default query is configured.
- **Copy** writes the full query string to the clipboard via
  `navigator.clipboard.writeText()` and briefly changes the button label to
  "Copied" (`role="status"`). If the Clipboard API is unavailable, fall back to
  a hidden textarea + `document.execCommand("copy")`; show an error if both
  fail.
- **Search** navigates immediately to
  `https://scryfall.com/search?q=<encodeURIComponent(query)>`, with the default
  query (if enabled) plus all checked tokens in one query. Use
  `location.assign()` so the browser history contains the search.
- Both buttons are disabled when nothing is checked and show a tooltip /
  `aria-disabled` explanation. A small "N selected" label is optional.

**States**

- Loading: fixed-height skeleton inside the panel body (collapsed header still
  visible).
- Empty direct section: "No tags yet — add some on Tagger" with the Tagger link.
- Empty inherited section: "No inherited tags".
- Error: retry button + "Open on Tagger"; no partial tag list is shown.
- Stale/offline: small "cached" hint; selections still work from cached full
  data.

**Accessibility and styling**

- Semantics: `<section aria-labelledby>`, real `<button>` toggles with
  `aria-expanded`/`aria-controls`, `<ul>/<li>` or a plain list of label chips,
  visible focus rings, `role="status"` for copy feedback.
- Styles: prefix every class with `tis-`, use inherited font/colors and subtle
  translucent surfaces so it works with Scryfall's theme; avoid `!important`
  where possible. Shadow DOM is a possible isolation upgrade (see open
  questions).
- Respect `prefers-reduced-motion` for the chevron/expand animation.

#### 3.6.1 State persistence

There is no user option for expansion persistence. The main panel and the two
direct sections (Art, Function) are **always persisted**. The two Inherited
sections **always start collapsed** and are **never persisted**.

- Store under `chrome.storage.local` key `ui:v1`:

  ```ts
  interface PanelUiState {
    panelOpen: boolean;    // default false
    artOpen: boolean;      // default false (direct Art only)
    functionOpen: boolean; // default false (direct Function only)
  }
  ```

- Read the state once during content-script init, before mounting, so the panel
  does not flash open then collapse. If the read fails or no state exists, use
  all-`false` defaults.
- Write the whole object on every panel/Art/Function toggle. Debounce is
  unnecessary (toggles are rare); `chrome.storage.local.set` is asynchronous and
  failures are ignored.
- Subscribe to `chrome.storage.onChanged` so other open Scryfall tabs adopt the
  new layout.
- The Inherited Art/Function open flags are transient in-memory state,
  initialized to `false` on every mount. They are not part of `PanelUiState`,
  are never written to storage, and reset when navigating.
- This is global UI state, not per card. Bump the key to `ui:v2` if the shape
  changes, so old state is discarded safely.

#### 3.6.2 Keyboard and copy edge cases

- Disable chip checkboxes while the tag payload is loading.
- If a checked tag disappears after a background refresh, drop its selection
  silently rather than keeping a stale token.
- All loaded tags have a slug, so Copy never encounters a missing token.
- Search with nothing checked is a no-op; the button stays disabled.

### 3.7 Options page

Minimal v1:

| Setting | Default | Notes |
| --- | --- | --- |
| Default query | empty | free-text Scryfall syntax, saved locally; trimmed before use; placeholder `f:commander id:naya` |
| Use default query | off | checkbox; when on, prefix Default query to every Copy/Search payload |
| Clear tag cache | — | removes cached tag responses; next visit refetches |
| Cache status | — | last refresh time / entry count (read-only) |
| Debug logging | off | verbose console output for development |

- Panel/Art/Function expansion is always persisted; inherited sections always
  start collapsed. There are no user controls for this.
- The Default query text box placeholder is exactly `f:commander id:naya`.
- Settings are stored as one `settings:v1` object in `chrome.storage.local`
  (`defaultQuery`, `useDefaultQuery`, `debug`).
- The text box is not syntax-validated; users can enter any Scryfall query. An
  empty value behaves like the checkbox being off.
- Changing either control updates open Scryfall tabs immediately, so the next
  Copy/Search uses the new prefix without a reload.

Storage: `chrome.storage.local` for settings, UI state, and cache; no preference
sync. Open Scryfall tabs update their layout via `chrome.storage.onChanged`.

### 3.8 Error handling matrix

| Situation | Behaviour |
| --- | --- |
| Card not in Tagger | Empty state + "Open on Tagger" |
| No tags on card | Empty state + "Add tags on Tagger" |
| GraphQL 422 | Retry once in a fresh Tagger tab; then error (no partial view) |
| GraphQL 429/5xx | Stale cache if any; otherwise retryable error |
| Tab creation/load timeout | Error state + "Open on Tagger"; no partial list |
| Script injection blocked | Error state + "Open on Tagger" |
| Network offline | Stale cache if any; otherwise offline message |
| Malformed response | Log once (debug only), show error, do not cache |
| Missing full tag payload | Error state + "Open on Tagger"; never a partial list |
| Nothing checked | Copy/Search disabled with explanatory tooltip |
| Clipboard write fails | Hidden-textarea fallback; then visible error |
| Tagger DOM/link missing | Construct URL from parsed set/number |
| Non-card page | Content script does nothing |

### 3.9 Explicit non-goal: official bulk-index mode

Downloading, parsing, indexing, or bundling the official `art_tags` /
`oracle_tags` files is **not part of this project**. There will be no offline
tag database, no bulk-index UI, and no feature flag or dead code for it.

Rationale: the measured cost (~20 MB download, ~30–40 MB IndexedDB, 2–5 s
build, a per-card Scryfall API lookup, and a refresh lifecycle) is
disproportionate for a small UI extension. If the project later requires
official-only data or GraphQL becomes unusable, that is a new scope decision;
sections 2.4 and 2.5 preserve the research needed to make it.

---

## 4. File layout (proposed)

```
tags-in-scryfall/
├─ PLAN.md
├─ MILESTONES.md
├─ m0/                  # throwaway M0 spike (not part of the production layout)
├─ RELEASE.md
├─ README.md
├─ manifest.json        # CRXJS source manifest
├─ package.json
├─ tsconfig.json
├─ vite.config.ts
├─ vitest.config.ts
├─ eslint.config.js
├─ public/
│  └─ icons/{16,32,48,128}.png
├─ store/               # listing copy, screenshots, privacy/permissions notes
├─ src/
│  ├─ background/
│  │  ├─ index.ts          # message router, single-flight, cache policy
│  │  ├─ tagger-relay.ts   # inactive tab + same-origin GraphQL relay
│  │  └─ cache.ts          # TTL, LRU, stale reads
│  ├─ content/
│  │  ├─ index.ts          # detection, navigation, mount lifecycle
│  │  ├─ render.ts         # DOM building, sections, chips, states
│  │  ├─ panel-state.ts    # persisted open/closed state + selection
│  │  ├─ anchors.ts        # .prints/.toolbox discovery + fallbacks
│  │  └─ panel.css
│  ├─ options/
│  │  ├─ index.html
│  │  └─ options.ts
│  └─ shared/
│     ├─ url.ts            # parse /card/... (+ colocated unit test)
│     ├─ messages.ts       # typed message contract
│     ├─ tagger.ts         # query text, normalise/sort
│     ├─ query.ts          # art:/otag: token building + search URL
│     └─ settings.ts       # defaults + storage helpers
```

No new files beyond this layout without updating the plan. Build output goes to
`dist/` and is git-ignored.

---

## 5. Tooling

- **Language:** TypeScript, strict.
- **Bundler:** Vite + `@crxjs/vite-plugin`; `manifest.json` lives at the project
  root and CRXJS rewrites the built paths into `dist/`.
- **Tests:** Vitest for pure logic; Playwright for a mocked content-script UI
  harness and (optionally) a live smoke test.
- **Lint/format:** ESLint flat config. Formatting can be added later if needed.
- **Package manager:** npm, Node 20+.
- **CI:** typecheck + unit tests + build on every push; manual live matrix
  before release.

---

## 6. Milestones

See [MILESTONES.md](MILESTONES.md) for the M0–M6 checklists and acceptance
criteria.

---

## 7. Testing plan

### Unit (Vitest)

- `parseScryfallPath`: English, localized, slugged, trailing slash, query/hash,
  `/card/random`, malformed input.
- `findTaggerLink`: toolbox link, missing toolbox, wrong host, relative link.
- `extractCsrfToken`: present, missing, malformed.
- `normaliseTaggings`: namespaces → Art/Function, unknown types, dedupe, weight
  ordering, empty input, malformed JSON, empty ancestor lists.
- `deriveInheritedTags`: union across direct taggings, direct IDs excluded,
  dedupe, Art/Function split, name sort, empty `ancestorTags`.
- `buildSearchQuery`: art-only, function-only, mixed, deterministic order,
  encoding, no selection, default-query prefix on/off, empty/whitespace default
  query.
- `panel-state`: defaults all false, partially populated stored values, schema
  version, inherited flags never read/written.
- `settings`: default query trimmed; "Use default query" off by default.
- `cache`: fresh/stale/expired, LRU eviction, schema versioning.

### Integration / UI

- Render the panel on a local HTML fixture resembling Scryfall's card page;
  stub `chrome.runtime.sendMessage` and `chrome.storage.local`.
- Assert collapsed by default; expanded panel shows Art, Inherited Art, Function,
  and Inherited Function sections.
- Assert panel and direct section toggles restore before first paint.
- Assert inherited sections always start collapsed, are never written to
  storage, and reset when navigating.
- Assert all tags render as chips with checkboxes; clicking chip label toggles
  the checkbox; selection survives collapsing the section/panel.
- Assert Copy writes the expected space-separated `art:`/`otag:` string,
  including checked inherited tags, with clipboard fallback mocked.
- Assert the enabled default query is prefixed to both Copy and Search, and
  omitted when the checkbox is off or the text box is empty.
- Assert Search navigates to the expected `/search?q=…` URL.
- Assert buttons are disabled with no selection.
- Assert GraphQL failure renders the error state with a Tagger link and no
  partial tag list.
- Assert states: loading, populated, empty, error, stale.
- Assert links have the expected `tagger.scryfall.com` hosts and escaped text.
- Assert the panel is the first child of `.prints`, above the printings content,
  without creating a new flex column.
- Keyboard traversal and `aria` attributes.
- Navigation simulation: change URL + re-dispatch, assert no stale panel and
  that selections reset.

### Manual matrix

| Case | URL / setup | Expect |
| --- | --- | --- |
| Normal card | `/card/woe/1` | panel collapsed above `.prints`, tags fetch silently |
| Placement | `/card/woe/1` | panel directly above `.prints`, prints intact |
| Expand panel | click header | four sections + Copy/Search appear |
| Expand direct section | click "Art tags" | all direct art chips with checkboxes |
| Expand inherited section | click "Inherited Art tags" | all inherited art chips |
| Chip toggle | click chip / checkbox | selection toggles, style updates |
| Copy | check mixed direct + inherited tags | clipboard has `art:… otag:…` string |
| Search | check mixed direct + inherited tags | Scryfall search opens with those tags |
| Default query on | options: `f:commander`, toggle on | Copy/Search start with `f:commander ` |
| Default query off | same text, toggle off | payload has no prefix |
| No selection | expand panel | Copy/Search disabled |
| Persisted layout | expand panel/direct sections, navigate, reload | same open/closed state restored |
| Inherited collapsed | expand inherited section, navigate, reload | inherited section collapsed again |
| Selections reset | check tag, navigate to another card | no tags checked |
| Slugged URL | `/card/woe/1/archon-of-the-wild-rose` | same |
| Localized | `/card/woe/1/es/…` | same tags, correct link |
| Double-faced | a MID/VOW card | front tags; no crash |
| Art series | an art-series card | graceful empty/fallback |
| No tags | a fresh/spoiler card | empty state + Tagger link |
| Huge tag list | card with 50+ art tags | all chips rendered; section scrolls |
| Offline | DevTools offline after first visit | stale tags or offline state |
| Tagger blocked | block `tagger.scryfall.com` | error state, retry works |
| Rapid nav | click through 5 cards quickly | correct panel each time |
| Non-card | `/search`, `/sets` | no panel, no requests |
| Clean profile | fresh install | panel collapsed; works with no prior Tagger visit |

### Live smoke (optional, non-blocking CI)

A Playwright script that loads the built extension, visits one known card, and
asserts the panel contains a known tag. Keep it out of required CI because live
sites change.

---

## 8. Risks & mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Tagger GraphQL is internal and may change without notice | Data layer breaks | Isolate in one client module; show error state; keep bulk-data research (§2.4–2.5) for a future scope decision; monitor after releases |
| Tab relay blocked or Tagger rejects the request | No tags | M0 proved the relay in Chrome/Firefox; keep a typed error + "Open on Tagger"; retry once in a fresh tab |
| Inactive relay tab flashes in the tab strip | UX / intrusive | Open with `active: false`, close in `finally`, serialize jobs; leaving a long-lived worker tab is a future option |
| Scryfall DOM changes (`.prints`, `.toolbox`, link title) | Panel misplaced or not mounted | Multiple anchors, defensive no-op, fixture/integration tests, quick patch release |
| Rate limiting or blocking | Errors, bad citizenship | 24 h cache, single-flight, backoff, no prefetch, low volume |
| Large tag lists | Layout/performance | All chips rendered, section body scrolls, memoised rendering, no observers on the panel |
| Theme/CSS conflicts | Ugly or unreadable panel | `tis-` prefix, inherited colors, visual checks in both themes; Shadow DOM as fallback |
| Clipboard API unavailable/blocked | Copy does nothing | Hidden-textarea fallback, visible error, no extra read permissions |
| Offensive/incorrect community tags | User trust | Link to Tagger moderation; per-tag hiding is a future item, not v1 |
| Persisted layout state goes stale | Wrong panel state after update | Versioned `ui:v1` key, defaults to collapsed on read failure |
| Store review questions about host permissions/internal API | Rejection/delay | Narrow permissions, clear justification, no remote code, privacy statement |
| Scryfall redesigns card pages | Broken extension | Ship fast, keep detection conservative, watch feedback |

---

## 9. Privacy, legal, and store notes

- No accounts, analytics, telemetry, or remote config.
- Tag requests send only `{set, number}` (and the resulting Tagger URL); no
  browsing history or card names typed by the user.
- The Default query is stored locally. It leaves the browser only when the user
  includes it in a Search URL or copies it via Copy.
- Tag data is community-maintained from Tagger; display attribution and a link
  back. Do not imply endorsement by Scryfall or Wizards of the Coast.
- Include the standard "unofficial Fan Content" disclaimer in the README/store
  listing.
- Follow Scryfall's API/data etiquette: send `User-Agent` and `Accept` on every
  `api.scryfall.com` request, identify the client, cache aggressively, and do
  not hammer endpoints.
- Bulk data is provided under the Fan Content Policy; the extension must add
  value rather than repackage/proxy Scryfall data, and must not paywall it.
- Use stable tag `id`s internally. Per-tag hiding (recommended by Scryfall) is
  not in v1; link to Tagger moderation and revisit if needed.
- Clipboard access is write-only and only on an explicit Copy click; the
  extension never reads the clipboard.
- If the GraphQL endpoint is considered off-limits, stop and reassess; the bulk
  index is not in this scope.
- Release etiquette (2026-12-03): do not notify the Scryfall or Tagger
  maintainers before publishing.

---

## 10. Future ideas (explicitly out of v1)

- Show back-face art tags for double-faced cards.
- Tags on search result grids and deck pages.
- Favorites/pins, tag filtering, "find similar tagged cards" actions.
- Firefox and Safari builds, if v1 proves the concept.
- Per-tag hiding/moderation controls and a "select all" action.
- Persisting checked tag selections across navigation or per card.

---

## 11. Open questions

1. **Browser targets:** Is v1 Chrome/Edge only, or must Firefox (and Safari) work
   from day one? This changes manifest, tab-relay permissions, and build tooling.
2. **Data source (researched 2026-12-02):** The official API has no per-card tag
   endpoint, and a bulk index is explicitly a non-goal. Do we accept Tagger
   GraphQL as the only v1 route, or should the project pause and replan if
   official-only data becomes required?
3. **Tag metadata:** Chips show names only, with weight in the tooltip. Should
   annotations/descriptions also appear (tooltip, expandable row, or nowhere)?
4. **Weights:** Should weight be visible (badge/opacity/sort), or only in the
   tooltip/aria label?
5. **Selection persistence:** Checked tags reset on navigation (proposed).
   Should they persist per card or globally? Should Copy use spaces (proposed)
   or newlines?
6. **Double-faced cards:** Front face only (proposed), or also fetch and show
   back-face art tags?
7. **Per-tag hiding:** Currently deferred to keep "all tags" visible. Is that
   acceptable given Scryfall's recommendation, or should a hide control be added
   to v1?
8. **Cache policy:** Is 24 h right? Should stale data always render immediately
   with a background refresh, or only after the TTL expires?
9. **Options scope:** Which settings are genuinely needed in v1? Is an options
   page required at all if defaults are good?
10. **Identity/branding:** Final extension name, icon, store listing text, and
    license. Should the panel be branded "Tagger tags" or "Tags in Scryfall"?
11. **Repo setup:** Preferred tooling (Vite vs WXT), package manager, lint/format
    choice, and whether CI should run on GitHub Actions.
