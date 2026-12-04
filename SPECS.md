# tags-in-scryfall — Specification & Decision Record

This file records the product, technical, and UI choices made for this project.
It is the decision log; [TODO.md](TODO.md) and [RELEASE.md](RELEASE.md) contain
the remaining work and release verification.

---

## 0. Verified research results

Checked against the live sites on 2026-12-02/03 unless noted.

### Scryfall card page

- URL shape: `https://scryfall.com/card/{set}/{number}[/{lang}][/{slug}]`.
- The page contains an existing “Open on Scryfall Tagger” link, but the
  extension neither reads nor modifies it; Tagger URLs are constructed from the
  parsed set/number.
- The printings block is `div.prints`.
- `.prints` is a flex column in Scryfall's card layout. Inserting a sibling
  creates an unwanted column; the panel must be inserted inside `.prints`.
- Verified anchors on normal, localized, double-faced, art-series, and token
  pages. The no-Tagger-link fallback was not exercised at M0.

### Tagger page

- URL shape: `https://tagger.scryfall.com/card/{set}/{number}[/back]`.
- The body is a JavaScript app shell; tags are not in the HTML.
- The server-rendered `meta description`/`og:description` contains a capped
  preview (for example “and 9 more”). It is **not used**: it loses slugs,
  weights, and descriptions, so partial data is unacceptable.
- The page/tab is still loaded in the relay so the token and session are
  first-party.

### Tagger GraphQL and CSRF

- Endpoint: `POST https://tagger.scryfall.com/graphql`.
- Requires `X-CSRF-Token` from `<meta name="csrf-token">` plus the
  `_scryfall_tagger_session` cookie (`Secure; HttpOnly; SameSite=Lax`).
- A valid token without the cookie returns
  `422 {"success":false,"message":"invalid authenticity token"}`.
- M0 result (Chrome 158 and Firefox 143): a direct service-worker POST returned
  422, both cold and after visiting Tagger. Rewriting the cookie as
  `SameSite=None` did not help; a DNR attempt to set the `Cookie` header also
  did not help.
- The same-origin Tagger-tab relay returned 200 with full tags and
  `ancestorTags`.
- `tag.category` was `false` on every observed tag; grouping uses
  `namespace`/`type`.
- Weights are uppercase in GraphQL (`VERY_STRONG`, `STRONG`, `MEDIAN`, `WEAK`);
  bulk data uses lowercase.
- Inherited/ancestor tags have no tagging weight.
- Example hierarchy: `gives flying` inherits `gives evasion`; `rose` inherits
  `flower` and `plant`.
- Tagger tag permalinks exist at
  `https://tagger.scryfall.com/tags/{namespace}/{slug}`, but chips do not link
  to them because clicking toggles selection.
- `back: false` returns the front face only. For `mid/2`, front returned 27
  direct tags; `back: true` returned 31, including extra back-face art tags.

### Official Scryfall API and bulk data

- `/docs/api`, `/docs/api/cards`, `/docs/api/tags`, and `/docs/api/bulk-data`
  were checked.
- The official API exposes tags as bulk data only; there is no per-card tag
  endpoint.
- Card objects have no `tags` field. `?include_tags=true` is ignored.
  `/cards/{id}/tags` and `/tags/{id}` return 404.
- Bulk files are daily gzipped JSONL:
  - Art Tags: ~13.6 MB compressed, ~43 MB JSONL, 11,874 tags, 518,414
    taggings, 54,184 illustrations (~9.6 tags/card).
  - Oracle Tags: ~6.1 MB compressed, ~18 MB JSONL, 4,609 tags, 241,897
    taggings, 36,575 oracle IDs (~6.6 tags/card).
- Join keys: `illustration_id` for art tags, `oracle_id` for oracle tags.
- A bulk spot check for WOE #1 matched the GraphQL result (13 art + 5 oracle
  tags).
- A local bulk index would need ~20 MB download, ~30–40 MB IndexedDB, a 2–5 s
  build, plus a card-API lookup for IDs. It is a non-goal.
- Undocumented `/private/tags/oracle` and `/private/tags/illustration` endpoints
  exist (~87 MB combined JSON, unweighted IDs, no per-card route) but are
  larger, less complete, and less stable. They are not used.
- `api.scryfall.com` requests require `User-Agent` and `Accept` headers; the
  extension does not call the public API at runtime.

### Research conclusion

