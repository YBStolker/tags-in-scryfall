# Release 0.1.0

Status: **release candidate** — Chrome/Edge build verified, store submission not
performed.

## Artifact

- `release/tags-in-scryfall-0.1.0.zip`
- Rebuild it with `npm run release:zip`.
- Load it with **Load unpacked** after extracting, or use `dist/` directly after
  `npm run build`.

## Verification (2026-12-03, Chrome 158)

- `npm run test`: 34 passing tests
- `npm run lint`: clean
- `npm run build`: clean
- Fresh Chrome profile: extension loads, panel appears on card pages only
- `/card/woe/1`: 18 direct + 11 inherited tags; panel collapsed by default
- Slugged, localized, double-faced (`mid/2`), and art-series (`awoe/1`) pages work
- Non-card `/search`: no panel
- Full and client-side navigation: one panel, correct current card
- Cache: reload uses cached data; Refresh forces a new relay request
- Offline with cache: stale result shown
- Offline with no cache: error state shown
- Copy with default query: `f:commander art:antler`
- Search: `/search?q=art%3Aantler`
- Options: settings, cache status, cache clear, and debug toggle work
- Store assets and screenshots are present under `store/`

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Cache tag responses and persist panel/settings state locally |
| `scripting` | Run the GraphQL request from a first-party Tagger tab |
| `https://scryfall.com/*` | Mount the panel on card pages |
| `https://www.scryfall.com/*` | Same, including the redirecting host |
| `https://tagger.scryfall.com/*` | Open the sibling Tagger page and read its tags |

No `tabs`, `cookies`, `webRequest`, analytics, or accounts are used.

## Known limitations

- Chrome/Edge only in this release. Firefox is planned as M7; Safari is not
  started.
- Tag retrieval uses Tagger’s internal GraphQL endpoint, not an official
  per-card API.
- An uncached card opens a short-lived inactive Tagger tab; this may flash in the
  tab strip. A long-lived worker tab is a future optimization.
- The direct service-worker transport is not used because it fails CSRF in
  Chrome and Firefox.
- If the relay fails and no cache exists, the panel shows an error rather than a
  partial tag view.
- There is no per-tag hide/moderation control; all tags are shown.
- Cache refresh is 24 hours; there is no periodic background refresh.
- The `v0.1.0` tag predates the current `main`; a new release tag has not been
  created for this rebuild.
- A no-tag card, a 50+ tag list, and a host-specific Tagger block were not
  separately exercised; the offline tests cover the failure path.

## Privacy

See `store/listing.md`. No data is collected; only the card’s set/number is sent
to Tagger. Settings and cache are local. Clipboard writes happen only on an
explicit Copy click.
