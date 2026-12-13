# Beyond the Book · Continuation game

[Roadmap](roadmap.md) · [Recognition](recognition.md) · [Analytics](analytics.md)

**Status.** The first playable version is built at `/beyond-the-book`: both launch fixtures, Transition from the end of any saved repertoire line, Retry position, Play another defense, PGN export and the last 50 games in `localStorage`. Not yet: deep links from Opening Blitz review or saved practice positions, **Offer ten moves later**, a smoke test with the real engines, the later scenarios, and a separate log of assisted replays (a game records only whether it was a retry).

**Standalone game** at `/beyond-the-book`. One player plays five decisions against Maia, starting where preparation ends. Today Opening Blitz ends a deviation after one graded reply or a correct out-of-book call. This game continues so the player can test a plan and see its consequences.

## First playable version

Start with **Transition** and **Declined**. Choose a repertoire, side and Maia strength. Start from a curated line exit, a selected position in Opening Blitz review, or a saved practice position. A deep link should carry a local reference only. If that book is missing, offer a bundled example. Support playing directly without an Opening Blitz session.

| Scenario | Starting condition | Question at review |
|---|---|---|
| Transition | End of the selected book line | Did you find a plan for your least active piece? |
| Declined | Opponent avoided the expected gambit | Did you adapt to the new pawn structure? |
| Convert · later | Clear initial advantage | Which move let the opponent back in? |
| Compensation · later | Down material with concrete activity | Did you sustain activity or regain material? |
| Punish · later | Opponent just made a verified tactical error | Did you take the opportunity before it vanished? |
| Survive · later | Player starts worse after a mistake | Did you find a defense against the best threat? |

Use authored scenario labels initially. An evaluation alone cannot distinguish compensation from a lost pawn. For an unrestricted import, offer Transition without claiming a specific motif.

## Two launch fixtures

- **Transition, White Starter.** Start after `1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Bc4 Bc5 5.c3 dxc3 6.Bxf7+ Kxf7 7.Qd5+ Ke8 8.Qh5+ g6 9.Qxc5`. Black moves first. Include a reproducible exercise with `9...Nge7` and a second run where Maia chooses. Review whether White dealt with the advanced c3 pawn, protected the queen and got the king safe. Do not require a single queen move.
- **Declined, Black Full.** Start after `1.d4 Nf6 2.c4 e5 3.d5`. Black moves first. Use `3...Bc5 4.Nc3 d6` as an example, then compare the player's own plan. There is no captured e-pawn to recover.

## Play and evaluation

1. Restore the exact board, castling and en passant rights. Replay the path for repetition history when available. Ask for an optional one-sentence plan before play. Keep engine feedback hidden during play.
2. Have Maia sample legal moves at the selected rating. Allow a fixed first opponent move for a curated lesson. Record what actually happened so **Retry same line** can replay the same replies while the position matches. After a different move ask Maia again.
3. Count five player moves, regardless of who went first. End immediately on game over, resignation or abandonment. Stop after the fifth player move before another opponent reply. Offer ten moves later. Keep the initial version untimed and record decision time excluding engine waits.
4. Use the existing Stockfish pool to evaluate the starting board, every player decision and the resulting board. Compare the best move with the played move from the same position, same budget and player perspective. Reuse `gradeOffBook` and `winDrop`. A move within five win-chance percentage points of the best earns one point. Score as acceptable moves out of graded decisions. Missing scores are ungraded. Show mate and terminal results explicitly. Keep the game result separate.
5. Show the starting and ending evaluations, largest personal loss, missed forcing move if verified, and a replay with a better continuation. Separate losses on the player's moves from gifts by Maia. A high ending evaluation alone cannot earn a perfect score. Offer **Retry position** and **Play another defense**.

## Local operation and failure cases

Use the shared board, Maia-3, Stockfish, SAN and evaluation display. Start analysis only when needed. Stop workers or ignore stale results after exit. Limit concurrent work on phones. If Maia fails, offer a scripted exercise where available or retry. If analysis fails, retain the moves for replay and later grading. No username, server game, public ranking or position upload is required.

Store the initial FEN and available history, scenario, side, actual moves, model rating, engine version and search budget, per-move grades, result and timestamps. Allow PGN export with setup headers for a nonstandard root. Log assisted replays separately from first attempts.

## Acceptance examples

- Use deterministic engine fixtures for both launch positions. Five player decisions count correctly with either side moving first. The opening opponent reply never earns the player a point.
- A good move absent from the book can score. A fall of exactly five points qualifies. A larger fall followed by a Maia blunder remains a miss. Verify signs for Black.
- Checkmate, stalemate, repetition, underpromotion, engine failure and restart during analysis all end or resume cleanly. A missing score cannot become a loss or a win.
- The journey plays a short scripted game, reviews the largest loss, retries it and exports a legal PGN. Separately smoke-test real engines before release.
