# Store listing copy

## Short description

See Scryfall Tagger art and function tags directly on Scryfall card pages.

## Long description

Tags in Scryfall brings the community tags from Scryfall Tagger onto the card
pages you already use.

Open any card on Scryfall and the extension adds a collapsible **Tagger tags**
panel above the printings section. It shows:

- Art tags and inherited art tags
- Function (oracle) tags and inherited function tags
- Every tag as a selectable chip
- **Copy** for space-separated `art:` / `otag:` syntax
- **Search** to run the selected tags on Scryfall

You can optionally prefix a default query (for example `f:commander id:naya`)
to every Copy/Search action. Tag data is cached for 24 hours so repeat visits
are instant.

The extension is unofficial and is not endorsed by Scryfall or Wizards of the
Coast. Tag data is maintained by the Scryfall Tagger community.

## Screenshots

- `screenshots/panel-woe1.png` — card page with the panel expanded
- `screenshots/panel-only.png` — close-up of the panel
- `screenshots/options.png` — options page

## Permissions

- `storage` — cache tag responses and remember panel/settings state locally.
- `scripting` — run the Tagger GraphQL request inside a first-party Tagger tab.
- `https://scryfall.com/*`, `https://www.scryfall.com/*` — mount the panel on
  card pages.
- `https://tagger.scryfall.com/*` — open the sibling Tagger page and read its
  tags.

No `tabs`, `cookies`, `webRequest`, analytics, or account access is requested.

## Privacy

- No accounts, analytics, telemetry, or remote configuration.
- Only the card's set/number is sent to Tagger.
- The default query and settings stay in local extension storage.
- Clipboard access is write-only and only when **Copy** is pressed.
- Cached tag data is stored locally and can be cleared from the options page.
