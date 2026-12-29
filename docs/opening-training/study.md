# Opening Blitz · Study and scheduled review

[Roadmap](roadmap.md) · [Next feature](recognition.md)

**Status.** Releases 1A and 1B are built (`docs/opening-blitz.md`, *Study and due reviews*).

**Goal.** Spend practice time where the player starts thinking. Preserve the current five-second Full Line drill as the default. Before this, Practice misses was untimed, the scheduler used the last five answers to favor weak or slow positions, and there was no calendar of due reviews.

## Release 1A · Pick a starting move and study a line

1. Choose a repertoire, opening filters and **Study**. Keep board or typed notation. Offer **Start at move** with the first available move as the default. Show the number of eligible starting positions before starting.
2. Interpret the number as the full move on the chosen side. White 5 means after Black’s fourth move. Black 5 means after White’s fifth. Respect a custom FEN’s side and number. Apply the branch filter first. If the filter fixes a longer prefix, start at the first player decision at or after the request on that path.
3. Pick among distinct eligible boards, initially favoring weak and unseen ones. Show the prior moves immediately with the last opponent move highlighted. Skipped moves earn no credit and generate no attempts. Only allow legal paths from the selected branches. Retain one eligible path for replay even if another reaches the same board sooner.
4. Continue down the line without a clock or strikes. Accept every repertoire move at the current position. When the player misses, allow another attempt or **Show move**. Show the PGN comment after the answer or reveal. Distinguish a legal alternative from an illegal move. Never call a move a blunder solely because the book omits it.
5. **Review line** replays the actual path from the original starting board through the last recorded move. Include previous, next and jump to first miss. Keep the attempted move alongside the expected answer. Rewind for study without recording extra attempts. Finish with **Retry position** and **Next line**.

Use the branch index and path helpers in `app/features/openingBlitz/lib/scheduler.ts`. For a requested depth, traverse by path depth as well as key. A shortest-path index alone loses longer transpositions. Guard against cycles and excessive depth. Drop lines ending before the requested turn. When none qualify, show the deepest available player move and let the player adjust it. Never silently restart at move one.

## Release 1B · Due reviews

Add **Due today** with a count, independent of Full Line. A session starts at the board to recall and ends each item after one player decision. Offer to continue the line in Study. Use the same input, replay and explanation controls.

| Event | Schedule change |
|---|---|
| First independent answer in Study or timed book play | Enroll that position. A correct response schedules tomorrow. A miss schedules relearning. |
| First correct unassisted response when due | Advance through intervals of 1, 3, 7, 14 and 30 days, then repeat 30 days. |
| Wrong book move, timeout, pass or reveal before success | Reset the interval to one day. Revisit once after three other cards if available. Tomorrow remains due even after a successful retry. |
| Correct early practice, assisted correction, replay or repeated success that day | Retain the next due date. Keep the attempt history. |
| Invalid SAN or unavailable engine | No scheduling change. A real clock expiry in the timed drill still counts once. |

Use local calendar dates for due days and UTC instants for events. On migration, start with an empty schedule and let people opt into previously practiced positions. Do not guess past due dates from aggregate stats. Serve overdue positions first, breaking ties by recent weakness. Use a default cap of ten distinct due positions per session. Show any remainder. Do not fill a small queue with repeats. Keep timed grades separate from study outcomes. Off-book moves, recognition and continuation play never move the recall interval.

## Acceptance examples

- In the White starter, choose the e5 branch and move five. A line through `1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Bc4 Nf6` asks for `5.e5`. Review shows all four prior moves. The log contains one new White answer.
- In the Black starter after `1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5`, move four asks for `4...d5`. Test a FEN starting on Black’s turn, a short line, two selected branches merging into one position and a repeated position.
- An independent hit on January 1 is due January 2. A due hit then schedules January 5. A miss then schedules January 6, even if the player gets the retry right. Verify reload, midnight and daylight-saving boundaries with a fake clock.
- Replacing a PGN with the same moves in another order keeps the schedule. Changing one accepted answer resets only that decision. Deleting a book removes its queue. Study never posts a score.

**Success measure.** Report first unaided due answers correct over attempts, grouped by elapsed days and input method. Show unique positions alongside the count. Keep speed in timed drills separate.
