# M0 spike — Tags in Scryfall

Throwaway MV3 extension for the M0 feasibility spike. It tests two transports:

1. **Service-worker fetch** — fetch the Tagger page, read the CSRF token, POST
   the GraphQL query with `credentials: "include"`.
2. **Tagger-tab relay** — if the direct request fails, open an inactive tab on
   the sibling Tagger page and run the same GraphQL request from that
   same-origin tab.

The panel is rendered as the first child of `.prints`, so it appears above the
printings content without forcing a new flex column in Scryfall's card layout.
It is deliberately a debug panel, not the final UI.

## Browser results (2026-12-03)

**Chrome 158 and Firefox 143 both reject the direct service-worker request**
with **422 invalid authenticity token**. The Tagger page can be fetched and the
token extracted, but the session cookie is not applied to the extension POST.
In Chrome this happened cold and after visiting Tagger directly; rewriting the
cookie as `SameSite=None` did not help, and a `declarativeNetRequest` attempt to
set the `Cookie` request header did not fix it.

The **Tagger-tab relay succeeds in both browsers**: the inactive tab establishes
the first-party session, the injected content script POSTs from that origin, and
the response contains the full tag set.

**Decision (2026-12-03): the Tagger-tab relay is the v1 transport.** The direct
service-worker path is kept in this spike only as a diagnostic.

Expected panel for `/card/woe/1`:

- Status **OK**, HTTP 200.
- `.prints` and the Tagger link are reported as found.
- The panel appears immediately above the printings content inside `.prints`.
- **Transport: `tagger-tab`**.
- **Direct attempt: failed at `graphql` (HTTP 422)**.
- Direct tags: **18 total (13 art / 5 function)**.
- Inherited tags: **11 total (10 art / 1 function)**.
- All tag names are listed in the four groups (no sample limit).
- Token found, no additional 422 retry on the relay path.
- Firefox 143 produced the same panel result and counts.

The inactive tab is closed as soon as the request finishes. The flash in the
tab strip is a spike-only limitation and a production decision, not final UI.

## Load in Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this `m0/` folder.
4. Open <https://scryfall.com/card/woe/1>.

A copy of the raw result is available in the panel's **Raw result** details and
in the page console as `[M0 result]`.

If the panel reports **FAILED**:

- `stage: session-cookie` / `graphql` 422 — the direct path was rejected; the
  relay should still be attempted.
- `stage: tab-relay` — the inactive Tagger tab or injected request failed.
- `stage: csrf-token` — no token meta tag was found.
- `stage: tagger-page` — the Tagger page itself could not be fetched.

## Load in Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `m0/manifest.json`.
4. Repeat the checks above.

Firefox 128+ is assumed for MV3 service workers. If the add-on fails to start,
record the Firefox version and the error. Firefox may handle cookies differently
from Chromium; that is an M0 result, not something to work around in the spike.

## Manual checks

| Check | URL / action | Expected |
| --- | --- | --- |
| Normal card | `/card/woe/1` | panel above `.prints`, status OK |
| Slugged URL | `/card/woe/1/archon-of-the-wild-rose` | same |
| Localized page | `/card/woe/1/es/…` | same set/number, tags load |
| Double-faced card | pick one from MID/VOW | no crash; front face tags |
| Art series / token | an art-series card | empty or fallback state, no crash |
| No Tagger link | a card without the toolbox link | constructed URL fallback reported |
| Non-card page | `/search` | no panel |
| Blocked Tagger | block `tagger.scryfall.com` | FAILED with a clear stage |

Record the browser version, result, and any console errors for the milestone.

## Notes

- No storage, analytics, options, or final UI.
- The spike requests `scripting` so it can run the GraphQL request inside the
  Tagger tab. It does **not** request `cookies` or `declarativeNetRequest`.
- Do not commit a real CSRF token or cookie. The panel only reports lengths and
  presence.