There is no official per-card tag API. Tagger GraphQL via the tab relay is the
only practical complete per-card source; the meta preview and bulk index are
explicitly rejected as v1 fallbacks.

## 1. Product scope

- Published name: **Tags in Scryfall**.
- Show Scryfall Tagger tags directly on Scryfall card detail pages.
- Insert a collapsible **Tagger tags** panel above the printings block.
- Tag data is read-only; the extension does not create, edit, or moderate tags.
- No accounts, analytics, telemetry, or remote configuration.
- No Scryfall or Tagger login integration.
- Chrome/Edge are the v1 targets. Firefox is planned for M7; Safari is not
  started.
- No Scryfall/Tagger maintainer notification is performed for releases.

## 2. Data source and transport

- The official Scryfall API has **no per-card tag endpoint**. Tags are available
  only as bulk data, using that to retrieve per-card tags is a non-goal.
- The complete per-card data source is Tagger's internal GraphQL endpoint:
  `POST https://tagger.scryfall.com/graphql`.
- The direct service-worker request fails with `422 invalid authenticity token`
  because the Tagger session cookie is not applied.
- **Chosen transport: Tagger-tab relay.** The background service worker opens an
  inactive `tagger.scryfall.com/card/{set}/{number}` tab, waits for load, runs
  the GraphQL request from that first-party context via `scripting`, then closes
  the tab.
- Relay jobs are serialized; only one relay tab is open at a time.
- A relay is retried once on `422`, then fails with a typed error.
- The tab is closed in a `finally` path on every success/failure.
- The background service worker owns the cache and single-flight coordination;
  the actual GraphQL call runs in the Tagger tab.

### Query

- `cardBySet(set, number, back: false)`.
- Requests all `taggings` (`weight` plus tag `id`, `name`, `slug`, `namespace`,
  `description`) and each tag's `ancestorTags` (`id`, `name`, `slug`,
  `namespace`, `description`).
- No pagination or per-card limit is applied.
- Only the **front face** is fetched. Back-face tags (`back: true`) are not
  fetched, and flipping a DFC on Scryfall does not trigger a refetch.
- Cache keys contain only set/number, not a face dimension.

## 3. Tags and normalization

- Direct tags come from `taggings`.
- Inherited tags are the union of `ancestorTags` from all direct taggings,
  excluding IDs already directly tagged, deduplicated by tag ID.
- Namespaces:
  - `artwork` → Art tags / Inherited art tags
  - `card` → Function tags / Inherited function tags
- Printing tags and unknown namespaces are ignored.
- Direct tags are sorted by weight (`VERY_STRONG`, `STRONG`, `MEDIAN`, `WEAK`)
  then name.
- Inherited tags are sorted by name.
- Direct tags keep weight; inherited tags have `weight: null`.
- Tag weights are used for sorting only and are **not displayed**.
- Tag `category` and `type` are ignored; `namespace` drives grouping.
- Tag `id` is the internal stable key; slugs are the user-facing label.
- Tags display their **slug**, not their display name.
- Descriptions are fetched and retained. Chip hover tooltips show the raw
  description (Markdown is not rendered), or `<no description>` when absent.
- No Tagger tag permalinks are used; chips toggle selection.
- All tags are rendered; there is no “show first N” truncation. Long lists
  scroll inside the section.
- Checked-chip selections reset on navigation and are not persisted.

## 4. Page detection and placement

- Parse `/card/{set}/{number}` from the pathname; localized and slugged URLs are
  supported.
- Construct the Tagger card URL from the parsed set/number; Scryfall's existing
  “Open on Scryfall Tagger” link is neither read nor modified.
- Insert the panel as the **first child of `.prints`**, above the printings
  content. Do not create a sibling column.
- Fallback placement if `.prints` is missing: fixed/floating panel.
- No panel and no tag request on non-card routes.

## 5. Navigation lifecycle

- Re-check location on load, `pageshow`, `popstate`, `hashchange`, Turbo/PJAX
  events, Navigation API events, title changes, and a 1-second fallback check.
- Remount when the card changes; remove the panel on non-card routes.
- Exactly one panel exists at a time.
- A generation counter discards stale async responses.
- Panel and direct-section open state is restored from storage; inherited
  sections always start collapsed and never persist.

## 6. Panel UI

### Structure

- Collapsed by default; header toggles the body.
- Four expandable sections in this order:
  1. Art tags
  2. Inherited art tags
  3. Function tags
  4. Inherited function tags
