# Marginal Maia Mentor

Builds a deck of flash cards from a player's own games: it fetches their recent Lichess or Chess.com games, finds moves where a stronger player (Maia, a rating gap higher) would have done better by enough win chance, and drills those positions. Decks and progress are saved on the server under a token kept in the browser. Journeys: `scripts/journeys/marginal-maia-mentor.mjs`.

## Sub-features

- **Deck form**: **Game source** tabs, **Username**, **Games**, the **What counts as an error** settings, **Skip bullet games**; the last-used values come back on the next visit. `remembered-form`.
- Building a deck (game fetch, Maia and Stockfish in the browser, progress, stop): not covered; it needs live game sites and minutes of analysis.
- Deck list, drilling, progress sync: not covered.

## How to get to it (user POV)

Home page → **Marginal Maia Mentor** (or `/marginal-maia-mentor`; `/maia-drills` redirects there). The deck form is on the page.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); `redis-server` installed (the page loads decks from the API). Run `npm run verify -- --journey marginal-maia-mentor`.

`remembered-form`:

- **First visit** → **Lichess** tab selected, empty **Username**, **Games** 200, **Skip bullet games** checked.
- **Returning visitor**: `maiaDrills:form` in localStorage holds Chess.com, `verify_bot`, 75 games, bullet included, rating gap 250, depth 14 → after a reload, each field shows those values.
- **Edit** the restored form (switch to Lichess, change the username) → the fields take the edits.

## Gotchas

- The saved form is browser-only, so the server renders the defaults and the fields switch to the saved values right after hydration (the form remounts once). Text typed before hydration finishes is replaced.
- A phone or tablet (touch as its main pointer, or iOS/Android by name) starts at 50 games instead of 200. Playwright's phone width is a desktop browser with a narrow window, so both widths expect 200.
- Starting a build fetches real games from Lichess or Chess.com; keep journeys to the form unless the run itself is the point.
