# Blunder Watch

At `/blunder-watch`, a real Lichess game plays itself out move by move. Press the button when White blunders. Everyone gets the same game each day, and scores go on a daily leaderboard. The original requirements document is in this file's git history; this describes what was built.

## The game

- **A blunder** is one of the plies listed in the stored game's `blunderIndices`. The curation pipeline picks them from a depth-20 Stockfish analysis using Lichess's definition. Only White's moves can be flagged.
- **Pacing** (`app/utils/blunderWatch/pacing.ts`, `app/hooks/usePlayback.ts`): 1.5 s before the first move. In the first 18 plies White's moves show for 2 s and Black's for 0.75 s; after that, 3.5 s and 1.75 s. After the last blunder every move shows for 0.4 s (**FF**) and flags are ignored. Nothing pauses or rewinds it.
- **Input**: the button, or Space when no control has focus. One flag per move, only while that move is on screen.
- **Already played**: the day's result is kept in `localStorage` (`blunderWatch:lastResult`), so a reload shows **You already played today**. Leaving mid-game keeps nothing.

## Scoring

`app/utils/blunderWatch/scoring.ts`, used live in the browser and again on the server:

| Outcome | Points | Share square |
|---|---|---|
| Caught within 0.5 s | 100 | 🟩 |
| Caught within 1 s | 90 | 🟨 |
| Caught later | 80 | 🟧 |
| Missed | 0 | ⬜ |
| False positive | −30 | none |

The total can go below zero. The server recomputes it from the submitted flags, but trusts their reaction times. The page has the blunder list from the start, because it scores live; only the public game API leaves it out.

## After the game

A player without a [username](../DESIGN.md#usernames) is asked for one; **Skip** shows the results without sending them. The results show the total, caught, missed and false positives, a share text, a link to the game on Lichess and a replay of each blunder. If the submission fails, the page shows results worked out in the browser under **Couldn’t submit your score.** with **Retry**. If the name already has a score that day, it says so and shows this game's results.

Ties on the leaderboard go to the earlier submission. The leaderboard refreshes every minute.

## API

Schemas are in `app/contracts/blunderWatch.ts` and [the API docs](api.md#blunder-watch).

| Method | Path | Does |
|---|---|---|
| `GET` | `/api/blunderWatch/game` | The day's game without its blunders and evals, and when it expires. The page's own loader reads Redis directly |
| `POST` | `/api/blunderWatch/submit` | Scores `{ username, date, flags }`; today or yesterday, once per name, 10 an hour per address |
| `GET` | `/api/blunderWatch/leaderboard` | Top scores, plus `userRank` for a named player below them |

## Redis

Days are UTC. The pipeline that writes the games is outside this repository: `load_games.py` in [blunder-tagger](https://github.com/trbarron/blunder-tagger), run by hand. It gives each game 90 days from when it's loaded, so one dated later than that expires before its day.

Every Monday `scripts/check-blunder-watch-games.mjs` asks the live API for the next 14 days' games, and the Weekly workflow fails if one is missing or expires before its day ends.

```
blunderWatch:game:{date}                    JSON game, written by the pipeline
blunderWatch:submission:{date}:{username}   JSON result (SET NX: one per day), 7 days
blunderWatch:summary:{date}:{username}      JSON result for the leaderboard rows, 7 days
blunderWatch:leaderboard:{date}             ZSET username → score × 1e9 plus a time term, 7 days
```

## Tests

- `tests/utils/contractProperties.test.ts`: scoring properties.
- `tests/api/blunderWatchGame.test.ts`, `tests/scripts/blunderWatchGames.test.ts`: the public game and the weekly check on it.
- `tests/api/dailySubmissionLimits.test.ts`: submission dates and rate limits.
- `npm run verify -- --journey blunder-watch`: plays a seeded game in a browser.
- `npm run bombadil -- blunder-watch`, with its mutations in `tests/mutations/blunderWatch.mjs`.
