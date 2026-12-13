# Repertoire analytics · From games to the next lesson

[Roadmap](roadmap.md) · [Study](study.md) · [Recognition](recognition.md) · [Beyond the Book](beyond-the-book.md)

**First release.** Open **Game review** from Opening Blitz Progress. Choose one saved repertoire, your player name and a date range. Import a game PGN with optional clocks. Show where games first diverged, how often, and which position to practice next. This first pass needs neither engine. Add direct Lichess import, engine analysis and recommendations in subsequent releases.

## What the player sees

- A sample summary with included and excluded games, date range, side, time control, source book and revision.
- A distribution of the last covered player decision, split by who left the repertoire first. Show the counts behind each percentage.
- A table of recurring positions with the actual move, prescribed choices, games reaching the board, first departures, time used when available and a link to replay. Select a row to see the board and original move order.
- A separate practice panel for delayed recall, recognition and continuation sessions. Include manual enjoyment and plan notes when available.
- Up to two suggested changes per review. Each shows the evidence, an example game, the alternative plan and an action such as **Study position**, **Play continuation** or **Export branch**.

## Count each game consistently

1. Start with completed rated standard 3+2 games for the selected player and color. Permit explicit filters for other samples. Default to the last 30 complete UTC days and the preceding 30. Use half-open date ranges. Count unknown dates, missing metadata and excluded variants separately. Never silently accept games with ambiguous player identity.
2. Deduplicate by source and game ID. Where IDs are missing use the starting position, players, date and moves to flag likely duplicates for review. Read mainlines only. The repertoire graph merges games, so keep **each played game** separate for results, clocks and move order. Exclude incompatible starting positions and report illegal lines with a game reference.
3. Replay against a fixed revision. At an opponent turn, follow the stored edge if possible. If another move order leads to a known player decision, mark a transposition and continue. Count an absent reply with no matching decision as an opponent departure. At an intentional leaf, label the stop **line completed**. Preserve the next reply for possible extension analysis. If the game ends first, record **game ended**.
4. At a covered player turn, count any accepted move as a match. Record a different legal move as the first player departure, including that decision in the denominator. Stop the uninterrupted comparison there. A later return to a known position is useful for practice but cannot erase an earlier departure.
5. For the December baseline comparison, optionally reproduce the earlier board-only replay. Check each actual player decision until the first unknown board or different move, even after a line ends. Label this measure separately. Never compare different replay rules or revisions without recomputing both samples.

## Measures and safeguards

| Measure | Definition |
|---|---|
| Game adherence | Accepted moves divided by covered player decisions through the first difference. Also show move four onward to expose dependence on routine early moves. |
| Exit depth | Last matched player move number per game, with zero for no match from the initial board. Report the exit cause and how many games reached each decision. |
| Opponent deviation | First uncovered replies divided by games reaching that covered opponent position with a reply. List continuations after leaves separately. |
| Clock | Median seconds left after the player's 20th move in games through Black’s 20th with a reading. For think time use consecutive same-player clock readings plus increment. Flag missing or inconsistent clocks. |
| Delayed practice | First timed book answer per UTC day, repertoire, position and input mode. Count timeouts as misses. Exclude review, correction and off-book answers. Show unique positions and median correct time. Report scheduled reviews separately. |
| Opportunity and conversion | Among eligible real games, count those reaching an authored positive cue. Of first opportunities with an actual response, count the intended tactic played. Report completion of an offered tactical sequence separately. |
| False sacrifice | First eligible negative cues where the specifically refuted move was played divided by first eligible negative cues with a response. Unlabeled boards remain unclassified. |
| Evaluation after exit | Compare the board immediately after the recorded departure or completed line with the board after five additional player moves. Use the same search budget and player perspective. Show early endings and missing evaluations separately. |
| Advantage conversion | Among games with an engine evaluation of at least +1.50 pawns for the player after Black’s tenth move, show wins, draws, losses and points scored. Keep time controls separate. |

Separate player losses from opponent mistakes with per-move analysis. When comparing PGNs and training logs, check the historical accepted moves as well as the position key. Preserve original results when a user changes books. Deduplicate overlapping log exports by stable event ID or, for legacy logs, by repertoire, run, time, key and answer. Accept current Opening Blitz v1 JSON. Do not guess recognition or continuation performance from those logs.

## How to choose a recommendation

1. A known board with poor recall belongs in Study. A correct answer followed by the wrong idea belongs in Recognition. A good opening followed by a costly move belongs in Beyond the Book.
2. For an uncovered reply, search the full repertoire by position first. If covered, suggest that lesson or a short-book addition. If already known via transposition, reuse the response.
3. Consider a new line after two independent games or one verified forcing miss. Prioritize repeated costly decisions, then clock cost and whether a cue recurs elsewhere. Use Maia probability as a tie-breaker. Show observed counts and model estimates separately.
4. Before export, replay the line, test a sensible refusal, compare the proposed move and a quieter candidate with the same Stockfish settings, and check for conflicts across transpositions. Flag an evaluation below −0.80 pawns for the player or a drop of at least half a pawn for manual review. These are review thresholds, not guarantees. Require explicit acceptance and export a separate PGN. Never overwrite the existing book.

**Worked example.** After `1.e4 d5 2.exd5 Qxd5 3.Nc3 Qd8`, the White starter lacks the reply but White Full contains `4.d4`. Suggest that position. After `1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Bc4 Nf6 5.e5 Qe7 6.O-O Nxe5`, check supplemental material before creating a branch. The plan after `7.Nxe5` depends on whether the d-pawn moves.

## Acceptance examples

- Replay a fixture with one complete line, one opponent departure, one own deviation, one transposition, one game ending before a decision and a duplicate. Count each included game once and preserve separate causes.
- Two overlapping exports, a later retry and a timeout must yield one first answer per eligible day and position. A changed book move must not make an old correct answer look wrong.
- Reversing the player color reverses evaluation perspective. A missing clock is never zero. A group with no opportunities shows no sample, never 0% accuracy.
- File-only review works without network access after the app loads. Direct import cancellation or a failed engine leaves earlier results readable. Make engine work opt-in, cancellable and resumable. Keep raw game files local and allow deletion.
