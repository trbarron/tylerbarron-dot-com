# Chesser Guesser

Guess the engine's evaluation of a chess position with a slider. **Endless** serves random positions forever and counts a streak of guesses that picked the right side. **Ranked** gives everyone the same four puzzles a day, scores each guess by its distance from the engine (lower wins) and puts finished players on the **Daily Leaderboard**. Journeys: `scripts/journeys/chesser-guesser.mjs`.

## Sub-features

- **Endless guess**: slider, **Submit**, **Last Round** panel (Your Guess, Actual, Difference), a new position after each guess. `endless-guess`.
- **Streak and counts**: **Current Streak**, **Best Streak**, **Rounds Played**; the last two survive a reload (localStorage). `endless-guess`.
- **Review**: **View All**, **Older puzzle** / **Newer puzzle**, **Copy FEN**, **Exit Review**. `review` (Copy FEN not covered).
- **Ranked day**: username dialog, four puzzles, **Progress** panel (Total Score, Last, n/4 Completed), **Daily Results** dialog, **Complete! Nice!** banner, resume after a reload. `ranked-day`.
- **Daily Leaderboard** section and the 60-second leaderboard poll. `ranked-day` (after finishing).
- Endless prompt to try Ranked after several rounds: not covered.

## How to get to it (user POV)

Home page → **Chesser Guesser** (or `/chesser-guesser`). The page opens in **Endless**. **Ranked** is the second button above the board; the first time, it asks for a username.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); `redis-server` installed; the position API reachable (`--doctor` checks it). Run `npm run verify -- --journey chesser-guesser`, or one journey with `/endless-guess`, `/review` or `/ranked-day`.

`endless-guess`:

- **Open**: `open()` → Endless selected, **Rounds Played** 0, pieces on the board, and the "White/Black to move" badge names the side the board is drawn from.
- **Guess +1.50**: `slider.fill('150')`, the button reads "Submit +1.50", click → **Rounds Played** 1, **Last Round** shows Your Guess +1.50.
- **Streak**: → **Current Streak** and **Best Streak** are 1 if Actual > +0.20, else 0.
- **New position**: → **Submit** is ready again and the pieces differ from before.
- **Reload**: `open()` → **Rounds Played** 1 and **Best Streak** kept; **Current Streak** back to 0.

`review`:

- **Two rounds**: guess +1.50, then −1.50 → **Rounds Played** 2.
- **View All** → panel titled "Puzzle #2 of 2", Your Guess −1.50, slider hidden, the badge names the reviewed position's side to move.
- **Older puzzle** → "Puzzle #1 of 2", Your Guess +1.50, **Older puzzle** disabled, badge again matches the board.
- **Exit Review** → **Last Round** panel and the slider are back.
- **View All, then Endless** → review closes and the slider is back. (Choosing a mode also clears the **Last Round** panel.)

`ranked-day` seeds the scratch Redis with four known puzzles for today (evals +0.50, −1.25, +2.80, −0.15; the last is Black to move) and guesses +1.00, −1.00, +2.50, 0.00, for scores 50, 25, 30, 15:

- **Ranked** → **Enter Your Username** dialog.
- **Username** `verify_bot`, **Submit** → dialog closes, "0/4 Completed", **Total Score** 0.
- **Puzzles 1–2**: each guess → **Total Score** 50 then 75, "Last: +50" / "+25", "n/4 Completed", the result panel titled "Puzzle #n Complete", and `chesserGuesser:submission:<date>:verify_bot:<i>` stored with that guess and score.
- **Reload, Ranked** → no dialog, "2/4 Completed", **Total Score** 75.
- **Puzzles 3–4** → 105, then 120; **Daily Results** opens and lists VERIFY_BOT with 120; `chesserGuesser:leaderboard:<date>` scores `verify_bot` 120; the result panel says "Puzzle #4 Complete".
- **Close** → the page's **Daily Leaderboard** lists VERIFY_BOT, **Complete! Nice!** shows, the button reads "Daily Complete!" and is disabled.
- **Reload, Ranked** → still "Daily Complete!", disabled.

## Gotchas

- The API refuses a second ranked submission from one user within 2 seconds, and the page waits 1.5 s before showing the next puzzle; the journey waits out the gap rather than retrying.
- Endless positions come from the live position API (a read-only GET), so the position and its eval vary per run. The streak step derives its expectation from the shown Actual. A repeated position (1 in ~400) would fail **New position**.
- After an endless guess the button reads "Loading..." until the page reloads its data from the position API. It usually takes well under a second, but a cold API or the dev server's first compile has taken over 5, so waits for the next position allow 20 s.
- "Today" is the machine's local date, on both the page and the API; a run across midnight can disagree with its seed.
- The submit button's accessible name joins its two lines ("Submit+1.50"); match it with `\s*`.
- Open findings (December 2026), so these steps fail on `main` until fixed:
  - **Close**: the page's **Daily Leaderboard** still says "No scores yet today" after finishing; it only refreshes on its next 60-second poll. The **Daily Results** dialog is correct.
  - **Reload, Ranked** after finishing: the finished day starts over at puzzle 1 ("Submit" instead of "Daily Complete!"). Storage restore skips a completed day, and loading the puzzles then saves a new empty day over it; a replayed guess gets "You already submitted this puzzle".
  - **Puzzle 4**: the result panel says "Puzzle #3 Complete". It numbers by the index of the puzzle in play, which stays at 3 on the last one (and reads "#0" for 1.5 s after the first guess).
  - **Review**: the "to move" badge shows the live position's side, not the reviewed one's. It fails **View All** or **Older puzzle** whenever the two differ (about half of runs, since endless positions are random).
  - The first failing step ends the journey, so on `main` the run stops at **Puzzle 4**; the two findings above it are proven by temporarily skipping it.
