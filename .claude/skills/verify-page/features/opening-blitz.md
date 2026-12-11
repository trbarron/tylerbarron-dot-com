# Opening Blitz

A timed opening-repertoire drill that runs entirely in the browser: import a Chessbook PGN (or a Lichess study, or a built-in starter), then play your repertoire's moves against a per-move shot clock with three strikes, on the board or by typing SAN. Optional Maia-3 weighting and out-of-book deviations load Maia and Stockfish on demand. Journeys: `scripts/journeys/opening-blitz.mjs`.

## Sub-features

- **Starters** tab: load a built-in repertoire; it is saved (IndexedDB) and selected, and survives a reload. `starter-load`.
- **Import PGN** (paste, color toggle, name) and the **Repertoires** list. `paste-and-drill`, `type-notation`.
- **Drill** settings: input (Board / Type notation), hide coordinates, shot clock, Branch Sprint / Full Line, **Openings** filter. Filter listing: `starter-load`; Full Line, 10 s, Type notation, hide coordinates: `paste-and-drill`, `type-notation`. Branch Sprint: not covered (its line choice is random; the unit tests cover it).
- The drill on the board: book moves score, the panel names the opening (Lichess's opening names, by position), a wrong move costs a strike and shows the book move, playing it goes on. `paste-and-drill`.
- The drill typed: a typo ("Nff3") is **Illegal move** with no strike, a legal non-book move costs a strike, lowercase piece letters work. The third strike still shows the book move; typing it opens the summary. `type-notation`.
- Run summary, missed positions and **Practice misses**. `paste-and-drill`.
- Lichess Study import, rename, replace PGN, delete: not covered.
- **Maia opponent** (Elo weighting, out-of-book deviations, Stockfish grading): not covered; it downloads a ~44 MB model from Hugging Face and the ONNX runtime from jsDelivr.

## How to get to it (user POV)

Home page → **Opening Blitz** (or `/opening-blitz`). The import panel is on the page; after the first repertoire, the drill settings sit beside the list.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`). No Redis: everything is stored in the browser. Run `npm run verify -- --journey opening-blitz`.

`starter-load`:

- **First visit** → the **Starters** tab is selected and lists **Black: Stafford & Benko gambits**.
- **Load** it → its row says **Selected** with "48 lines · 129 positions", and **Start drill** is enabled.
- Open **Openings · all** → `1. e4 e5` and `1. d4 Nf6` are listed, checked.
- **Reload** → the repertoire is still listed and the **Drill** panel is back.

`paste-and-drill` (PGN `1. e4 e5 2. Nf3 {Develop} Nc6 3. Bb5`, as White):

- **Import PGN** with the pasted text → "1 lines · 3 positions".
- **10 s**, **Full Line**, **Start drill** → the shot clock and "Your move".
- Play e2–e4, g1–f3, f1–b5 by clicking squares → the strip shows `1. e4 e5`, the comment "Develop", then "3 moves" and "Streak 3". The opening name goes "King's Pawn Game" → "King's Knight Opening: Normal Variation" → "Ruy Lopez".
- The next line starts at move 1; play d2–d4 → "Missed — try e4", "2 of 3 strikes left", "Play the green move to go on."
- Play e2–e4 → the line goes on; the score stays at 3.
- **End run** → **Run over**, **Personal best**, **Missed positions** with "You: d4".
- **Practice misses** → "Untimed"; play e4 → **Practice done**, "1 / 1".

`type-notation` (same PGN):

- Pick **Type notation**, **Hide board coordinates**, **10 s**, **Full Line**, **Start drill** → the **Move** box has the focus; the board has no `<coords>`.
- Type `e4` + Enter → `1. e4 e5`, "1 move", the box is empty and still focused.
- Type `Nff3` → "Illegal move", still "3 of 3 strikes left".
- Type `nc3` → "Missed — try Nf3", "2 of 3 strikes left", "Type the book move to go on."
- Type `nf3`, then `Bb5` → `2. Nf3 Nc6`, then "2 moves".
- Next line: type `d4` → "1 of 3 strikes left"; `e4`; then `Nc3` → "Missed — try Nf3", "0 of 3 strikes left", "Type the book move to see your results."
- Type `Nf3` → **Three strikes** summary with "You: d4".

## Gotchas

- Each journey starts with empty storage (a fresh browser context), so the first visit always shows the Starters tab.
- chessground only takes moves once an effect has set the board movable, a moment after the opponent's reply shows; the journey's `move()` re-clicks the origin square until the piece is selected rather than sleeping.
- At 1280×900 the board's first rank sits low on the page; the drill scrolls itself into view when it starts, and `move()` scrolls the board in before measuring it.
- After a wrong move the board animates the piece back (180 ms); a screenshot taken right after the feedback appears can still show it on the wrong square.
- Branch Sprint and the opponent's replies are random, which is why the journeys use a single-line PGN and Full Line.