- Inherited sections are hidden while their parent Art/Function section is
  collapsed. They remain collapsed when revealed.
- No “Tagger: …” line, no query preview, and no footer Tagger link.
- Chips are selectable labels with native checkboxes.
- No per-tag links or per-tag hide controls.

### Copy / Search

- Selecting chips enables **Copy** and **Search**; no selection disables both.
- Tokens are built from slugs in section order:
  `art:<slug>` for Art/Inherited art, `otag:<slug>` for Function/Inherited
  function.
- Copy writes the space-separated query to the clipboard. A hidden-textarea
  fallback is used if the Clipboard API fails. The button briefly shows
  “Copied”; failure shows a notice.
- Search opens
  `https://scryfall.com/search?q=<encodeURIComponent(query)>`.
- Copy and Search have independent “Use default query” toggles. Each enabled
  action prefixes the trimmed default query; the other action is unaffected.
- The actual query text is not displayed in the panel.
- Refresh forces a new relay request; normal cache hits skip the relay.

### States

- Loading: “Loading tags…”.
- Empty: sections show “No tags”; a no-tag card shows a notice.
- Error: retryable error message; never a partial tag list.
- Stale: cached data is shown with a cached notice.
- Cache clear forces a refetch.
- Tab/load timeout, blocked injection, `422`, `429/5xx`, malformed response, and
  offline all end in a clear error or stale-cache state.
- Accessibility: native buttons with `aria-expanded`/`aria-controls`, native
  checkboxes in labels, visible focus rings, and `role="status"` feedback.

### Visual design

- Panel background and text color match `.card-text`: white background,
  `#16161d` text.
- Typography matches Scryfall:
  - Title: Lato, 16px, 700, 20px line-height.
  - Everything else: Lato, 15px, 400, 18px line-height.
- Border matches the oracle text box:
  - Top: `3px solid #000`
  - Sides/bottom: `1px solid rgba(0, 0, 0, 0.25)`
  - Radius: `4px`
- Accent colors use Scryfall purple shades: `#551a8b`, `#3b1260`, and
  translucent `rgba(85, 26, 139, …)`.
- Header and section chevrons are both 15px.
- Horizontal separators span the full panel width and stop at the inner border;
  content padding is compensated so text/buttons/chips do not move.
- Tag lists have padding so the focus ring on the last-clicked chip is not
  clipped.
- Section spacing is intentionally tight (`gap: 0`; small toggle/body padding).
- Section labels include tag counts.
- The action row wraps at narrow widths; the panel remains usable in the
  prints column.

## 7. State and settings

- UI state: `chrome.storage.local` key `ui:v1`
  - `panelOpen`
  - `artOpen`
  - `functionOpen`
- Inherited section open flags are transient and never stored.
- Settings: `chrome.storage.local` key `settings:v1`
  - `defaultQuery` (default empty)
  - `useDefaultQueryForCopy` (default off)
  - `useDefaultQueryForSearch` (default off)
  - `debug` (default off)
- Legacy `useDefaultQuery` is migrated to both new toggles when the new fields
  are absent.
- Default query placeholder: `f:commander id:naya`.
- Settings changes apply to open tabs via `chrome.storage.onChanged`.
- Options page controls:
  - Default query
  - Use default query for Copy
  - Use default query for Search
  - Cache status
  - Clear tag cache
  - Debug logging
- Clicking the toolbar icon opens the options page in a 560×720 popup window,
  reusing the existing options HTML/JS; an existing options window is focused.
- The options UI is also available through Chrome's extension details; the
  manifest uses `open_in_tab: false`.

## 8. Cache

- `chrome.storage.local`, key prefix `v1:tags:`.
- 24-hour TTL.
- LRU eviction above 500 entries or ~5 MB.
- Fresh cache avoids the relay.
- On relay failure, stale cached data is served marked stale.
- No periodic background refresh; refresh is on demand.
- Single-flight per card and serialized relay jobs.
- No prefetching or crawling.
- Cache schema versioning invalidates incompatible entries.
- Cached results record `fetchedAt`; stale fallback uses the same entry.

## 9. Permissions and privacy

- Permissions: `storage`, `scripting`.
- Host permissions: `scryfall.com`, `www.scryfall.com`,
  `tagger.scryfall.com`.
