# Collaborative Checkmate

Two teams of two play one chess game: each teammate picks a move within 15 seconds, and the engine plays the better one when they disagree. Players sit down from the lobby or the game's link; every page polls twice a second. Journeys: `scripts/journeys/collaborative-checkmate.mjs`.

## Sub-features

- **Lobby**: **Username**, **Game Code**, **Private game**, **Create/Join Game**. `full-game`, `lobby-rules`.
- **Open Games**: each row is a button with the code, "n/4 players", its age and **Join**. `full-game`; a private game stays off it, `lobby-rules`.
- **Seats** and **Ready Up**. `full-game` (changing seats: not covered).
- **Board** and **Lock In Move**, from both sides. `full-game`.
- **Game Log**, the result, and a reload that keeps the seat. `full-game`.
- A turn running out, and the engine settling a disagreement: not covered here. `tests/integration/collaborativeCheckmateGame.test.ts` covers them against a real Redis.

## How to get to it (user POV)

Homepage → **All projects** → **Chess** → Collaborative Checkmate, `/collaborative-checkmate`. A game is `/collaborative-checkmate/<code>/<username>`.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`). Run `npm run verify -- --journey collaborative-checkmate`.

`full-game` (four people, each in their own browser via `newPage`):

- **ann creates** "verify-game" → its page, "ann joined White", "(You)" on a seat.
- **bo** finds it in **Open Games** ("1/4 players") → clicks it → "bo joined White".
- **cy, di** open the game's link → "… joined Black".
- **Everyone** → **Ready Up** → "Game on! White to move" on all four pages.
- **Fool's mate**, four turns: both teammates play the same move and **Lock In Move** → "White agreed: f3" and so on, on all four pages.
- **Checkmate** → "Checkmate! Black wins." for everyone, and one entry in `collaborativeCheckmate:finished`.
- **Reload** → the same seat and result.

`lobby-rules`:

- **Username with a space** → told which characters are allowed.
- **Game Code** with a space → the rule appears under the field, and stays until the code changes.
- **Back in the lobby** after creating a game → **Username** is filled in.
- **Private game** → created, and missing from another browser's lobby.

## Gotchas

- Teammates agree in the journey so no turn needs the engine, which the server downloads on first use.
- A turn lasts 15 seconds. If both teammates haven't locked in by then, the game plays what it has and the journey fails on the log line.
