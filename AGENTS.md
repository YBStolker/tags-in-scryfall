# AGENTS.md — Working on tags-in-scryfall

Project-specific instructions for coding agents. Read this before changing code.

## 1. Read the decision record first

Read these in order:

1. [`SPECS.md`](SPECS.md) — the current product, architecture, and UI decisions.
2. [`TODO.md`](TODO.md) — remaining tasks and verification gaps.
3. [`RELEASE.md`](RELEASE.md) — release status and known limitations.

`SPECS.md` is authoritative when documents disagree. If you make a product or
architecture decision, update `SPECS.md` in the same change.

## 2. Project summary

A browser extension that shows Scryfall Tagger tags on Scryfall card detail
pages.

Current product behavior:

- Detects `/card/{set}/{number}` pages.
- Resolves the sibling Tagger page.
- Fetches complete direct + inherited tags through a Tagger-tab relay.
- Renders a collapsible panel above the printings block.
- Provides selectable tag chips, Copy, Search, Refresh, and options.
- Caches tag responses for 24 hours.

Chrome/Edge is the v1 target. Firefox is planned as M7. Safari is not started.

## 3. Commands

Use npm and the checked-in lockfile.

```sh
npm install
npm run dev        # Vite/CRXJS dev server
npm run build      # tsc --noEmit && vite build
npm run test       # Vitest
npm run lint       # ESLint
```

Before reporting completion, run at least:

```sh
npm run lint
npm run test
npm run build
```

## 4. Critical: load `dist/`, not the project root

The root `manifest.json` is the CRXJS source manifest. It points at TypeScript
sources and at icons that only exist after the build.

- Build first: `npm run build`.
- In `chrome://extensions`, load unpacked from `dist/`.
- Loading the project root causes errors such as
  `Could not load icon 'icons/16.png'`.

## 5. Architecture: do not regress the transport

The official Scryfall API has no per-card tag endpoint. Tags come from Tagger's
internal GraphQL endpoint.

**Required transport: Tagger-tab relay.**

1. Background receives `GET_CARD_TAGS`.
2. It checks the cache.
3. If needed, it opens an inactive
   `https://tagger.scryfall.com/card/{set}/{number}` tab.
4. It runs the GraphQL POST from that tab via `scripting`.
5. It closes the tab in `finally`.
6. It normalizes, caches, and returns the result.

Rules:

- Do **not** switch back to a direct service-worker GraphQL fetch. It fails
  CSRF with `422`.
- Do **not** add `cookies`, `tabs`, or `webRequest` permissions to work around
  the cookie problem without an explicit decision and a `SPECS.md` update.
- Serialize relay jobs; never open many Tagger tabs at once.
- Retry once on `422`, then return a typed error.
- Keep the tab relay close path in `finally`.
- Do not add a partial/meta-description fallback. If full tags cannot load,
  show an error with a Tagger link.
- Bulk-data indexing is a non-goal.
- Front face only: the query uses `back: false`. Do not silently add back-face
  fetching; that is a product decision.

## 6. Data and cache rules

- Cache key: `v1:tags:{set}:{number}`.
- TTL: 24 hours.
- LRU eviction above 500 entries or about 5 MB.
- Fresh cache avoids the relay.
- Failed relay serves stale cache marked stale.
- Single-flight per card.
- No periodic background refresh, prefetching, or crawling.
- Keep descriptions in the normalized tag objects; the UI uses them as
  tooltips.
- Normalize:
  - `artwork` → Art tags
  - `card` → Function tags
  - printing/unknown namespaces ignored
- Inherited tags are the union of `ancestorTags`, excluding direct-tag IDs,
  deduped, split by namespace, sorted by name.
- Direct tags sort by weight then name.
- Chips display **slug**, not display name.

## 7. Page detection and panel placement

- Parse the first two path segments after `/card/`.
- Prefer the existing Tagger toolbox link:
  `.toolbox-links a[href^="https://tagger.scryfall.com/card/"]` or
  `a[title="Tag card"]`.
- Validate host and set/number match; otherwise construct the URL.
- **Never modify** Scryfall's “Open on Scryfall Tagger” link.
- Insert the panel as the **first child of `.prints`**. Do not insert it as a
  sibling; that creates a new flex column.
- Fallback to a floating panel only if `.prints` is missing.
- Keep navigation handling: events, Navigation API, title observer, and the
  fallback interval.
- Keep one panel, use the generation counter to discard stale responses, and
  remove the panel on non-card routes.

## 8. UI and interaction rules

- Panel starts collapsed; panel + direct Art/Function open state persist in
  `ui:v1`.
- Inherited sections always start collapsed and are never persisted.
- Inherited Art is hidden while Art is collapsed; same for Function.
- Inherited Art/Function are revealed when their parent is expanded, still
  collapsed initially.
