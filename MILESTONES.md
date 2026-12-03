# tags-in-scryfall — Milestones

Development milestones for the browser extension. Product decisions, research,
architecture, UI details, and tests live in [PLAN.md](PLAN.md); this file owns
the milestone checklists and acceptance criteria.

---

## M0 — Feasibility spike (highest risk first)

- [x] Build the throwaway MV3 spike in [`m0/`](m0/README.md), including the
      Tagger page/token fetch, GraphQL query, anchor report, and debug panel.
- [x] POST the `CardTags` query from the Chrome service worker. Result: **HTTP
      422** — the Tagger session cookie is not applied to the extension request,
      cold or after a direct Tagger visit.
- [x] Add and verify a same-origin **Tagger-tab relay** fallback: it returns 200,
      full direct tags, and `ancestorTags`. `woe/1` gives 18 direct tags
      (13 art / 5 function) and 11 inherited tags.
- [x] Repeat in Firefox 143: direct service-worker POST also returns 422; the
      Tagger-tab relay succeeds with the same counts. Safari is not tested.
- [x] Confirm the `.prints` placement anchor and the `.toolbox` /
      `a[title="Tag card"]` link on: normal card, localized card, double-faced
      card, art-series card, and token. All confirmed in Chrome. (A card with
      no Tagger link was not found; the constructed-URL fallback remains
      unexercised.)
