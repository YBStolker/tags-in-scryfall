# Privacy Policy

**Tags in Scryfall** is an unofficial browser extension that shows Scryfall
Tagger tags on Scryfall card detail pages.

Last updated: December 4, 2026.

## What the extension accesses

- On a card page, the extension reads the card's set and collector number from
  the page URL.
- That set/number is sent to `tagger.scryfall.com` to request the card's tags.
  The request runs inside a short-lived first-party Tagger tab, which is closed
  afterward.
- No Scryfall account, Tagger account, or login is used.

## What is stored

- Tag responses are cached locally in `chrome.storage.local` for up to 24 hours.
- Panel state and extension settings are stored locally.
- Clipboard data is written only when you explicitly click **Copy**.

## What is not collected

- No analytics, telemetry, tracking, advertising, or remote configuration.
- The developer does not collect personal information, browsing history, or card
  data.
- The developer does not sell or share data. The only external request is the
  tag lookup to Scryfall Tagger described above.

## Third-party services

Tag requests go to Scryfall Tagger. Scryfall and Tagger may process requests
according to their own policies. This extension is unofficial and is not
endorsed by Scryfall or Wizards of the Coast.

## Removing local data

Use **Clear tag cache** in the extension options to remove cached tags.
Uninstalling the extension removes its local storage.

## Contact

Questions or issues: <https://github.com/YBStolker/tags-in-scryfall/issues>
