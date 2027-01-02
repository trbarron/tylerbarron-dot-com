# Collaborative Checkmate

Two against two, or two against Maia (a bot at the rating chosen in the lobby), on one board: each teammate picks a move within 15 seconds, and the engine plays the better one when they disagree. Players sit down from the lobby or the game's link; every page polls twice a second. Journeys: `scripts/journeys/collaborative-checkmate.mjs`.

## Sub-features

- **Lobby**: **Username**, **Game Code**, **Players**, **Maia rating** (2 vs Maia only), **Private game**, **Create/Join Game**. `full-game`, `against-maia`, `lobby-rules`.
- **Open Games**: each row is a button with the code, "n/4 players" or "n/2 players · Maia 1800", its age and **Join**. `full-game`, `against-maia`; a private game stays off it, `lobby-rules`.
- **Seats** and **Ready Up**. `full-game`, including moving to another free seat.
- **Maia** as Black. `against-maia`, with its replies scripted.
- Watching a full game. `against-maia`.
- **Board**, status line and **Lock In Move**, from both sides. `full-game`.
- **Game Log**, the result, and a reload that keeps the seat. `full-game`.
- A turn running out, the engine settling a disagreement, and Maia failing: not covered here. `tests/integration/collaborative-checkmate-game.test.ts` covers them against a real Redis.

## How to get to it (user POV)

Homepage → **All projects** → **Chess** → Collaborative Checkmate, `/collaborative-checkmate`. A game is `/collaborative-checkmate/<code>/<username>`.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`). Run `npm run verify -- --journey collaborative-checkmate`.

`full-game` (four people, each in their own browser via `newPage`):

- **ann creates** "verify-game" as **2 vs 2** → its page, "ann joined White", "(You)" on a seat.
- **bo** finds it in **Open Games** ("1/4 players") → clicks it → "bo joined White".
- **cy, di** open the game's link → "… joined Black". cy moves to the other Black seat → "cy sat with Black".
- **Everyone** → **Ready Up** → "Game on! White to move" on all four pages.
- **Fool's mate**, four turns: both teammates play the same move and **Lock In Move** → "White agreed: f3" and so on, on all four pages.
- **Checkmate** → "Checkmate! Black wins." for everyone, and one entry in `collaborativeCheckmate:finished`.
- **Reload** → the same seat and result.

`against-maia` (two players and a watcher):

- **ann creates** "verify-game" with **Maia rating** 1800 → "ann joined White", "Maia · 1800", "Waiting for players".
- **bo** finds it in **Open Games** ("1/2 players · Maia 1800") and joins. **cy** opens the link → sees the game, with no **Ready Up**.
- **Both** → **Ready Up** → "Game on! White to move" on all three pages; the status says "Your move".
- **Three turns** (1. e4 g5 2. d4 f6 3. Qh5#): both pick the same move and **Lock In Move** → "White agreed: e4", then "Maia: g5", on every page.
- **Checkmate** → "Checkmate. White wins" for everyone, one entry in `collaborativeCheckmate:finished`, and the same after a reload.

`lobby-rules`:

- **Username with a space** → told which characters are allowed.
- **Game Code** with a space → the rule appears under the field, and stays until the code changes.
- **Back in the lobby** after creating a game → **Username** is filled in.
- **Private game** → created, and missing from another browser's lobby.

## Gotchas

- Teammates agree, and Maia's replies are scripted (`collaborativeCheckmate:scriptedMaia`, read only by the dev server), so no turn needs an engine, which the server downloads on first use.
- A turn lasts 15 seconds. If both teammates haven't locked in by then, the game plays what it has and the journey fails on the log line.