- Section order: Art, Inherited art, Function, Inherited function.
- Chips are labels with native checkboxes; clicking anywhere toggles.
- Chip tooltip: description, or `<no description>`.
- No `Tagger:` line, no query preview, no footer Tagger link, no per-tag link.
- No per-tag hiding/moderation UI in v1.
- Copy/Search:
  - Tokens: `art:<slug>` for artwork, `otag:<slug>` for card.
  - Section order.
  - Disabled when no chips are checked.
  - Default query has independent Copy/Search toggles.
  - Search uses `/search?q=<encoded query>`.
  - Clipboard writes only on an explicit Copy click.
- Do not translate tag data or UI. Consume upstream localization only if it
  becomes available.
- UI colors, fonts, borders, and spacing are recorded in `SPECS.md`; keep them
  consistent with Scryfall.
- Keep the panel background/text matching `.card-text`, the thick-top/thin-side
  border, purple accents, full-width separators, and unclipped focus rings.
- Scope CSS with `tis-`. Avoid `!important` and avoid changing Scryfall layout
  outside the panel.

## 9. Settings and options

- Settings key: `settings:v1` in `chrome.storage.local`.
  - `defaultQuery`
  - `useDefaultQueryForCopy` (default off)
  - `useDefaultQueryForSearch` (default off)
  - `debug` (default off)
- Placeholder: `f:commander id:naya`.
- Options changes apply live to open tabs via storage changes.
- Clicking the toolbar icon opens the existing options page in a popup window.
- Reuse the options HTML/JS; do not create a second settings implementation.
- Cache status and clear-cache calls go through the background.
- Debug logging is behind the stored setting.

## 10. Permissions and privacy

Allowed permissions:

- `storage`
- `scripting`
- Host permissions for `scryfall.com`, `www.scryfall.com`,
  `tagger.scryfall.com`

Do not add `tabs`, `cookies`, `webRequest`, analytics, accounts, remote code,
or telemetry. Only the card's set/number leaves the browser. Settings and cache
stay local. Never commit tokens, cookies, or credentials.

## 11. Testing expectations

- Unit tests live beside source as `*.test.ts`.
- Add or update tests for pure logic changes.
- For UI/layout changes, verify in a real browser with the built `dist/`.
- Useful browser checks:
  - Panel mounts as `.prints` first child on `/card/woe/1`.
  - Panel absent on `/search`.
  - Full and client-side navigation update the card.
  - Copy output matches selected slugs and default query.
  - Search URL is correct.
  - Inherited section visibility follows its parent.
  - Cache hit, stale fallback, and error state.
- A fresh Chrome profile is the best release smoke test.
- Live Tagger/Scryfall tests are optional and not required in CI.

## 12. Documentation and release hygiene

- Update `SPECS.md` for decisions; update `README.md` for user-facing behavior.
- Update `TODO.md` when tasks are completed or new gaps are found.
- Keep `RELEASE.md` current for release artifacts and known limitations.
- Do not commit `dist/`, `node_modules/`, `release/`, or `.obsidian/`; they are
  git-ignored.
- Do not commit, tag, or push unless the user explicitly asks.
- Do not create a GitHub release unless asked.
- Existing release artifact: `release/tags-in-scryfall-0.1.0.zip` (ignored).
- If a release is requested, rebuild, verify the zip in a clean profile, and
  follow `RELEASE.md`.

### Commit rules

- **Only commit when explicitly asked.** Implementing a change is not permission
  to commit or push it.
- Before staging, inspect `git status` and `git diff`. Know exactly what is
  being committed.
- Run `npm run lint`, `npm run test`, and `npm run build` before committing. If
  checks fail, fix them or report the failure instead of committing broken code.
- Stage exact paths (`git add path/to/file`). Do not use `git add .` or
  `git add -A` unless every change has been reviewed and is part of the task.
- Never include unrelated, pre-existing, or user-authored changes. If the
  working tree mixes tasks, commit only the requested files and report the rest.
- Do not commit generated or ignored files: `dist/`, `node_modules/`,
  `release/`, `.obsidian/`, logs, or editor workspace files. Do not commit
  agent/editor files such as `CLAUDE.md` unless the user explicitly asks.
- Never commit secrets: tokens, cookies, credentials, session data, or secrets
  in logs/screenshots. Scan the staged diff if in doubt.
- Make one logical change per commit. Keep code, tests, and directly related
  documentation together; avoid mixing unrelated cleanup.
- Use an imperative subject, roughly 72 characters or fewer, e.g.:
  - `Fix inherited section visibility`
  - `Add tag description tooltips`
  - `Open options from toolbar icon`
- Add a blank line and short bullet points when the change is not obvious. The
  body should explain behavior, not repeat the diff.
- Do not amend, squash, rebase, force-push, or rewrite published history unless
  the user explicitly asks.
- Do not bypass hooks with `--no-verify` or disable signing without permission.
- After committing, verify `git status` and report the commit hash. Push only if
  asked, and push to the existing configured remote/branch.
- Commit or push only after the requested behavior is implemented and verified.
  Do not create WIP commits unless the user asks for one.

## 13. Feature and bugfix workflow

### Before coding

- Read `SPECS.md` and the relevant parts of `TODO.md`.
- Restate the requested behavior and acceptance criteria to yourself. If the
  request is ambiguous, ask before implementing.
