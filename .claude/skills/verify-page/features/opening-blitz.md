# Opening Blitz

A timed opening-repertoire drill: import a Chessbook PGN (or a Lichess study, or a built-in starter), then play your repertoire's moves against a 5 s shot clock with three strikes and a streak multiplier, on the board or by typing SAN. Repertoires stay in the browser; finished runs post their points to a shared leaderboard (Redis), with a username chosen once. Timed drills default to Lichess blitz frequencies. Maia-3 handles missing counts and optional adaptive weighting. Out-of-book deviations add Stockfish. Journeys: `scripts/journeys/opening-blitz.mjs`.

## Sub-features

- **Starters** tab: load a built-in repertoire; it is saved (IndexedDB) and selected, and survives a reload. `starter-load`.
- **Import PGN** (paste, color toggle, name) and the **Repertoires** list. `paste-and-drill`, `type-notation`.
- **Drill** settings: input (Board / Type notation), **Openings** filter, **Opponent** (Lichess blitz or Adaptive, Elo, deviations); the fixed rules line (5 s, 3 strikes, ×5). Filter listing: `starter-load`; default opponent: `lichess-replies`; the rest: `paste-and-drill`, `type-notation`.
- Promotion choices and waiting for score credit before claiming a username. `promotion`.
- The drill on the board: book moves score, the panel's title bar names the opening (Lichess's opening names, by position), a wrong move costs a strike and shows the book move, playing it goes on. `paste-and-drill`.
- The drill typed: a typo ("Nff3") is **Illegal move** with no strike, a legal non-book move costs a strike, lowercase piece letters work. The third strike still shows the book move; typing it opens the summary. `type-notation`.
- Run summary, missed positions and **Practice misses**. `paste-and-drill`.
- **Progress**: per-opening grades from the browser's per-position stats, **Weakest positions**, **Practice these** and **Download data** (the run and answer log as JSON). `paste-and-drill`.
- `leaderboard-refresh` checks that a late anonymous response cannot replace standings after choosing a username.
- **Leaderboard**: the all-players total, top totals, and **Username** (no rename; right after a run it credits that run; another browser can enter the same name, in any case, and shares its total). `paste-and-drill`.
- **Recognition** on the White starter (counts, the opt-in for the extra position, the theme filter, both boards of the Scotch pair, the results): `recognition`. Card content against the full books, pair separation, seeded order and scoring: `tests/utils/openingBlitzRecognition.test.ts`.
- **Study** (start at a move, try again, **Show move**, **Review line**, **Retry position**) and **Due review** the next day (a faked clock): `study`. Scheduling rules, starting moves in the starter books, transpositions and time zones: `tests/utils/openingBlitzStudy.test.ts`.
- The streak multiplier above ×1 (needs 5 right in a row): unit tests only.
- Lichess Study import, rename, replace PGN, delete of an imported PGN: not covered. Migration from the previous database and deleting and reloading a starter are covered by `upgrade-progress`.
- **Maia** (fallback probabilities, adaptive Elo weighting, out-of-book deviations, Stockfish grading) is only covered through settings because it downloads a ~44 MB model from Hugging Face and the ONNX runtime from jsDelivr.

## How to get to it (user POV)

