# tags-in-scryfall — Open Tasks

Status: M0–M6 are implemented and the Chrome/Edge release candidate exists.
These are the remaining project tasks.

## Repository and release

- [ ] Confirm the `m0/` deletion is intentional, then commit the current
      documentation changes (`AGENTS.md`, `SPECS.md`, `README.md`, `TODO.md`)
      and the deletions, and push.
- [x] Remove stale `m0/` and `PLAN.md` references from the docs; `m0/` and
      `PLAN.md` have been removed.
- [ ] Decide the next version (for example `0.1.1`) because `main` now contains
      UI changes after the `v0.1.0` tag.
- [ ] Rebuild `release/tags-in-scryfall-<version>.zip` from current `main` and
      verify it in a clean Chrome profile.
- [ ] Tag and push the new release, and attach the rebuilt zip to a GitHub
      release.
- [ ] Regenerate `store/screenshots/` after the latest UI changes.
- [ ] Submit the Chrome Web Store listing (copy, screenshots, permissions,
      privacy).
- [ ] Add a GitHub Actions workflow for typecheck, tests, and build.

## Firefox — M7

- [ ] Add a Firefox build target and manifest overrides:
      `browser_specific_settings.gecko.id`, minimum version,
      `background.scripts` fallback, permissions, and Firefox data-collection
      metadata.
- [ ] Add or verify a `browser.*`/`chrome.*` compatibility layer for tabs,
      `scripting`, storage, runtime messaging, and clipboard.
- [ ] Re-run the Tagger-tab relay/CSRF spike in the production Firefox build;
      confirm cookies are applied in the relay tab.
- [ ] Confirm content-script injection and `.prints` placement on Firefox.
- [ ] Verify Firefox behavior: panel/direct open state persists, inherited
      sections reset, chips work, Copy/Search include the default query.
- [ ] Run the full manual matrix on Firefox stable: normal, localized,
      double-faced, art-series, no-tag, offline/stale, cache, Copy/Search,
      options, and navigation.
- [ ] Run `web-ext lint`, build the signed `.xpi`, and submit to AMO.
- [ ] Update README/store notes with Firefox installation and limitations.

## Safari

- [ ] Decide whether Safari is in scope.
- [ ] If yes: build the Xcode host-app wrapper, add an Apple Developer account,
      test Safari permission/cookie behavior, and plan App Store review.
- [ ] If no: record Safari as an explicit non-goal in `SPECS.md`.

## Testing gaps

- [ ] Test a card with no Tagger tags.
- [ ] Test a card with 50+ tags and confirm section scrolling/performance.
- [ ] Test a host-specific Tagger block (`tagger.scryfall.com` unavailable)
      without relying on full browser offline mode.
- [ ] Do a full screen-reader review; basic keyboard/ARIA checks are done.
- [ ] Verify the options popup opens from the toolbar icon in a real unpacked
      build.
- [ ] Re-check long-list focus-ring visibility at both horizontal edges.

## Future features

- [ ] Back-face tags for double-faced cards. Current behavior is front face only
      (`back: false`); changing this needs a product decision and cache-key
      change.
- [ ] A single long-lived hidden Tagger worker tab to avoid opening/closing a
      tab per uncached card.
- [ ] Per-tag hiding/moderation controls.
- [ ] Consume upstream tag localization if Tagger ever exposes it. Do not
      translate tags ourselves.

## Explicit non-goals

Do not schedule these without a new scope decision:

- Direct GraphQL from the background service worker (fails CSRF).
- Partial/meta-description tag fallback.
- Official Scryfall bulk tag data / local bulk index.
- Print tags.
- Translating tag data or UI.
- Notifying Scryfall/Tagger maintainers before releases.