- No `tabs`, `cookies`, `webRequest`, analytics, or accounts.
- Only the card's set/number is sent to Tagger.
- Settings and cache stay local.
- Clipboard access is write-only and only on an explicit Copy click.
- Tag data is attributed to Scryfall Tagger; the extension is unofficial and
  not endorsed by Scryfall or Wizards of the Coast.
- Include the Wizards of the Coast Fan Content disclaimer in release/store
  copy.
- Use tag `id` internally as the stable key; slugs are display/query values.
- Render fetched tag text with `textContent`/DOM APIs, never `innerHTML`.
- No remote code, `eval`, or dynamically loaded scripts.
- Do not imply Scryfall/Wizards endorsement or misuse their names/logos.
- Do not paywall, repackage, or proxy Scryfall data; the extension must add
  value.

## 10. Non-goals

- Downloading, indexing, or bundling official Scryfall tag bulk data.
- Showing a truncated/partial meta-description tag list.
- Translating tag names, tag data, or extension UI. Consume upstream
  localization only if it becomes available.
- Per-tag hiding/moderation controls.
- Back-face tag display for double-faced cards.
- Print tags / printing tag sections.
- Editing or moderating tags.
- Tags on search result grids, deck pages, or collection pages.
- Favorites/pins, tag filtering, “find similar tagged cards”, or select-all.
- Persisting checked-chip selections across navigation.
- Configurable panel position/placement.
- Safari support.
- Notifying Scryfall/Tagger maintainers before release.

## 11. Tooling and release

- TypeScript strict mode.
- Vite + `@crxjs/vite-plugin`.
- Vitest for unit/UI tests.
- ESLint flat config.
- npm and Node 20+.
- Build output: `dist/`. Load `dist/`, not the project root.
- `npm run release:zip` builds `dist/` and writes the upload ZIP to
  `release/tags-in-scryfall-<version>.zip` with `manifest.json` at its root.
- Source layout:
  - `src/background/` — relay, cache, message handling
  - `src/content/` — detection, anchors, panel UI/state, visibility helper
  - `src/options/` — options page
  - `src/shared/` — URL parsing, messages, settings, query building,
    normalization, types
  - `public/icons/` — extension icons
  - `store/` — listing copy, screenshots, permissions, privacy
- Placeholder icons in `public/icons/`.
- Store copy, screenshots, permissions, and privacy notes in `store/`.
- Version: `0.1.0`.
- Public repository: <https://github.com/YBStolker/tags-in-scryfall>.
- Release tag `v0.1.0` and GitHub release artifact exist.
- CI is planned (typecheck, tests, build) but not yet implemented.
- Known limitations are recorded in [RELEASE.md](RELEASE.md).

## 12. Verification strategy

- Unit tests cover URL parsing, anchor discovery, normalization/inheritance,
  cache TTL/LRU/stale, settings, query construction, panel state, and
  inherited-section visibility. Current suite: 34 tests.
- Integration/UI checks cover panel states, chips, Copy/Search, options live
  updates, and inherited-section visibility.
- Browser automation can use Playwright with a persistent context; dedicated
  Firefox checks use WebDriver/geckodriver when available.
- Manual matrix: normal, slugged, localized, double-faced, art-series, no-tag,
  large tag list, offline/stale, blocked Tagger, rapid navigation, non-card
  routes, settings, and a clean browser profile.
- A clean Chrome profile is the release smoke test.
- Live Tagger/Scryfall tests are optional and not required in CI.

## 13. Risks and mitigations

- Tagger's internal GraphQL can change: isolate it, show a retryable error, and
  keep the relay adapter small.
- The relay tab can flash in the tab strip: open it inactive, close it in
  `finally`, and serialize jobs.
- Scryfall DOM changes can break placement: parse `/card/{set}/{number}`
  defensively and keep the `.prints` lookup and unit tests.
- Rate limiting or blocking: 24-hour cache, single-flight, backoff, no
  prefetching.
- Large tag lists: render all tags but scroll each section.
- CSS/theme conflicts: scope styles with `tis-`, match Scryfall's computed
  styles, and avoid `!important`.
- Offensive/incorrect community tags: link to Tagger moderation; per-tag hiding
  is deferred.
- Store review: narrow permissions, no remote code, local-only data, and a
  clear privacy statement.
- DFC back-face tags are not shown; changing that requires a product decision
  and cache-key change.
- Safari compatibility and distribution remain unstarted.