- [x] Re-confirm that the official API still has no per-card tag endpoint, and
      record the data-source decision from [PLAN.md §2.5](PLAN.md#25-is-there-a-better-way-assessment)
      (GraphQL only; bulk mode is a non-goal).

**Result (2026-12-03, Chrome 158 + Firefox 143):** the direct service-worker
transport is not viable in either browser; the Tagger-tab relay works and
opens/closes an inactive tab. **Decision: adopt the tab relay as the v1
transport** (recorded in `PLAN.md`). Safari is untested.

**Acceptance:** met for the chosen transport — full tags render in Chrome and
Firefox via the relay, and the transport decision is recorded. The
no-Tagger-link fallback case was not exercised; Safari is outside the current
scope.

## M1 — Scaffold

- [x] Vite + TS + manifest + icons + scripts (`dev`, `build`, `test`, `lint`).
- [x] Background/content/options entry points load without errors.
- [x] Content script mounts a placeholder panel on `/card/*` only.
- [x] README with load-unpacked instructions.

**Acceptance:** met — `npm run build` produces a loadable `dist/`; the
placeholder mounts as the first child of `.prints` on card pages, does not
appear on `/search`, and the options page + background health check load with no
page errors.

## M2 — Detection & lifecycle

- [x] URL parser + Tagger-link discovery with validation and fallbacks.
- [x] Navigation handling (load, `pageshow`, `popstate`, Turbo/history hooks).
- [x] Idempotent mount/unmount; stale-response guard.
- [x] Unit tests for URL parsing and anchor selection.

**Acceptance:** met — verified in Chrome across full navigations
(`woe/1` → `mid/2`) and simulated client-side transitions; the panel always
shows the current card, only one panel exists, and it is removed on `/search`.
`npm run test` covers URL parsing and anchor selection (part of the test suite).

## M3 — Data layer

- [x] Tagger-tab relay: open an inactive tab, wait for load, execute the
      same-origin GraphQL POST via `scripting`, close the tab in `finally`.
- [x] Serialize relay jobs and single-flight requests per card.
- [x] Normalisation, dedupe, Art/Function grouping, weight sort.
- [x] Inherited tags: union of `ancestorTags`, direct IDs removed, dedupe,
      Art/Function split, name sort.
- [x] Cache (TTL/LRU/stale), single-flight, manual refresh.
- [x] Typed error results and debug logging behind a flag.
- [x] Unit tests with recorded fixtures for all of the above.

**Acceptance:** met — verified in Chrome: first load uses the relay
(`source=graphql`, 18 direct + 11 inherited for `woe/1`), reload uses the cache
without a relay, forced refresh re-fetches, offline refresh serves cached data
marked stale, and a no-cache offline refresh shows the error state. `npm run
test` covers URL/anchors, normalisation/inheritance, cache TTL/LRU, and has 26
passing tests.

## M4 — Panel UI

- [x] Mount as the first child of `.prints` (above the printings) with fallbacks.
- [x] Collapsed-by-default panel; panel + direct-section state always persisted.
- [x] Four expandable sections (Art, Inherited Art, Function, Inherited
      Function); all tags rendered as chips.
- [x] Inherited sections always start collapsed and never write state.
- [x] Chip checkboxes; clicking anywhere on a chip toggles selection.
- [x] Copy (clipboard + fallback) and Search (Scryfall search URL) actions.
- [x] Disabled states for no selection.
- [x] Loading / empty / error / stale / offline states.
- [x] Styling that matches Scryfall; responsive at narrow widths.
- [x] Keyboard + screen-reader pass; no layout shift.
- [x] Long chip lists scroll inside the section without truncation.

**Acceptance:** met — verified in Chrome: panel starts collapsed with 13/10/5/1
chips across the four sections; selecting chips enables Copy/Search; Copy
produced `art:antler otag:evasion`; Search opened
`/search?q=art%3Aantler`; reload restored the open panel and direct sections
while resetting both inherited sections; basic keyboard focus/Enter/Space
interaction and ARIA wiring were verified. `npm run test` now has 32 passing
tests; lint and build pass.

## M5 — Options & polish

- [x] Options page with Default query text box, "Use default query" checkbox,
      cache controls, and debug toggle.
- [x] Default query changes persist and are prefixed to Copy/Search in open
      tabs immediately.
- [x] Icon set, store screenshots, short + long descriptions.
- [x] Privacy statement ("no data collected; only set/number sent to Tagger;
      clipboard is written only when Copy is pressed").

**Acceptance:** met — options save to `settings:v1`; the placeholder is
`f:commander id:naya`; enabling the default query changed Copy to
`f:commander art:antler` in an already-open card tab; cache status and clear
work; after clearing, Refresh returned to `source=graphql`; debug logging
persists. Store assets are in `store/` (screenshots, listing copy, permissions,
privacy). `npm run test` now has 38 passing tests; lint and build pass.

## M6 — Verification & release

- [x] Full unit suite green; typecheck; lint.
- [x] Core manual matrix in [PLAN.md §7](PLAN.md#7-testing-plan) on Chrome
      stable; edge cases not exercised are listed in `RELEASE.md`.
- [x] Store zip, permission justifications, version 0.1.0.
- [ ] Tag a release — blocked: the project is not a git repository. Release
      artifact and known limitations are documented in `RELEASE.md`.

**Acceptance:** release candidate validated in a clean Chrome profile; no P1
bugs found; 38 tests, lint, and build pass. Git tagging remains because the
repository has not been initialized.

## M7 — Firefox support (post-Chromium)

Prerequisite: the Chrome v1 release passes M6.

- [ ] Spike the Tagger GraphQL/CSRF flow from a Firefox MV3 background context
      with host permissions: confirm the session cookie is sent and the POST
      returns 200. If it does not, stop and reassess — do not substitute a
      partial view or a bulk index.
- [ ] Add a Firefox build target with manifest overrides:
      `browser_specific_settings.gecko.id`, minimum Firefox version, background
      entry (service worker vs event page depending on version), permissions,
      and content scripts.
- [ ] Add a browser adapter/polyfill for `browser.*`/`chrome.*`, storage,
      runtime messaging, and clipboard; remove Chrome-only assumptions.
- [ ] Confirm content-script injection and `.prints` placement on Firefox.
- [ ] Verify unchanged behavior: panel/direct state persists, inherited sections
      always start collapsed, chips and Copy/Search work, default query applies.
- [ ] Run the full manual matrix on Firefox stable: normal/localized/DFC cards,
      no-tag and huge-tag cases, offline, Tagger blocked, rapid navigation, and
      clean profile.
- [ ] Lint/package with `web-ext`, build the signed `.xpi` for AMO, and document
      the release/install steps.
- [ ] Update README/store notes with Firefox permissions and limitations.

**Acceptance:** the Firefox build installs, renders full tags, copies/searches
correctly, persists the same layout state as Chromium, resets inherited sections
on navigation, and has no Chrome-only runtime errors; a signed AMO package is
ready.

Rough effort: M0 0.5–1 d, M1 0.5 d, M2 0.5 d, M3 1–1.5 d, M4 1 d, M5 0.5–1 d,
M6 1 d (≈5–7 dev days). M7 Firefox ≈2–4 d. There is no bulk-index milestone
(see [PLAN.md §3.9](PLAN.md#39-explicit-non-goal-official-bulk-index-mode)).
