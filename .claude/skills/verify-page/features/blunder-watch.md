# Blunder Watch

A daily chess game plays itself out move by move; the player presses **Blunder** (or Space) when White blunders. Fast catches earn 100, 90 or 80 points, a flag on a move that wasn't a blunder costs 30, and the score goes on the **Daily Leaderboard**. One play per day. Journeys: `scripts/journeys/blunder-watch.mjs`.

## Sub-features

- **How to play** panel for first visits, **Dismiss** remembered (localStorage). `play-and-submit`.
- **Playback**: the board, "White/Black to move", the "n / 7" move counter, fast-forward after the last blunder, the checkmate banner. Every journey.
- **Flagging**: the **Blunder** button and Space, one flag per move, the live score panel. Every journey.
- **Submitting**: the username dialog at the end, results (**Game #n Complete**, points, Caught / Missed / False pos., rank), the stored submission and leaderboard entry. `play-and-submit`.
- **Failed submission**: **Couldn’t submit your score.** above the results, **Retry**. `failed-submit`. The message for a name that already has a score is not covered.
- **Shared username**: a name given to another game is used here without asking. `shared-username` (from Chesser Guesser).
- **Skip**: results worked out in the browser, nothing sent. `skip-username`.
- **You already played today** after a reload. `play-and-submit`, `skip-username`.
- **Copy Results**, **Analyze on Lichess**, **View Leaderboard** scroll, the blunder replay thumbnails: not covered.

## How to get to it (user POV)

Home page → **Blunder Watch** (or `/blunder-watch`). The game starts with **Start the game** (the big button under the board).

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); `redis-server` installed. Run `npm run verify -- --journey blunder-watch`, or one journey with `/play-and-submit`, `/failed-submit`, `/shared-username`, `/skip-username` or `/over-midnight`. For exploratory property-based testing over the same seeded setup, run `npm run bombadil -- blunder-watch` (add `--headed --no-scroll` to watch without random scroll actions; mutations live in `tests/mutations/blunder-watch.mjs`).

All five journeys seed today's game (UTC date) in the scratch Redis: scholar's mate, `e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#`, with plies 2 (Qh5) and 4 (Bc4) marked as blunders. They then play it the same way:

- **Start the game** → "White to move", "0 / 7".
- **At "1 / 7", click Blunder** on 1.e4 (not a blunder) → live score −30, the button disabled for that move.
- **Let "3 / 7" (2.Qh5) pass** → at "4 / 7" the score is still −30.
- **At "5 / 7", press Space** on 3.Bc4 → the button disables and the score is −30 plus 100, 90 or 80 (by reaction time).
- **Wait** → "Checkmate — White wins".

`play-and-submit` first opens the page (**How to play** shown, "7 moves") and dismisses **How to play**, then after the game:

- → **Enter Your Username** dialog opens.
- **Username** `verify_bot`, **Submit** → "Game #7 Complete", the live score in points, Caught 1 / Missed 1 / False pos. 1, "You ranked #1 of 1 players today"; `blunderWatch:submission:<date>:verify_bot` stored with the same score and counts.
- → the **Daily Leaderboard** lists verify_bot (you).
- **Reload** → "You already played today", no **How to play**, no start button.

`failed-submit` breaks the submit request: the results show under **Couldn’t submit your score.** with no rank and nothing stored; **Retry**, with the request working again, stores and ranks the same score.

`shared-username` starts in **Chesser Guesser** (today's puzzles seeded): **Ranked**, **Username** `verify_bot`, **Submit** → "0/4 Completed". It then opens Blunder Watch and plays the game → no username dialog, the results with "You ranked #1 of 1 players today", and the one stored submission is verify_bot's.

`skip-username`, after the game:

- **Skip** in the username dialog → the same results with no rank, and no `blunderWatch:submission:*` key in Redis.
- **Reload** → "You already played today".

`over-midnight` starts the browser's clock at 23:59:54 UTC, so the day changes during the game. The submission is stored under the day the game began.

## Gotchas

- The day's game is keyed by the **UTC** date.
- Desktop and phone each render their own copy of the main button and score panel and hide the other with CSS; select with `:visible`.
- Space flags only when no button has focus (a focused button would click instead, which is also a flag), so the journey blurs first.
- Labels such as "White TO MOVE" are upper-cased by CSS; match text case-insensitively.
- Move timing comes from the game's pacing (White moves 2 s in the opening, Black 0.75 s, 0.4 s after the last blunder), so the whole game takes about 10 s.
- A fresh dev server bundles `chess.js` only when the lazily loaded board first asks for it, and reloads the page; the runner loads each feature's page once before its journeys so this happens before the first step.