Home page → **Opening Blitz** (or `/opening-blitz`). The import panel is on the page; after the first repertoire, the drill settings sit beside the list.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`). Scratch Redis for the leaderboard (the runner starts one); repertoires are stored in the browser. Run `npm run verify -- --journey opening-blitz`.

`starter-load`:

- **First visit** → the **Starters** tab is selected and lists the 2027 short and full repertoires for both colors.
- **Load** the short **Black · Two Knights & Budapest** repertoire → its row says **Selected** with "21 lines · 96 positions", and **Start drill** is enabled.
- Open **Openings · all** → `1. e4 e5` and `1. d4 Nf6` are listed, checked.
- **Reload** → the repertoire is still listed and the **Drill** panel is back.
- Load the full Black book → it is selected with 582 lines and 922 positions, and the short book remains available.

`lichess-replies`:

- Import a two-line Black book. Confirm Lichess blitz defaults to the 1400–1599 band. Switch to Adaptive, verify Elo weighting and switch back.
- Use a fixed draw of 0.65. The opponent plays e4 on both lines, even after a correct response. A draw of 0.75 then produces d4.

`paste-and-drill` (PGN `1. e4 e5 2. Nf3 {Develop} Nc6 3. Bb5`, as White):

- **Import PGN** with the pasted text → "1 lines · 3 positions".
- The rules line "5 s per move · 3 strikes" and the **Leaderboard** show; switch to **Adaptive** and uncheck **Weight replies by Elo**, **Start drill** → the shot clock and "Your move".
- Play e2–e4, g1–f3, f1–b5 by clicking squares → the moves show `1 e4 e5` (a list in the side panel on desktop, a strip under the board on a phone; the journey reads whichever is visible), the comment "Develop", then "Score 3" and "Streak 3". The opening name goes "King's Pawn Game" → "King's Knight Opening: Normal Variation" → "Ruy Lopez".
- The next line starts at move 1; play e2–e4 → "Score 4", then d2–d4 → "Missed — try Nf3", "2 of 3 strikes left", "Play the green move to go on." (The miss is at move 2 because a one-move book's 1.e4 is left out of progress and reviews.)
- Play g1–f3 → the line goes on; the score stays at 4.
- **End run** → **Run over**, **Personal best**, **Missed positions** with "You: d4".
- The leaderboard shows "All players: …" and the hint "Adds this run to your total. Use the same name on other devices." (the run has posted). Save a fresh username → "Playing as …", its row shows 4, the field is gone, and Redis has `openingBlitz:totals` 4 for it.
- **Practice misses** → "Untimed"; play Nf3 → **Practice done**, "1 / 1".
- **Progress** → "2/2" positions practised (the forced 1.e4 isn't counted); Weakest positions shows "Book: Nf3 · 1 of last 2 right". **Download data** → a JSON file with both runs and all 6 answers (the timed run's five, 1.e4 included, then the practice Nf3 with no time). **Practice these** → "Untimed".
- Forget the saved player and reload (a second device), enter the same username in capitals → "Playing as" the original spelling, and its row still shows 4.

`type-notation` (same PGN):

- Pick **Type notation**, select Adaptive and uncheck Maia weighting, **Start drill** → the **Move** box has the focus.
- Type `e4` + Enter → `1. e4 e5`, "Score 1", the box is empty and still focused.
- Type `Nff3` → "Illegal move", still "3 of 3 strikes left".
- Type `nc3` → "Missed — try Nf3", "2 of 3 strikes left", "Type the book move to go on."
- Type `nf3`, then `Bb5` → `2. Nf3 Nc6`, then "Score 2".
- Next line: type `d4` → "1 of 3 strikes left"; `e4`; then `Nc3` → "Missed — try Nf3", "0 of 3 strikes left", "Type the book move to see your results."
- Type `Nf3` → **Three strikes** summary with "You: d4".

`recognition` (the short White starter):

- Load **White · Scotch & Smith-Morra**, pick **Recognition** → "Find the move, then say what decides it", no Openings filter, "3 positions · Untimed". Check **Include positions outside this repertoire (1)** → 4; Theme **Queen check on d5** → 2. **Start recognition** → "Position 1 of 2", "White to play", no move list.
- The order is random, so the journey plays Bxf7+ on both boards and reads the move list to tell them apart. After …dxc3: pick "The d4 pawn has gone, so the queen can reach d5", play Qd5+ → "Move: Bxf7+ · Right", "Next move: Qd5+ · Right". After …Nf6: **Unsure** → "Book move: e5"; play Bb5 → "Move: Bxf7+ · Book: e5", the refutation note, "Next move: Bb5 · Right · Practice only"; **The mistake** shows `Bxf7+ Kxf7`.
- **See results** → **Recognition done**: Moves 1 / 2, Reasons 1 / 2, Next moves 1 / 1, Tactic found 1 / 1, False sacrifices 1 / 1, Pairs solved 0 / 1. **Back** → the settings.

`study` (same PGN; the page clock is faked from local noon):

- **Study** → "Untimed · Book moves only", "1 starting position"; **Start at move** 9 → "Last available move: 3"; 2 → "1 starting position", "Due today · 0".
- **Start study** → `1. e4 e5`, "Your move · 2". Play d2–d4 → "d4 is outside this repertoire. Try again."; **Show move** → "Play Nf3", "Nf3 · Develop".
- Play Nf3, then Bb5 → **Line complete**, "Right first time · 1 / 2" (the reveal and the corrected move don't count).
- **Review line** → "Ply 2 of 5", "You: d4 · Book: Nf3"; **Next** → "Ply 3 of 5".
- **Previous**, **Retry position** → "Your move · 2"; play the line again → **Line complete**, still "1 / 2".
- **End study** → "Due today · 0". Move the clock a day on and reload → Study is still picked, "Due today · 2".
- **Review due** → "Position 1 of 2" asks for Nf3 (the miss first); play it → **Position complete** and **Continue line**; **Next position**, play Bb5, **Finish review** → "Due today · 0".

## Gotchas

- Each journey starts with empty storage (a fresh browser context), so the first visit always shows the Starters tab.
- chessground only takes moves once an effect has set the board movable, a moment after the opponent's reply shows; the journey's `move()` re-clicks the origin square until the piece is selected rather than sleeping.
- At 1280×900 the board's first rank sits low on the page; the drill scrolls itself into view when it starts, and `move()` scrolls the board in before measuring it.
- After a wrong move the board animates the piece back (180 ms); a screenshot taken right after the feedback appears can still show it on the wrong square.
- The opponent's replies are random, which is why the journeys use a single-line PGN.
- The shared board takes premoves but never plays them: a click on your piece during the opponent's reply (450 ms in Study) is lost. Wait for "Your move" before moving.
