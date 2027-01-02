# Multiple Choice Chess

Two players, no clock: each turn offers four moves the player's own browser engine ranked 1st, 2nd, 4th and 6th, shuffled. The server keeps the game; each page polls it. Journeys: `scripts/journeys/multiple-choice-chess.mjs`.

## Sub-features

- **Create New Game** and the invite link. Every journey.
- **Open Games** in the lobby, and joining from it. `join-from-lobby`.
- **Four choices**, the board, **Your turn** / **Opponent's turn**. Every journey.
- **Resign**, and the result for both players. `play-and-resign`.
- The game's address: reloading, sharing it, **Join Game**, watching, coming back, and old links. `share-the-address`.
- Staying present while thinking. `long-think`.
- Recovering from a lost response. `lost-refetch`.
- Recovering from a dropped engine download. `engine-download-drops`.
- **Move history** review, and **Claim win** after 90 seconds: not covered.

## How to get to it (user POV)

Homepage → **All projects** → **Chess** → Multiple Choice Chess, `/multiple-choice-chess`. The second player opens the invite link, `/multiple-choice-chess?join=<code>`, or the game's own address, `/multiple-choice-chess/<code>`.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`), and unpkg.com for the engine (the doctor checks it). Run `npm run verify -- --journey multiple-choice-chess`.

Each journey but `join-from-lobby`, `share-the-address` and `engine-download-drops` starts with **Create New Game** → an invite link, then **Black** opens it in another browser → "Opponent's turn".

- `play-and-resign`: White picks a move → saved, "Opponent's turn". Black answers. White has four new choices. Black → **Resign** → **Resign** → "You lose". White, still choosing → "You win!" within a poll. Reload → still "You win!".
- `join-from-lobby`: "No open games yet" → White creates a game → Black clicks it in **Open Games** → "Opponent's turn" → a third player's lobby is empty again.
- `share-the-address`: White creates a game and reloads → still waiting. Two visitors open the address → **Join Game**. One joins → "Opponent's turn"; the other sees "White's turn" and no choices or **Resign**. Black closes the tab and reopens the address → still Black. An old link with White's id → "Your turn", with the id gone from the address and history. White resigns → the watcher sees "Black wins".
- `long-think`: White makes no move → `whiteLastSeen` in Redis keeps moving.
- `lost-refetch`: the first state response after White's move is garbage → "Opponent's turn" anyway. Black answers → White has the turn.
- `engine-download-drops`: the first request for the engine's WASM fails → **Create New Game** still reaches the invite link.

## Gotchas

- The engine is a 7 MB download, then thinks for 1–2 seconds a move; the journeys allow a minute.
- Which moves are offered depends on the engine, so nothing asserts a particular move.
- On your own turn the page polls every 10 seconds, so a resignation can take that long to show.
