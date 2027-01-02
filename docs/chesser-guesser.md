# Chesser Guesser

At `/chesser-guesser`, estimate how Stockfish rates a real chess position. The slider ranges from −4 to +4 pawns in steps of 0.01.

## Modes

- **Endless** (default): one random position per page load. A guess counts when it picks the right side: the eval is over +0.2 and you guessed above 0, under −0.2 and you guessed below 0, or within ±0.2 and you guessed within ±0.2. Right answers build a streak; the best streak and games played are kept in localStorage (`chesserGuesser:maxStreak`, `:endlessCount`).
- **Ranked** (daily): the same four positions for everyone, per day. Each guess scores the gap to the eval in centipawns (`|guess − eval|`, `calculatePuzzleScore`), so **lower is better**. After all four, your total goes on the day's leaderboard. One submission per puzzle per user; progress resumes from localStorage (`chesserGuesser:dailyState`). Days are UTC (`daily.ts`).

Evals display with two decimals through the shared `formatEval` (`app/utils/chess/evaluation.ts`), because the ranked score is in hundredths of a pawn.

## Code

The page is `app/routes/chesser-guesser.tsx`. Ranked's puzzles, guesses and saved progress are in `app/features/chesser-guesser/hooks/use-ranked-day.ts`; which side counts as correct and which rounds stay reviewable are in `app/features/chesser-guesser/lib/rounds.ts`.

## Where positions come from

Not from this site: both modes fetch a random `{ fen, eval }` from a separate API Gateway endpoint, `https://f73vgbj1jk.execute-api.us-west-2.amazonaws.com/prod/chesserGuesser` (its own Lambda, deployed outside this repo). Endless calls it from the route loader on every page load. Ranked calls it four times the first time a date is requested, then caches the set in Redis so everyone gets the same four.

Each of Ranked's four puzzles gets three tries. If one still fails, the request answers 500 and nothing is cached, so the next request tries again; the page says **Couldn’t load today’s puzzles.** with **Retry**. If two requests fetch a new day at once, the first set stored wins and both get it. Endless falls back to the starting position with eval 0, also when the service takes over 5 seconds.

## API

| Method | Route | Does |
|---|---|---|
| `GET` | `/api/chesser-guesser/puzzles?date=` | The day's four puzzles (fetched and cached on first request) |
| `POST` | `/api/chesser-guesser/submit` | `{ username, date, puzzleIndex, guess }` → that puzzle's score; on the fourth, adds the total to the leaderboard |
| `GET` | `/api/chesser-guesser/leaderboard?date=&limit=&username=` | Top scores (ascending), plus your rank if `username` is given |

The [username](../DESIGN.md#usernames) is shared with the other games; a day begun under one name is finished under it. A puzzle that already has a guess answers 409 with the saved guess and total (`saved`), and the page carries on with those (`app/features/chesser-guesser/lib/send-guess.ts`): the first answer may have been lost on the way back. Rate limits, per address: 40 submissions an hour, and 30 leaderboard and 20 puzzle requests a minute.

## Redis

All expire after 7 days.

```
chesserGuesser:dailyPuzzles:{date}                      JSON set of 4 puzzles
chesserGuesser:submission:{date}:{username}:{index}     JSON submission (SET NX: one per puzzle)
chesserGuesser:completed:{date}:{username}              count of puzzles submitted
chesserGuesser:leaderboard:{date}                        ZSET username → total gap, lowest first
chesserGuesser:summary:{date}:{username}                 JSON totals for the leaderboard rows
```

## Tests

`tests/api/puzzles.test.ts`, `submit.test.ts`, `leaderboard.test.ts`, `tests/integration/daily-mode.test.ts`, `tests/unit/chesser-guesser-daily.test.ts`, `tests/unit/chesser-guesser-rounds.test.ts`, `tests/unit/chesser-guesser-send-guess.test.ts`, `tests/edge-cases/timezone.test.ts`.
