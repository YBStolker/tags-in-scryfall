# Tags in Scryfall

Browser extension that shows Scryfall Tagger tags on Scryfall card pages.

Current state: **M6 release candidate**. The extension detects card pages,
fetches direct + inherited tags through the Tagger-tab relay, caches them,
renders the collapsible chip panel, exposes query/cache/debug settings, and has
a verified Chrome/Edge build artifact.

See [SPECS.md](SPECS.md) for the decision record and [TODO.md](TODO.md) for
remaining work. Store copy, screenshots, and permissions are in
[`store/listing.md`](store/listing.md); the privacy policy is in
[`PRIVACY.md`](PRIVACY.md). Release verification and known limitations are in
[`RELEASE.md`](RELEASE.md).

## Requirements

- Node.js 20+
- npm

## Install

```sh
npm install
```

## Build

```sh
npm run build
```

The build runs `tsc --noEmit` and then Vite/CRXJS, producing `dist/`.

> **Load `dist/`, not the project root.**
> The root `manifest.json` points at TypeScript source and at `icons/*`, which
> only exist in the built extension. Loading the root produces errors such as
> `Could not load icon 'icons/16.png'`.
>
> The placeholder icons are generated in `public/icons/` and copied to
> `dist/icons/` by the build.

## Release artifact

Build the production extension and package it for upload with:

```sh
npm run release:zip
```

This writes `release/tags-in-scryfall-<version>.zip`, using the version from
`dist/manifest.json`, with `manifest.json` at the archive root.

The current release artifact is:

```text
release/tags-in-scryfall-0.1.0.zip
```

See `RELEASE.md` for the verification matrix, permission justifications, and
known limitations.

## Load in Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the **`dist`** folder.
4. Open <https://scryfall.com/card/woe/1>.

Expected:

- A collapsed “Tagger tags” panel appears at the top of the printings column.
- Expanding it shows four sections for `woe/1`:
  - Art tags (13)
  - Inherited art tags (10)
  - Function tags (5)
  - Inherited function tags (1)
- Opening a section shows every tag as a checkbox chip; clicking a chip toggles
  it.
- Chips show tag slugs. Selecting chips enables **Copy** and **Search**; Copy
  yields space-separated `art:` / `otag:` tokens and Search opens Scryfall
  search for them.
- Reloading restores the panel and direct Art/Function section state. Inherited
  sections always start collapsed.
- **Refresh** forces a new relay; cache hits avoid the relay. A failed refresh
  falls back to cached data marked `(cached)`.
- No panel appears on `/search`, `/sets`, or other non-card pages.

## Options

Click the extension icon in the browser toolbar to open the options window, or
open the extension’s **Options** page from `chrome://extensions`.

- **Default query** - free text prefixed to Copy and/or Search when enabled;
  placeholder `f:commander id:naya`.
- **Use default query for Copy** - prefixes Copy only.
- **Use default query for Search** - prefixes Search only.
- **Clear tag cache** — removes cached responses; the next Refresh/load refetches.
- **Debug logging** — verbose background logs.

Changes are saved locally and apply to open card tabs immediately.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server (CRXJS) |
| `npm run build` | Typecheck and build `dist/` |
| `npm run test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |

## Layout

```text
manifest.json
public/icons/         extension icons
src/background/       relay, cache, message handling
src/content/          content script, anchors, panel state, panel CSS
src/options/          options page
src/shared/           URL parsing, settings, query building, normalisation
store/                listing copy, screenshots, privacy/permissions notes
```

## Notes

- Tag fetches use an inactive Tagger tab and a same-origin GraphQL POST; the tab
  is always closed.
- Responses are cached for 24 hours in `chrome.storage.local`; stale cache is
  served if the relay fails.
- The content script mounts only on `/card/{set}/{number}`, removes the panel on
  non-card routes, and guards against stale async responses.
- Tagger relay URLs are constructed from the card's set/number; Scryfall's
  existing “Open on Scryfall Tagger” link is left untouched.
- The tags panel is inserted as the first child of `.prints`, which keeps
  Scryfall’s flex layout intact.
- Panel and direct Art/Function open state persist in `ui:v1`; inherited sections
  never persist. Checked chips reset on navigation.
