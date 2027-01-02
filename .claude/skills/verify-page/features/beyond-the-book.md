# Beyond the Book

Five moves against Maia from where opening preparation ends, then a Stockfish review of each move: acceptable moves (within 5 win-chance points of the best), the largest loss with a better move, and Maia's gifts. Positions are two curated launch fixtures plus the end of a random line in any repertoire saved in Opening Blitz. Games stay in the browser. Journeys: `scripts/journeys/beyond-the-book.mjs`.

## Sub-features

- **Position**, **Plan (optional)**, **Start**; **Maia's first move** appears only for the Scotch fixture. `declined-game` (Budapest 3.d5, Black).
- The game: Maia replies after each of your moves except the fifth, the plan and moves show beside the board. `declined-game`.
- **Review**: Acceptable moves, start and end evaluation, **Largest loss** with the board's red (played) and green (best) arrows, the per-move list. `declined-game`.
- **Export PGN** (legal, with the whole game). `declined-game`.
- **Retry position** replays Maia's earlier replies while the position matches. `declined-game`.
- Maia failing on an unscripted position, **Try again** offered. `declined-game`.
- **Resign** and **Recent games**. `declined-game`, `saved-repertoire`. A game left before its review ends is listed as "Not graded". `unfinished-review`.
- The shared practice log (with Opening Blitz's **Sync practice** on) gets each game once, after its review. `unfinished-review`.
- Grading rules (exactly 5 points qualifies, Black's signs, Maia's gifts, missing scores, terminal results), PGN setup headers, the Scotch scripted reply and saved-game parsing: `tests/unit/beyond-the-book.test.ts`.
- **Transition · <repertoire>** for each repertoire saved in Opening Blitz, gone once it is deleted there; Maia moving first. `saved-repertoire`. Which line end is picked when a repertoire has several: not covered.
- **Play another defense**, the Maia rating slider: not covered.
- The real Maia-3 and Stockfish: not covered. The journey replaces both with a fixture.

## How to get to it (user POV)

`/beyond-the-book` (unlisted). The setup is the first screen.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); `redis-server` installed, for Opening Blitz's leaderboard and the practice log. No outside network: the journeys set `window.__beyondTheBookFixture` (scripted Maia replies and Stockfish scores keyed by position), which only a dev build reads. Run `npm run verify -- --journey beyond-the-book`.

`declined-game`:

- Choose **Declined · Budapest 3.d5**, write the plan "Develop and castle", **Start** → "Move 1 of 5 · Black · Maia 1500", "Your move", 32 pieces on the board, the plan beside it. No **Maia's first move** choice for this position.
- Play …Bc5, …d6, …O-O, …Bg4, …Nbd7 by clicking squares → Maia answers Nc3, e3, Nf3, Be2; no reply after the fifth move.
- The review → "5 moves played", "Acceptable moves · 4 / 5", "Largest loss: Bg4 lost 15 points. Better: a5", "Start -0.2 · End +0.3 (White's view)". **Largest loss** → "Played here: You · Bg4 · Best a5 · lost 15 points", with a red c8–g4 arrow and a green a7–a5 arrow.
- **Export PGN** → a download with `[Black "You"]` that chess.js loads to the final position.
- Clear the fixture's replies, **Retry position**, play …Bc5 → "4. Nc3" comes back from the first game and "Your move".
- Play …a5 (not in the first game) → "Maia couldn't move" and **Try again**.
- **Resign** → "Resigned"; **New game** → **Recent games** lists both games, the first with "4 / 5 · 5 moves played".

`saved-repertoire`:

- In **Opening Blitz**, import `1. e4 e5 2. Nf3 {Develop} Nc6 3. Bb5` twice as White, named "Ruy line" and "Old line" → each is listed with "1 lines · 3 positions".
- Open **Beyond the Book** → **Transition · Ruy line** and **Transition · Old line**, each "A random line end, as White".
- Choose **Transition · Ruy line**, **Start** → "Move 1 of 5 · White · Maia 1500", the moves read `1. e4 e5 2. Nf3 Nc6 3. Bb5 a6` (Maia moved first) and "Your move".
- Play Ba4 → Maia answers Nf6. **Resign**, wait for "Acceptable moves · 1 / 1", **New game** → **Recent games** lists "Transition · Ruy line" with "1 / 1 · Resigned".
- In **Opening Blitz**, **Delete** "Old line" and confirm → it leaves the list. Back in **Beyond the Book**, only **Transition · Ruy line** is offered.

`unfinished-review`, with the fixture's scores held back:

- In **Opening Blitz**, **Save username** and **Sync practice** → "Practice synced".
- Play …Bc5 in the Budapest and **Resign** → "Analysing · 0 of 3". **New game** → **Recent games** lists it as "Not graded · Resigned", and the practice log in Redis has it without grades.
- Play another and reload during its review → both are listed.
- Play a third → while its review runs, the log has only the first two.
- Let the scores through → "Acceptable moves · 1 / 1", the log has the third game with its grades, and **Recent games** lists it first with "1 / 1 · Resigned".

## Gotchas

- The fixture's review ends at once. To leave one part way, set `hold` on `window.__beyondTheBookFixture` to a promise; scores wait for it.
- The practice log never replaces a game it has, so a game is sent only once its review has ended or been left. One left by closing the page is sent when the next game starts.
- Maia replies only after a short delay, so a click straight after a move can land as a premove. Wait for "Your move".
- Boards are lazy-loaded. The play and review screens share one lazy instance (`app/components/board.tsx`); separate instances flashed an empty board after the last move, and quick steps screenshotted it. The journey asserts the pieces are visible.
- Evaluations use `formatEval`, which writes a plain hyphen ("-0.2"); the per-move list uses a minus sign ("−15").
- The fixture seam is `import.meta.env.DEV`-only, so a production build always loads the real engines.