- Inspect the existing implementation, tests, and docs. Follow established
  patterns instead of introducing a parallel design.
- For every feature and bugfix, if possible, write a failing test you intend to make pass.
- For a non-trivial feature, list the files and tests you expect to touch.
- Do not expand scope with unrequested refactors, dependency changes,
  permissions, or UI redesigns.

### Bugfixes

- Reproduce the bug first with a failing test or concrete browser steps.
- Identify the root cause before editing. Do not patch only the visible symptom.
- Add a regression test when practical.
- If the bug cannot be reproduced, report what was tried and what evidence is
  missing instead of guessing.
- Verify the fix against the original reproduction and nearby cases.

### Features

- Map the feature onto the existing architecture before writing code.
- Prefer extending existing modules over creating new ones.
- Check the impact on:
  - cache keys and stale data
  - panel/direct/inherited state
  - navigation and stale async responses
  - double-faced cards and front-face-only behavior
  - options/settings live updates
  - Chrome/Edge behavior and planned Firefox compatibility
- Do not add dependencies or permissions unless they are necessary and the
  decision is recorded in `SPECS.md`.
- Write a failing test that covers the core of the added functionality.
- Keep all new UI inside the `tis-` namespace and consistent with the existing
  panel rules.

### Implementation rules

- Make the smallest coherent change that satisfies the request.
- Handle loading, empty, error, stale, and offline paths where relevant.
- Preserve existing transport invariants:
  - Tagger-tab relay only
  - one tab per relay, serialized and closed in `finally`
  - no direct service-worker GraphQL
  - no partial/meta fallback
  - `back: false` unless a product decision changes it
- Version/normalize storage changes; do not break existing `ui:v1`,
  `settings:v1`, or `v1:tags:` data.
- Reuse the options HTML/JS and existing settings/cache messages.
- No dead code, temporary debug output, `console.log` noise, or commented-out
  experiments. Debug logging must stay behind the stored debug setting.
- Delete code that is made obsolete by the change you are implementing.
- Never render fetched data with `innerHTML`; use `textContent` and validated
  URLs.
- Do not commit secrets or credentials.

### Code comments

- Prefer clear names, types, and small functions over comments. Do not narrate
  what the code already says.
- Comment **why**, not **what**: document non-obvious constraints, invariants,
  browser/Scryfall quirks, workarounds, security decisions, and surprising
  behavior.
- Useful examples in this project:
  - why the Tagger request must run in a first-party tab
  - why `.prints` is a flex column and the panel must be its first child
  - why inherited sections are transient and hidden with their parent
  - why tag-list padding exists for focus rings
  - why cache entries are served stale after a relay failure
- Keep comments next to the code they describe. Update or delete them when the
  code changes; stale comments are bugs.
- Use JSDoc for exported functions only when the contract, side effects, or
  constraints are not obvious from the signature.
- Do not add comment banners, author tags, dates, changelog notes, or commented-
  out code. Use git history for that.
- Do not add a comment to every line or restate the implementation. Avoid noise.
- Do not leave `TODO`/`FIXME` comments for work that is not tracked; add the
  task to `TODO.md` instead, or reference an existing tracked task.
- `eslint-disable` or similar suppressions require a short comment explaining
  why the suppression is necessary.
- Comments must be accurate; never leave a comment claiming behavior the code
  does not implement.
- Never put secrets, tokens, cookies, or sensitive data in comments.

### Verification

- Add or update unit tests for pure logic.
- Add UI/integration checks for behavior and layout changes.
- Run:

```sh
npm run lint
npm run test
npm run build
```

- For UI changes, load the built `dist/` in a real browser and check:
  - placement and layout
  - keyboard/focus behavior
  - Copy/Search output
  - inherited-section visibility
  - cache/stale/error states when relevant
- Do not claim something works unless it was run, tested, or inspected.

### Documentation and completion

- Update `SPECS.md` when a product/architecture/UI decision changes.
- Update `TODO.md` when a task is completed or a new gap is found.
- Update `README.md` for user-facing behavior.
- Update `RELEASE.md` for release-affecting changes.
- Review the final diff for unrelated edits and generated files.
- Commit or push only if the user explicitly asks, following the commit rules.
- Stop when the requested behavior is implemented and verified. Report
  remaining risks or ideas instead of implementing them unasked.

### Definition of done

- The requested behavior works.
- Regression/feature tests exist where practical.
- Lint, tests, and build pass.
- UI changes were checked in a browser with `dist/`.
- Relevant docs are updated.
- No unrelated files or unrequested scope were changed.

## 14. Working style

- Inspect existing files before changing them.
- Keep changes minimal and consistent with the existing TypeScript/DOM patterns.
- Never use fetched tag data with `innerHTML`; use `textContent` and validated
  URLs.
- Avoid broad refactors unless they are required by the task.
- Do not overwrite user work or unrelated files.
- Stop when the requested behavior is implemented and verified. Report further
  ideas instead of implementing them unasked.
