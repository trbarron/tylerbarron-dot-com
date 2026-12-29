# API and data contracts

<!-- Generated from app/contracts/ by `npm run docs:api`. Edit the contracts, not this file: CI fails when they disagree. -->

Every HTTP endpoint the site serves (39) and the data it shares with other programs. The zod schemas in `app/contracts/` are the source: routes validate requests with them, and responses are typed and tested against them.

Machine-readable copies: [api/openapi.json](api/openapi.json) (OpenAPI 3.1) and, for data another program writes or reads, the JSON Schema files in [api/data/](api/data/).

## Conventions

- Requests and responses are JSON unless an endpoint says otherwise.
- A failed request answers with `ApiError`, `{ error: string }`, under the status listed. The message is fit to show the person.
- A method an endpoint doesn’t list answers 405.
- Query parameters are strings. An empty one counts as missing.
- Rate limits are fixed windows counted per client IP address unless noted. Over the limit answers 429 with `Retry-After` in seconds.
- Types use TypeScript notation. `integer` is a whole number. Comments carry each field’s description and limits.
- Data in Redis outlives a deploy, so a change to a stored shape must read what the previous version wrote.

## Contents

- [Chesser Guesser](#chesser-guesser): 3 endpoints, 5 data contracts
- [Opening Blitz](#opening-blitz): 4 endpoints, 4 data contracts
- [Blunder Watch](#blunder-watch): 3 endpoints, 3 data contracts
- [Multiple Choice Chess](#multiple-choice-chess): 7 endpoints, 2 data contracts
- [Collaborative Checkmate](#collaborative-checkmate): 4 endpoints, 5 data contracts
- [Marginal Maia Mentor](#marginal-maia-mentor): 7 endpoints, 5 data contracts
- [Book club](#book-club): 2 endpoints, 2 data contracts
- [Vampire Survivors Bot Lab](#vampire-survivors-bot-lab): 2 endpoints, 2 data contracts
- [Camel Up Cup](#camel-up-cup): 1 endpoint, 2 data contracts
- [Pokémon Cup](#pokmon-cup): 1 endpoint, 1 data contract
- [Media Format Appreciation Profile](#media-format-appreciation-profile): 4 endpoints, 3 data contracts
- [Runescape Rascals](#runescape-rascals): 1 endpoint, 3 data contracts
- [National Pizza Ratings](#national-pizza-ratings): 0 endpoints, 4 data contracts
- [Cat Work Tracker](#cat-work-tracker): 0 endpoints, 3 data contracts

## Shared with other programs

| Data | Where | Written by | Read by |
| --- | --- | --- | --- |
| Chesser Guesser: Puzzle service | Third-party HTTP `GET https://f73vgbj1jk.execute-api.us-west-2.amazonaws.com/prod/chesserGuesser` | The chesserGuesser Lambda behind API Gateway (Python and DynamoDB, outside this repository). | The page loader (endless mode) and `GET /api/chesserGuesser/puzzles`. |
| Blunder Watch: Daily game | Redis `blunderWatch:game:{YYYY-MM-DD}` | The Blunder Watch curation pipeline, outside this repository (tests seed one in scripts/journeys/blunder-watch.mjs). | The page loader, `GET /api/blunderWatch/game` and `POST /api/blunderWatch/submit`. |
| Camel Up Cup: Leaderboard | CDN `/images/camel-up/leaderboard.json (bucket key images/camel-up/leaderboard.json)` | The tournament runner in the Camel_Up_Cup_2K18 repository, run by hand and uploaded to the CDN bucket. | The /camel-up-cup page loader, through CloudFront on the site’s own origin. |
| Runescape Rascals: Live fast lane | Redis `runescapeRascals:snapshot:fast` | The party’s orchestrator (`runscape-local/agents/lanes.ts`), every 15 seconds. | `GET /api/runescapeRascals/snapshot` and the `/runescape-rascals` page loader. |
| Runescape Rascals: Live sections | Redis `runescapeRascals:snapshot:{core\|log\|history\|routes\|achievements\|scorecard}` | The party’s orchestrator (`runscape-local/agents/lanes.ts`), on slower cadences. | `GET /api/runescapeRascals/snapshot` and `/runescape-rascals`, cached in-process (30 s for `core`/`log`, 150 s for the rest) and merged with the fast lane. |
| Runescape Rascals: Full snapshot (legacy & archive) | Redis `runescapeRascals:snapshot (plain JSON, 7-day TTL) and runescapeRascals:archive (gzipped JSON, no expiry)` | Older orchestrator builds (`runescapeRascals:snapshot`) and `scripts/archive-rascals.mjs` (`runescapeRascals:archive`). | `GET /api/runescapeRascals/snapshot` and `/runescape-rascals` as fallbacks when no live split publication is present. |
| National Pizza Ratings: Smoothed score grid | CDN `/images/pizza/pizza-network.json (repo: public/images/pizza/pizza-network.json)` | `scripts/generate-pizza-data.py` (from the external Google Places SQLite scrape). | `PizzaScoringMap.tsx` (fetched same-origin; the CDN bucket sends no CORS headers). |
| National Pizza Ratings: Domino’s store locations | CDN `/images/pizza/dominos-locations.json (repo: public/images/pizza/dominos-locations.json)` | `scripts/generate-pizza-data.py`. | `PizzaScoringMap.tsx` (store ratings layer). |
| National Pizza Ratings: Town lookup index | CDN `/images/pizza/pizza-places.json (repo: public/images/pizza/pizza-places.json)` | `scripts/generate-pizza-data.py` (combining the scrape with Census Gazetteer places). | `app/utils/pizza/towns.ts` ("Check your town" search). |
| National Pizza Ratings: ZIP lookup index | CDN `/images/pizza/pizza-zips.json (repo: public/images/pizza/pizza-zips.json)` | `scripts/generate-pizza-data.py` (combining the scrape with Census ZIP/place overlaps). | `app/utils/pizza/towns.ts` ("Check your town" search). |
| Cat Work Tracker: Summary endpoint | Third-party HTTP `GET https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint` | The `cat-finder` repository Lambdas (AWS API Gateway, us-west-2). | The `/cat-tracker` page loader (SSR) and 4-minute client poll. |
| Cat Work Tracker: Details endpoint | Third-party HTTP `GET https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint/details` | The `cat-finder` repository Lambdas. | The `/cat-tracker` browser client when "Show Details" is opened. |
| Cat Work Tracker: Camera frame endpoint | Third-party HTTP `GET https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint/image` | The `cat-finder` repository Lambdas. | `app/components/CatImage.tsx` in the browser. |

## Chesser Guesser

Page: `/chesser-guesser` · Background: [docs/chesser-guesser.md](chesser-guesser.md)

### `GET /api/chesserGuesser/puzzles`

A day’s four puzzles. The first request for a day fetches them from the puzzle service and keeps them a week.

- **Rate limit:** 20 per minute per IP address (sliding window)
- **Cache-Control:** `public, max-age=3600`
- If the service fails three times for a puzzle, the request fails and nothing is kept.

**Query**

```ts
{
  date?: string // Defaults to today (the server’s date: UTC in production). · /^\d{4}-\d{2}-\d{2}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The puzzles. | `CgDailyPuzzleSet` |
| 400 | A bad date. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`. | below |
| 500 | Redis or the puzzle service failed. | `ApiError` |

`429`

```ts
{
  error: string // A message fit to show the person.
  retryAfter: integer // Seconds.
  resetAt: integer // ms since the epoch
}
```

### `POST /api/chesserGuesser/submit`

Submit a guess for one of the day’s puzzles, once per puzzle per name.

- **Rate limit:** 40 per hour per IP address
- **Rate limit:** 1 per 2 s per username (sliding window)
- A name joins the leaderboard once it has submitted all four puzzles.

**Body**

```ts
{
  username: string // /^[A-Za-z0-9_]{1,20}$/
  date?: string // Defaults to today; only today or yesterday. · /^\d{4}-\d{2}-\d{2}$/
  puzzleIndex: integer // 0–3
  guess: number // Centipawns, White-positive.
  actualEval?: unknown // Ignored: the server looks the eval up.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | This puzzle’s score and the day so far. | below |
| 400 | A bad field, or a day other than today or yesterday. | `ApiError` |
| 404 | The day’s puzzles were never fetched, or no puzzle at that index. | `ApiError` |
| 409 | Already submitted this puzzle. | `ApiError` |
| 429 | Over a limit: the hourly one answers `ApiError`, the cooldown adds `retryAfter` and `resetAt`. Header: `Retry-After`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`. | below |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  score: number // Centipawns off on this puzzle.
  totalScore: number
  puzzlesCompleted: integer // 1–4
}
```

`429`

```ts
{
  error: string // A message fit to show the person.
  retryAfter?: integer // Seconds.
  resetAt?: integer // ms since the epoch
}
```

### `GET /api/chesserGuesser/leaderboard`

A day’s best totals, and the asking player’s row when they’re below them.

- **Rate limit:** 30 per minute per IP address (sliding window)
- **Cache-Control:** `public, max-age=60`

**Query**

```ts
{
  date?: string // Defaults to today (the server’s date: UTC in production). · /^\d{4}-\d{2}-\d{2}$/
  limit?: string // Rows to return, 1–100. Default 50. · /^-?\d+$/
  username?: string // Adds `userRank` when that player is outside the top `limit`.
  t?: string // Ignored: the page adds the time to skip caches.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The standings. | below |
| 400 | A bad date or limit. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`. | below |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  leaderboard: CgLeaderboardEntry[]
  userRank: CgLeaderboardEntry | null
  totalPlayers: integer
  date: string // /^\d{4}-\d{2}-\d{2}$/
}
```

`429`

```ts
{
  error: string // A message fit to show the person.
  retryAfter: integer // Seconds.
  resetAt: integer // ms since the epoch
}
```

### Data: Puzzle service

| | |
| --- | --- |
| Where | Third-party HTTP: `GET https://f73vgbj1jk.execute-api.us-west-2.amazonaws.com/prod/chesserGuesser` |
| Format | JSON, with the position as a JSON string in `body` |
| Written by | The chesserGuesser Lambda behind API Gateway (Python and DynamoDB, outside this repository). |
| Read by | The page loader (endless mode) and `GET /api/chesserGuesser/puzzles`. |
| JSON Schema | [api/data/chesser-guesser-puzzle-service.schema.json](api/data/chesser-guesser-puzzle-service.schema.json) |

- An answer that doesn’t fit is treated as a failed call: the page shows the start position, the daily set retries.

Value: `CgUpstreamResponse`

### Data: Daily puzzles

| | |
| --- | --- |
| Where | Redis: `chesserGuesser:dailyPuzzles:{date}` |
| Format | JSON string |
| Written by | The first `GET /api/chesserGuesser/puzzles` for a day. |
| Read by | puzzles, and submit (the authoritative evals). |
| Expires | 7 days |

Value: `CgDailyPuzzleSet`

### Data: Submissions

| | |
| --- | --- |
| Where | Redis: `chesserGuesser:submission:{date}:{username}:{puzzleIndex}, chesserGuesser:completed:{date}:{username}, chesserGuesser:summary:{date}:{username}` |
| Format | JSON string set with NX (one per puzzle); an integer count; a JSON summary |
| Written by | `POST /api/chesserGuesser/submit` |
| Read by | submit and the leaderboard. |
| Expires | 7 days |

Value:

```ts
{
  username: string
  date: string // /^\d{4}-\d{2}-\d{2}$/
  puzzleIndex: integer // 0–3
  guess: number
  actualEval: number
  score: number
  timestamp: integer // ms since the epoch
}
```

### Data: Leaderboard

| | |
| --- | --- |
| Where | Redis: `chesserGuesser:leaderboard:{date}` |
| Format | sorted set: username → total centipawns off, ascending (lowest is best) |
| Written by | submit, once a name has all four puzzles in. |
| Read by | `GET /api/chesserGuesser/leaderboard` |
| Expires | 7 days |

### Data: Sliding-window limits

| | |
| --- | --- |
| Where | Redis: `ratelimit:puzzles:{ip}, ratelimit:leaderboard:{ip}, ratelimit:cooldown:{username}` |
| Format | sorted set of request times (ms), trimmed to the window on each check |
| Written by | utils/chesserGuesser/rateLimit.server.ts |
| Read by | The same. |
| Expires | Twice the window |

### Types

#### CgDailyPuzzleSet

A day’s four puzzles, the same for everyone.

```ts
{
  date: string // /^\d{4}-\d{2}-\d{2}$/
  puzzles: CgPuzzle[] // 4 items
  seed: integer // The date as YYYYMMDD.
}
```

#### CgLeaderboardEntry

```ts
{
  rank: integer // ≥ 1
  username: string
  score: integer // Total centipawns off across the four puzzles: lower is better.
  completedPuzzles: integer // 0–4
  timestamp: integer // ms since the epoch; when they last submitted; 0 if unknown.
}
```

#### CgPuzzle

```ts
{
  fen: string
  eval: integer // Centipawns, White-positive.
}
```

#### CgUpstreamResponse

What the puzzle service answers.

```ts
{
  body: string // JSON for a `CgUpstreamPosition`: the Lambda proxy response, passed through.
}
```

## Opening Blitz

Page: `/opening-blitz` · Background: [docs/opening-blitz.md](opening-blitz.md)

### `POST /api/openingBlitz/player`

Use a username in this browser, claiming it if it’s new. Each browser gets its own token, so a name works on several devices.

- **Rate limit:** 10 per hour per IP address

**Body**

```ts
{
  username: string // Case-insensitive: the first spelling used is kept. · /^[A-Za-z0-9_]{1,20}$/
  unclaimed?: string // The `unclaimed` id from a run posted just before: its points move to this name. · /^[A-Za-z0-9_-]{16}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The name (first spelling) and this browser’s token for it. | below |
| 400 | Not JSON, or a bad username. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  username: string
  token: string // /^[A-Za-z0-9_-]{32}$/
}
```

### `POST /api/openingBlitz/run`

Add a finished run to the all-players total and, with a token, to that player’s own.

- **Rate limit:** 120 per hour per IP address

**Body** — A finished timed run, scored in the browser. The server checks the numbers are possible: correct ≤ attempts, score ≤ the most `correct` answers can earn.

```ts
{
  score: integer // ≥ 0
  correct: integer // ≥ 0
  attempts: integer // 1–5000
  runId?: string // Makes a retry count once. Older tabs post without one. · /^[A-Za-z0-9_-]{12,64}$/
  token?: string // A player token. A malformed or unknown one answers 401.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Counted. | below |
| 400 | Not JSON, or impossible numbers. | `ApiError` |
| 401 | Unknown player token. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  unclaimed?: string // Sent for a scoring run with no token: post it with a new username within an hour to credit it.
}
```

### `POST /api/openingBlitz/practice`

Append to, or read a page of, the player’s practice log, shared by their devices.

- **Auth:** `token`: the player’s token from `/api/openingBlitz/player`.
- **Rate limit:** 1800 per hour per IP address
- **Cache-Control:** `no-store`
- Every failure says only `Practice log unavailable.`; the status tells them apart.
- Bodies over 256 KB answer 413; the browser splits the batch and retries.

**Body**

```ts

  | {
  action: "read"
  token: string // /^[A-Za-z0-9_-]{32}$/
  after?: string // The `next` of the previous page. · /^[a-zA-Z0-9_-]{1,120}$/
}
  | {
  action: "append"
  token: string // /^[A-Za-z0-9_-]{32}$/
  device: string // This browser’s id. · /^[a-zA-Z0-9_-]{1,100}$/
  events: ObPracticeEvent[] // 1–10 items
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | For `read`, a page of rows; for `append`, a receipt. | below |
| 400 | Not JSON, or a bad action, page or event. | `ApiError` |
| 401 | A malformed or unknown token. | `ApiError` |
| 413 | Body over 256 KB. | `ApiError` |
| 429 | Over the rate limit. | `ApiError` |
| 503 | Storage failed. | `ApiError` |

`200`

```ts

  | {
  rows: ObPracticeRow[]
  next?: string // Absent on the last page.
}
  | {
  saved: true
}
```

### `GET /api/openingBlitz/leaderboard`

The all-players total, the top 20 players, and the asking player’s row.

- **Cache-Control:** `no-store`

**Query**

```ts
{
  username?: string // Adds `you`. A malformed name is ignored. · /^[A-Za-z0-9_]{1,20}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The standings. | `ObStandings` |
| 500 | Redis failed. | `ApiError` |

### Data: Totals

| | |
| --- | --- |
| Where | Redis: `openingBlitz:total, openingBlitz:runs, openingBlitz:totals` |
| Format | two integer strings (all points, all runs) and a sorted set: username → points |
| Written by | `POST /api/openingBlitz/run` (one Lua script, with the receipt) and `/player` (credits an unclaimed run). |
| Read by | `GET /api/openingBlitz/leaderboard` |

### Data: Usernames and tokens

| | |
| --- | --- |
| Where | Redis: `openingBlitz:name:{lower-case username}, openingBlitz:token:{sha256 of token}` |
| Format | strings: the first spelling of the name; the name a token belongs to |
| Written by | `POST /api/openingBlitz/player` |
| Read by | The run and practice routes, to turn a token into a name. |

- Only a hash of each token is stored.

### Data: Run receipts and unclaimed runs

| | |
| --- | --- |
| Where | Redis: `openingBlitz:receipt:{username}:{runId}, openingBlitz:unclaimed:{claim id}` |
| Format | strings: the claim id a run was answered with; the points of a run posted without a name |
| Written by | `POST /api/openingBlitz/run` |
| Read by | `POST /api/openingBlitz/run` (a retry gets the first answer) and `/player` (credits the points). |
| Expires | 1 hour |

### Data: Practice log

| | |
| --- | --- |
| Where | DynamoDB: `table $PRACTICE_LOG_TABLE (infra/practice-log.mjs); in development, Redis hash practice:{player}` |
| Format | item per event: player (partition key, lower-case name), eventId (sort key), payload (the row as JSON) |
| Written by | `POST /api/openingBlitz/practice` with `append`; a put never overwrites an existing eventId. |
| Read by | `POST /api/openingBlitz/practice` with `read`. |

- eventId is `answer-<eventId>`, `game-<id>`, or `start-`/`end-<run id>`.

Value: `ObPracticeRow`

### Types

#### ObPracticeEvent

An event in a practice log, stored as sent: other fields survive. Full types in features/openingBlitz/lib/.

```ts

  | {
  kind: "answer"
  data: {
    runId: string // /^[a-zA-Z0-9_-]{1,100}$/
    eventId: string // `<runId>-…` · /^[a-zA-Z0-9_-]{1,100}$/
    repertoireId: string // /^[a-zA-Z0-9_-]{1,100}$/
    at: integer // ≥ 0
    kind: "book" | "offBook" | "recognition" // `offBook` and `recognition` are only in logs from before those modes were removed.
    outcome: "right" | "wrong" | "time" | "unchecked"
    key: string
    played: string
    moves: string[]
    book: string[]
    ms: number | null
    [key: string]: unknown
  }
  [key: string]: unknown
}
  | {
  kind: "run"
  data: {
    id: string // /^[a-zA-Z0-9_-]{1,100}$/
    repertoireId: string // /^[a-zA-Z0-9_-]{1,100}$/
    startedAt: integer // ≥ 0
    endedAt: integer | null // Null while the run is going.
    timed: boolean
    config: Record<string, unknown>
    [key: string]: unknown
  }
  [key: string]: unknown
}
  | {
  kind: "game"
  data: {
    game: {
      id: string // /^[a-zA-Z0-9_-]{1,100}$/
      startedAt: integer // ≥ 0
      endedAt: integer // ≥ 0
      moves: unknown[]
      scenario: unknown
      [key: string]: unknown
    }
    [key: string]: unknown
  }
  [key: string]: unknown
}
```

#### ObPracticeRow

A stored practice-log row.

```ts
{
  version: 1
  device: string
  event: ObPracticeEvent
}
```

#### ObStanding

```ts
{
  rank: integer // ≥ 1
  username: string
  total: number
}
```

#### ObStandings

The shared leaderboard.

```ts
{
  total: number // Every run’s points, named players or not.
  runs: integer
  players: integer
  top: ObStanding[] // ≤ 20 items
  you: ObStanding | null // The asking player’s row, if they have points.
}
```

## Blunder Watch

Page: `/blunder-watch` · Background: [docs/blunder-watch.md](blunder-watch.md)

### `GET /api/blunderWatch/game`

The day’s game, without which plies were blunders.

- **Cache-Control:** `public, max-age=3600`

**Query**

```ts
{
  date?: string // Defaults to today (UTC). · /^\d{4}-\d{2}-\d{2}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The game. | `BwPublicGame` |
| 400 | A bad date. | `ApiError` |
| 404 | No game for that day. | `ApiError` |
| 500 | Redis failed, or the stored game doesn’t fit `BwStoredGame`. | `ApiError` |

### `POST /api/blunderWatch/submit`

Submit the day’s flags, once per name. The server scores them against the stored blunders.

- **Rate limit:** 10 per hour per IP address

**Body**

```ts
{
  username: string // /^[A-Za-z0-9_]{1,20}$/
  date?: string // Defaults to today (UTC); only today or yesterday. · /^\d{4}-\d{2}-\d{2}$/
  flags: unknown[] // `Flag`s. Ones out of range are dropped; a flag per ply counts once.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The score, rank and field size. | below |
| 400 | A bad username or date, a day other than today or yesterday, or flags not a list. | `ApiError` |
| 404 | No game for that day. | `ApiError` |
| 409 | This name already submitted for that day. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  totalScore: number
  blundersCaught: integer
  blundersMissed: integer
  falsePositives: integer
  blunderResults: Array<{
    moveIndex: integer
    evalBefore: number
    evalAfter: number
    outcome: "caught_fast" | "caught_medium" | "caught_slow" | "missed"
    points: number
    reactionTimeMs?: number
  }>
  resultEmoji: string // One square per blunder, for sharing.
  rank: integer | null
  totalPlayers: integer
}
```

### `GET /api/blunderWatch/leaderboard`

A day’s top scores, and the asking player’s row when they’re below them.

- **Cache-Control:** `public, max-age=60`

**Query**

```ts
{
  date?: string // Defaults to today (UTC). · /^\d{4}-\d{2}-\d{2}$/
  limit?: string // Rows to return, clamped to 1–100. Default 50. · /^-?\d+$/
  username?: string // Adds `userRank` when that player is outside the top `limit`.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The standings. | below |
| 400 | A bad date or limit. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  leaderboard: BwLeaderboardEntry[]
  userRank: BwLeaderboardEntry | null
  totalPlayers: integer
  date: string // /^\d{4}-\d{2}-\d{2}$/
}
```

### Data: Daily game

| | |
| --- | --- |
| Where | Redis: `blunderWatch:game:{YYYY-MM-DD}` |
| Format | JSON string |
| Written by | The Blunder Watch curation pipeline, outside this repository (tests seed one in scripts/journeys/blunder-watch.mjs). |
| Read by | The page loader, `GET /api/blunderWatch/game` and `POST /api/blunderWatch/submit`. |
| JSON Schema | [api/data/blunder-watch-game.schema.json](api/data/blunder-watch-game.schema.json) |

- The page and the API key the day by UTC date. A stored game that doesn’t fit fails the request and is logged.

Value: `BwStoredGame`

### Data: Submission and summary

| | |
| --- | --- |
| Where | Redis: `blunderWatch:submission:{date}:{username}, blunderWatch:summary:{date}:{username}` |
| Format | JSON strings; the submission is set with NX, so a name submits once a day |
| Written by | `POST /api/blunderWatch/submit` |
| Read by | submit (the duplicate check) and `GET /api/blunderWatch/leaderboard` (the summary) |
| Expires | 7 days |

Value: `BwSubmission`

### Data: Leaderboard

| | |
| --- | --- |
| Where | Redis: `blunderWatch:leaderboard:{date}` |
| Format | sorted set: username → score × 1e9 plus a time term, so an earlier equal score ranks higher |
| Written by | `POST /api/blunderWatch/submit` |
| Read by | `GET /api/blunderWatch/leaderboard`, submit (rank) |
| Expires | 7 days |

### Types

#### BwLeaderboardEntry

```ts
{
  rank: integer // ≥ 1
  username: string
  score: number
  blundersCaught: integer
  falsePositives: integer
  timestamp: integer // ms since the epoch; when they submitted; 0 if unknown.
}
```

#### BwPublicGame

A daily game without its answers: which plies were blunders stays on the server.

```ts
{
  gameNumber: integer
  date?: string // /^\d{4}-\d{2}-\d{2}$/
  whiteElo: number
  blackElo: number
  moves: string[]
  blunderCount: integer
  pacing: integer[] // ms to show each ply before the next, at normal speed.
}
```

#### BwStoredGame

A daily game, as the curation pipeline writes it.

```ts
{
  gameId: string // `bw-<game number>`. · /^bw-\d+$/
  date?: string // The day it is for; the key says so too. · /^\d{4}-\d{2}-\d{2}$/
  whiteElo: number
  blackElo: number
  moves: string[] // SAN, one per ply. · ≥ 1 items
  blunderIndices: integer[] // 0-based plies that were blunders. · each ≥ 0
  evals: number[] // Centipawns after each ply, White-positive.
  gameUrl?: string // URL of the original Lichess game.
}
```

#### BwSubmission

```ts
{
  username: string
  date: string // /^\d{4}-\d{2}-\d{2}$/
  score: number
  blundersCaught: integer
  blundersMissed: integer
  falsePositives: integer
  resultEmoji: string
  gameNumber: integer
  timestamp: integer // ms since the epoch
}
```

## Multiple Choice Chess

Page: `/multiple-choice-chess` · Background: [docs/multiple-choice-chess.md](multiple-choice-chess.md)

### `POST /api/multipleChoiceChess/create`

Start a game and take white. It waits in the lobby until someone joins.

- **Rate limit:** 20 per hour per IP address

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The new game. | below |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  game_id: string
  player_id: string // Keep it: it proves which side is moving.
  color: "white"
  state: McPublicGame
}
```

### `POST /api/multipleChoiceChess/join`

Take black in a game by code, or in the newest waiting game when no code is given.

- A body that is missing or not JSON is a quick match.

**Body**

```ts
{
  game_id?: string | null // Omit, or leave empty, for a quick match.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Seated as black. | below |
| 404 | No game with that code, or nothing waiting for a quick match. | `ApiError` |
| 409 | The game already started or ended. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  game_id: string
  player_id: string // Keep it: it proves which side is moving.
  color: "black"
  state: McPublicGame
}
```

### `GET /api/multipleChoiceChess/state`

A game's public state; polled about every second. Also marks the asking player as present.

- **Cache-Control:** `no-store`
- With a player id, refreshes that player's last-seen time at most every 3 s, so the opponent can claim a win after 90 s of silence.

**Query**

```ts
{
  gameId: string // 1–12 letters or digits. Case and surrounding spaces are ignored.
  playerId?: string // The asker's player id; omit to watch.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The game. | `McPublicGame` |
| 400 | No usable gameId. | `ApiError` |
| 404 | No such game (it may have expired after 24 hours). | `ApiError` |
| 500 | Redis failed. | `ApiError` |

### `POST /api/multipleChoiceChess/move`

Play one of the offered moves on your turn.

- **Auth:** `player_id` must hold the side to move.

**Body**

```ts
{
  game_id: string // 1–12 letters or digits. Case and surrounding spaces are ignored.
  player_id: string // non-empty
  move: string // UCI, e.g. "e2e4"; one of `choices`. · non-empty
  rank: 0 | 1 | 2 | 4 | 6 // 1, 2, 4 or 6: where the mover's own engine ranked the move (taken on trust), or 0 without an engine.
  choices: string[] // The UCI moves that were offered: four, fewer in a cramped position. · ≤ 4 items · each /^[a-h][1-8][a-h][1-8][qrbn]?$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Saved. | below |
| 400 | Missing or malformed fields, or an illegal move. | `ApiError` |
| 403 | Not a player in this game. | `ApiError` |
| 404 | No such game. | `ApiError` |
| 409 | Not active, not your turn, or the game moved on since you loaded it. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  ok: true
  status: "active" | "complete"
  result: "white" | "black" | "draw" | ""
  result_reason: string
}
```

### `POST /api/multipleChoiceChess/resign`

Resign an active game.

- **Auth:** `player_id` must be one of the two players.

**Body**

```ts
{
  game_id: string // 1–12 letters or digits. Case and surrounding spaces are ignored.
  player_id: string // The secret `player_id` returned by create or join. · non-empty
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Resigned. | below |
| 400 | Missing fields. | `ApiError` |
| 403 | Not a player in this game. | `ApiError` |
| 404 | No such game. | `ApiError` |
| 409 | The game is not active. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  ok: true
}
```

### `POST /api/multipleChoiceChess/claimWin`

Win an active game whose opponent has not polled for 90 seconds.

- **Auth:** `player_id` must be one of the two players.

**Body**

```ts
{
  game_id: string // 1–12 letters or digits. Case and surrounding spaces are ignored.
  player_id: string // The secret `player_id` returned by create or join. · non-empty
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Won by abandonment. | below |
| 400 | Missing fields. | `ApiError` |
| 403 | Not a player in this game. | `ApiError` |
| 404 | No such game. | `ApiError` |
| 409 | Not active, or the opponent was seen too recently (then with `inactiveForMs`). | below |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  ok: true
}
```

`409`

```ts
{
  error: string // A message fit to show the person.
  inactiveForMs?: number
}
```

### `GET /api/multipleChoiceChess/available`

Games waiting for a second player, newest first.

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The lobby. | below |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  games: Array<{
    game_id: string
    created_at: integer // ms since the epoch
  }>
}
```

### Data: Game

| | |
| --- | --- |
| Where | Redis: `multipleChoiceChess:game:{gameId}` |
| Format | hash |
| Written by | The API routes (Lua scripts make join, move, resign and claim atomic). |
| Read by | The API routes. |
| Expires | 24 hours, renewed on each write |

Value: `McGameRecord`

### Data: Lobby

| | |
| --- | --- |
| Where | Redis: `multipleChoiceChess:available` |
| Format | sorted set: game id scored by the ms time it opened |
| Written by | create adds; join and the lobby read remove games that filled or expired. |
| Read by | `GET /api/multipleChoiceChess/available` |
| Expires | Entries older than 24 hours are dropped on read |

### Types

#### McColor

A side of the board.

```ts
"white" | "black"
```

#### McGameRecord

A game as stored. Hash fields are strings in Redis; getGame() turns the numbers back into numbers.

```ts
{
  fen: string
  turn: McColor
  white_id: string
  black_id: string // Empty until someone joins.
  white_score: number
  black_score: number
  white_moves: integer
  black_moves: integer
  white_rank_1: integer
  white_rank_2: integer
  white_rank_4: integer
  white_rank_6: integer
  black_rank_1: integer
  black_rank_2: integer
  black_rank_4: integer
  black_rank_6: integer
  status: "waiting" | "active" | "complete"
  result: "white" | "black" | "draw" | ""
  result_reason: string // checkmate, stalemate, insufficient_material, repetition, fifty_moves, resignation, abandonment, or empty.
  last_move: string // UCI, empty before the first move.
  last_move_rank: integer
  last_move_choices: string // JSON array of the UCI moves that were offered.
  positions: string[] // Positions since the last capture or pawn move, to spot a repetition. A JSON array in Redis.
  created_at: integer // ms since the epoch
  last_updated: integer // ms since the epoch
  white_last_seen: integer // ms since the epoch; 0 = never.
  black_last_seen: integer // ms since the epoch; 0 = never (the seat is still empty).
}
```

#### McPublicGame

What a client may see of a game: the player ids never leave the server, and it has no use for past positions.

```ts
{
  fen: string
  turn: McColor
  white_score: number
  black_score: number
  white_moves: integer
  black_moves: integer
  white_rank_1: integer
  white_rank_2: integer
  white_rank_4: integer
  white_rank_6: integer
  black_rank_1: integer
  black_rank_2: integer
  black_rank_4: integer
  black_rank_6: integer
  status: "waiting" | "active" | "complete"
  result: "white" | "black" | "draw" | ""
  result_reason: string // checkmate, stalemate, insufficient_material, repetition, fifty_moves, resignation, abandonment, or empty.
  last_move: string // UCI, empty before the first move.
  last_move_rank: integer
  last_move_choices: string // JSON array of the UCI moves that were offered.
  created_at: integer // ms since the epoch
  last_updated: integer // ms since the epoch
  white_last_seen: integer // ms since the epoch; 0 = never.
  black_last_seen: integer // ms since the epoch; 0 = never (the seat is still empty).
  you: McColor | null // Which side the asking player is; null for a spectator.
}
```

## Collaborative Checkmate

Page: `/collaborative-checkmate` · Background: [docs/collaborative-checkmate.md](collaborative-checkmate.md)

### `POST /api/collaborativeCheckmate/join`

Open a game, creating it if the code is new, and take the first free seat. A full game just watches.

- **Rate limit:** 60 per hour per IP address
- **Cache-Control:** `no-store`

**Body**

```ts
{
  gameId: string // Up to 32 letters, digits, - or _; case is ignored. /^[a-z0-9_-]{1,32}$/
  playerId: string // The username: up to 24 letters, digits, ., - or _. /^[A-Za-z0-9_.-]{1,24}$/
  isPrivate?: unknown // Exactly `true` keeps a new game out of the lobby.
  elo?: integer // Makes a new game two players against Maia at this rating; four players without it. · 600–2600
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The game, as this player sees it. | `CcPublicGame` |
| 400 | A bad code or username. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

### `GET /api/collaborativeCheckmate/state`

The poll, every 500 ms. Also how turns end: a due transition happens on the first poll after it.

- **Cache-Control:** `no-store`
- A seated player who stops polling for 30 seconds gives up the seat.

**Query**

```ts
{
  gameId: string // Up to 32 letters, digits, - or _; case is ignored. /^[a-z0-9_-]{1,32}$/
  playerId?: string // The asker: up to 24 letters, digits, ., - or _. A malformed name watches instead of failing.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The game, as this player sees it. | `CcPublicGame` |
| 400 | A bad game code. | `ApiError` |
| 404 | No such game (games expire after a day). | `ApiError` |
| 500 | Redis failed. | `ApiError` |

### `POST /api/collaborativeCheckmate/action`

Take a seat, ready up, submit or lock in a move.

- **Cache-Control:** `no-store`

**Body**

```ts
{
  gameId: string // Up to 32 letters, digits, - or _; case is ignored. /^[a-z0-9_-]{1,32}$/
  playerId: string // The username: up to 24 letters, digits, ., - or _. /^[A-Za-z0-9_.-]{1,24}$/
  action: CcPlayerAction
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The state after the action. A refused action still answers 200, with `error` saying why. | below |
| 400 | A malformed request. | `ApiError` |
| 404 | No such game. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  game: CcPublicGame
  error?: string
}
```

### `GET /api/collaborativeCheckmate/available`

Public games still open to join, newest first.

- **Cache-Control:** `no-store`

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The lobby. | below |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  games: Array<{
    game_id: string
    created_time: integer // ms since the epoch
    occupied_seats: integer // 0–4
    elo: integer | null // Maia’s rating when it plays Black; null in a four-player game.
  }>
}
```

### Data: Game

| | |
| --- | --- |
| Where | Redis: `collaborativeCheckmate:game:{id}` |
| Format | hash: `data` (the game as JSON, `Game` in utils/collaborativeCheckmate/rules.ts) and `version` (a counter for compare-and-set) |
| Written by | The API routes. |
| Read by | The API routes. |
| Expires | 24 hours, renewed on each write |

- Writers hold `collaborativeCheckmate:lock:{id}` (a token set with NX and a short expiry) while they update.

### Data: Presence

| | |
| --- | --- |
| Where | Redis: `collaborativeCheckmate:seen:{id}` |
| Format | hash: username → ms time of their last poll |
| Written by | Every poll and action. |
| Read by | The rules, which free the seat of a player silent for 30 seconds. |
| Expires | 24 hours |

### Data: Lobby

| | |
| --- | --- |
| Where | Redis: `collaborativeCheckmate:open` |
| Format | sorted set: game id scored by the ms time it opened |
| Written by | join, for a new public game. |
| Read by | `GET /api/collaborativeCheckmate/available` |
| Expires | Entries older than the lobby window are dropped on read |

### Data: Stats

| | |
| --- | --- |
| Where | Redis: `collaborativeCheckmate:stats` |
| Format | hash of counters: games_started, games_finished, white_wins, black_wins, maia_wins, maia_losses, draws, moves, same_moves, judged_moves |
| Written by | The API routes, when a game starts and when it ends. |
| Read by | Nothing on the site yet. |

### Data: Finished games

| | |
| --- | --- |
| Where | Redis: `collaborativeCheckmate:finished` |
| Format | list of JSON strings, newest first, trimmed to the latest 200 |
| Written by | The API routes, when a game ends. |
| Read by | Nothing on the site yet. |

Value:

```ts
{
  id: string
  elo: integer | null // Maia’s rating when it plays Black; null in a four-player game.
  endedAt: integer // ms since the epoch
  startedAt: integer // ms since the epoch
  result: {
    winner: "white" | "black" | null
    reason: "checkmate" | "stalemate" | "draw"
  }
  moves: integer
  sameMoves: {
    t1: integer
    t2: integer
  }
  judgedMoves: integer
  players: Record<string, string | null>
}
```

### Types

#### CcPlayerAction

Something a player does. The server checks it against the game's rules.

```ts

  | {
  type: "take_seat"
  seat: CcSeatKey
}
  | {
  type: "ready"
}
  | {
  type: "not_ready"
}
  | {
  type: "submit_move"
  move: string // UCI, e.g. "e2e4". · /^[a-h][1-8][a-h][1-8][qrbn]?$/
}
  | {
  type: "lock_in"
}
```

#### CcPublicGame

Everything a player may see of a game.

```ts
{
  id: string
  elo: integer | null // Maia’s rating when it plays Black; null in a four-player game.
  phase: "setup" | "team1_selection" | "team1_computing" | "team2_selection" | "team2_computing" | "cooldown"
  fen: string
  lastMove: string | null // UCI.
  deadline: integer | null
  serverNow: integer // ms since the epoch
  seats: Record<string, CcPublicSeat>
  yourSeat: CcSeatKey | null
  yourSelection: string | null // Your own pending move for this turn (UCI).
  moveCount: integer
  result: 
    | {
    winner: "white" | "black" | null
    reason: "checkmate" | "stalemate" | "draw"
  }
    | null
  log: Array<{
    at: integer // ms since the epoch
    type: "system" | "move" | "engine" | "game_over"
    message: string
  }>
}
```

#### CcPublicSeat

```ts
{
  player: string | null
  ready: boolean
  submitted: boolean // Has a move in for the current turn. Teammates see that, never which move.
  lockedIn: boolean
}
```

#### CcSeatKey

Team 1 plays white: t1p1, t1p2. Team 2 plays black: t2p1, t2p2; those stay empty in a game against Maia.

```ts
"t1p1" | "t1p2" | "t2p1" | "t2p2"
```

## Marginal Maia Mentor

Page: `/marginal-maia-mentor` · Background: [docs/maia-drills.md](maia-drills.md)

### `POST /api/maiaDrills/decks`

Save a deck the browser built. It expires after 30 days unless it’s made a favorite.

- **Rate limit:** 20 per hour per IP address
- Bodies over 1 MB answer 413 before they're parsed.

**Body**

```ts
{
  source: "lichess" | "chesscom"
  username: string // Stored trimmed and lower-cased: Lichess and Chess.com names ignore case. · /^[A-Za-z0-9_.-]{1,40}$/
  // Exactly one of `thresholdWin` and `thresholdCp`.
  settings: {
    delta: integer // 0–1000
    thresholdWin?: integer // 1–50
    thresholdCp?: integer // 25–1000
    alsoGoodWin?: integer // 0–20
    depth: integer // 6–20
    skipMoves: integer // 0–30
    skipLost?: boolean
  }
  stats: {
    games: integer // 0–10000
    positions: integer // 0–1000000
    disagreements: integer // 0–1000000
    lost?: integer // 0–1000000
  }
  excludeBullet?: boolean
  newestGameAt?: integer // ms since the epoch. · 0–9999999999999
  // Ids unique. · 1–1000 items
  cards: Array<{
    id: string // /^[A-Za-z0-9_-]{1,40}-\d{1,4}$/
    fen: string // /^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d+ \d+$/
    ply: integer // 0–2000
    color: "w" | "b"
    played: {
      uci: string // /^[a-h][1-8][a-h][1-8][qrbn]?$/
      san: string // /^[A-Za-z0-9+#=\-x]{2,10}$/
    }
    target: {
      uci: string // /^[a-h][1-8][a-h][1-8][qrbn]?$/
      san: string // /^[A-Za-z0-9+#=\-x]{2,10}$/
      prob: number // 0–1
    }
    evalPlayed: integer // -1000–1000
    evalTarget: integer // -1000–1000
    userElo: integer // 0–4000
    targetElo: integer // 0–4000
    oppElo: integer // 0–4000
    opponent: string // ≤ 60 chars
    gameUrl?: string // /^https:\/\/[^\s]{1,200}$/
    playedAt?: integer // 0–9999999999999
    speed: "bullet" | "blitz" | "rapid" | "classical" | "correspondence" | "unknown"
  }>
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 201 | Saved. | below |
| 400 | Not JSON, or a deck that breaks a rule. | `ApiError` |
| 413 | The body is too large. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`201`

```ts
{
  id: string
  editToken: string // Shown once. Keep it to change the deck.
}
```

### `GET /api/maiaDrills/decks`

With `id`, one deck and its progress. Without, the favorites list, newest favorite first.

- **Rate limit:** 120 per minute per client IP, shared with `GET /api/maiaDrills/progress`
- **Cache-Control:** `no-store`
- A malformed id is rejected before the rate limit.

**Query**

```ts
{
  id?: string // 12 url-safe base64 characters. · /^[A-Za-z0-9_-]{12}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The deck, or the favorites. | below |
| 400 | A malformed id. | `ApiError` |
| 404 | No deck has that id (it expired or never existed). | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts

  | {
  deck: MdDeck
  completed: string[] // Completed card ids.
}
  | {
  decks: MdDeckSummary[] // At most 50, each with `completed`, capped at its card count.
}
```

### `PUT /api/maiaDrills/decks`

Make a deck a favorite, or stop. Favorites never expire and are listed for everyone; past 50, the oldest goes back to expiring.

- **Auth:** The deck’s `editToken`.
- **Rate limit:** 60 per hour per IP address
- Bodies over 1 MB answer 413 before they're parsed.
- A malformed token and a wrong one get the same 403.

**Body**

```ts
{
  id: string // 12 url-safe base64 characters. · /^[A-Za-z0-9_-]{12}$/
  editToken: string // The secret `POST` returned: 32 url-safe base64 characters. Only its SHA-256 is stored. · /^[A-Za-z0-9_-]{32}$/
  favorite: boolean
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Done. | below |
| 400 | Not JSON, a bad id or a missing `favorite`. | `ApiError` |
| 403 | The token doesn’t match. | `ApiError` |
| 404 | No deck has that id (it expired or never existed). | `ApiError` |
| 413 | The body is too large. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  id: string
  favorite: boolean
}
```

### `PATCH /api/maiaDrills/decks`

Add newer games’ cards to a deck. The server merges, so a stale client can’t drop cards; past 1,000 the smallest misses go.

- **Auth:** The deck’s `editToken`, unless it’s a favorite.
- **Rate limit:** 20 per hour per IP address
- Bodies over 1 MB answer 413 before they're parsed.
- Adding resets an unfavorited deck’s 30 days.

**Body**

```ts
{
  stats: {
    games: integer // 0–10000
    positions: integer // 0–1000000
    disagreements: integer // 0–1000000
    lost?: integer // 0–1000000
  }
  newestGameAt?: integer // ms since the epoch. · 0–9999999999999
  // Ids unique. · 0–1000 items
  cards: Array<{
    id: string // /^[A-Za-z0-9_-]{1,40}-\d{1,4}$/
    fen: string // /^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d+ \d+$/
    ply: integer // 0–2000
    color: "w" | "b"
    played: {
      uci: string // /^[a-h][1-8][a-h][1-8][qrbn]?$/
      san: string // /^[A-Za-z0-9+#=\-x]{2,10}$/
    }
    target: {
      uci: string // /^[a-h][1-8][a-h][1-8][qrbn]?$/
      san: string // /^[A-Za-z0-9+#=\-x]{2,10}$/
      prob: number // 0–1
    }
    evalPlayed: integer // -1000–1000
    evalTarget: integer // -1000–1000
    userElo: integer // 0–4000
    targetElo: integer // 0–4000
    oppElo: integer // 0–4000
    opponent: string // ≤ 60 chars
    gameUrl?: string // /^https:\/\/[^\s]{1,200}$/
    playedAt?: integer // 0–9999999999999
    speed: "bullet" | "blitz" | "rapid" | "classical" | "correspondence" | "unknown"
  }>
  id: string // 12 url-safe base64 characters. · /^[A-Za-z0-9_-]{12}$/
  editToken?: string // Needed unless the deck is a favorite: anyone may add to one.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Merged. | below |
| 400 | Not JSON, a bad id, or cards that break a rule. | `ApiError` |
| 403 | Not a favorite, and the token is missing or doesn’t match. | `ApiError` |
| 404 | No deck has that id (it expired or never existed). | `ApiError` |
| 413 | The body is too large. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  added: integer // New cards that made it in.
  cardCount: integer
  newestGameAt?: integer // ms since the epoch
}
```

### `GET /api/maiaDrills/progress`

The cards completed on a deck, by anyone drilling it.

- **Rate limit:** 120 per minute per client IP, shared with `GET /api/maiaDrills/decks`
- **Cache-Control:** `no-store`

**Query**

```ts
{
  deck: string // 12 url-safe base64 characters. · /^[A-Za-z0-9_-]{12}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The completed ids. | below |
| 400 | A missing or malformed deck id. | `ApiError` |
| 404 | No deck has that id (it expired or never existed). | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  completed: string[] // Every completed card id.
}
```

### `POST /api/maiaDrills/progress`

Mark cards completed. A completion stands until a reset; nothing un-completes a card.

- **Rate limit:** 240 per 10 minutes per IP address
- **Cache-Control:** `no-store`

**Body**

```ts
{
  deck: string // 12 url-safe base64 characters. · /^[A-Za-z0-9_-]{12}$/
  completed: string[] // Card ids; duplicates are ignored. · 1–1000 items · each /^[A-Za-z0-9_-]{1,40}-\d{1,4}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Every completed id, these included. | below |
| 400 | Not JSON, a bad deck id, or a bad list. | `ApiError` |
| 404 | No deck has that id (it expired or never existed). | `ApiError` |
| 409 | The deck already holds 2,000 completed ids. Reset it to start again. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  completed: string[] // Every completed card id.
}
```

### `DELETE /api/maiaDrills/progress`

Clear a deck’s progress, for everyone drilling it.

- **Rate limit:** 20 per hour per IP address
- **Cache-Control:** `no-store`

**Query**

```ts
{
  deck: string // 12 url-safe base64 characters. · /^[A-Za-z0-9_-]{12}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Cleared. | below |
| 400 | A missing or malformed deck id. | `ApiError` |
| 404 | No deck has that id (it expired or never existed). | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  completed: string[] // ≤ 0 items
}
```

### Data: Deck

| | |
| --- | --- |
| Where | Redis: `maiaDrills:deck:{id}` |
| Format | JSON string, up to ~400 KB |
| Written by | `POST`, `PUT` and `PATCH /api/maiaDrills/decks` |
| Read by | `GET /api/maiaDrills/decks` |
| Expires | 30 days, reset by adding games; none while a favorite. |

Value: `MdDeck`

### Data: Edit token

| | |
| --- | --- |
| Where | Redis: `maiaDrills:edit:{id}` |
| Format | string: hex SHA-256 of the edit token, compared in constant time |
| Written by | `POST /api/maiaDrills/decks` |
| Read by | `PUT` and `PATCH /api/maiaDrills/decks` |
| Expires | The deck’s. |

### Data: Progress

| | |
| --- | --- |
| Where | Redis: `maiaDrills:progress:{id}` |
| Format | hash: card id → ms since the epoch it was first completed (HSETNX); at most 2,000 fields |
| Written by | `POST` and `DELETE /api/maiaDrills/progress` |
| Read by | `GET /api/maiaDrills/progress` and `/api/maiaDrills/decks` |
| Expires | The deck’s. |

### Data: Favorites

| | |
| --- | --- |
| Where | Redis: `maiaDrills:favorites` |
| Format | sorted set: deck id scored by ms since the epoch it was favorited; at most 50 |
| Written by | `PUT /api/maiaDrills/decks` |
| Read by | `GET /api/maiaDrills/decks` |

- An id whose deck is gone is removed as the listing finds it.

### Data: Favorite summaries

| | |
| --- | --- |
| Where | Redis: `maiaDrills:favoriteSummaries` |
| Format | hash: deck id → JSON summary, so the list doesn’t read whole decks |
| Written by | `PUT` and `PATCH /api/maiaDrills/decks`; the listing backfills a missing one |
| Read by | `GET /api/maiaDrills/decks` |

Value:

```ts
{
  id: string
  username: string
  source: "lichess" | "chesscom"
  settings: MdAnalysisSettings
  stats: MdDeckStats
  cardCount: integer
  createdAt: string
}
```

### Types

#### MdAnalysisSettings

```ts
{
  delta: integer // Rating points added to the user’s rating to get Maia’s.
  thresholdWin?: integer // Win-chance points the user’s move must give up against Maia’s to count as an error.
  thresholdCp?: integer // The older rule, in centipawns. A deck has this or `thresholdWin`, never both.
  alsoGoodWin?: integer // In a drill, a move this close to Maia’s in win chance also counts.
  depth: integer // Stockfish search depth.
  skipMoves: integer // User moves before this move number are skipped.
  skipLost?: boolean // Errors made when already lost were left out (centipawn decks).
}
```

#### MdDeck

```ts
{
  v: 1
  source: "lichess" | "chesscom"
  username: string // Lower-cased.
  settings: MdAnalysisSettings
  stats: MdDeckStats
  cards: MdDrillCard[] // Biggest misses first.
  createdAt: string // ISO-8601.
  updatedAt?: string // ISO-8601; when games were last added.
  favorite?: boolean
  excludeBullet?: boolean // Bullet was left out; adding games does the same.
  newestGameAt?: integer // ms since the epoch; when the newest analyzed game was played. Adding games fetches only later ones.
  [key: string]: unknown
}
```

#### MdDeckStats

```ts
{
  games: integer
  positions: integer
  disagreements: integer
  lost?: integer // Errors left out because the position was already lost.
}
```

#### MdDeckSummary

A favorite deck without its cards.

```ts
{
  id: string
  username: string
  source: "lichess" | "chesscom"
  settings: MdAnalysisSettings
  stats: MdDeckStats
  cardCount: integer
  createdAt: string
  completed?: integer // Cards completed so far. Added by the listing, not stored.
}
```

#### MdDrillCard

A position where Maia, a little stronger than the user, would have played differently.

```ts
{
  id: string // `{gameId}-{ply}`; unique within a deck.
  fen: string // The position before the user’s move; the user is to move.
  ply: integer
  color: "w" | "b"
  // The user’s move.
  played: {
    uci: string
    san: string
  }
  // Maia’s move at the target rating.
  target: {
    uci: string
    san: string
    prob: number // Maia’s probability for it, 0–1.
  }
  evalPlayed: integer // Stockfish, centipawns from the mover’s side, clamped to ±1000.
  evalTarget: integer
  userElo: integer
  targetElo: integer
  oppElo: integer
  opponent: string
  gameUrl?: string
  playedAt?: integer // ms since the epoch
  speed: "bullet" | "blitz" | "rapid" | "classical" | "correspondence" | "unknown"
}
```

## Book club

Page: `/book-club (unlisted)` · Background: [docs/book-club.md](book-club.md)

### `GET /api/bookClub/poll`

A vote, as the bearer may see it.

- **Auth:** Optional `Authorization: Bearer <token>`: a voter’s or the host’s token (64 hex characters).
- **Cache-Control:** `no-store`
- Every answer is `no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`.

**Query**

```ts
{
  id: string // From the invite link. · /^[a-f0-9]{24}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The vote. | `BcPollView` |
| 403 | A malformed token. | `ApiError` |
| 404 | A bad id, or the vote expired (30 days after it was made). | `ApiError` |
| 503 | Redis failed. | `ApiError` |

### `POST /api/bookClub/poll`

Create a vote, join it, cast a ballot, or close it.

- **Auth:** `Authorization: Bearer <token>` for everything but `create`: the voter’s token (64 hex characters the browser makes and keeps), or the host token for `close`.
- **Rate limit:** 10 per hour per IP address, for `create`
- **Rate limit:** 120 per hour per IP address and kind, for the others
- Every answer is `no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`.
- Bodies over 16,000 characters answer 413.
- A ballot locks: a voter votes once, within the vote’s allowances.

**Body**

```ts

  | {
  kind: "create"
  title: string // 1–120 characters once trimmed; inner whitespace collapses to one space.
  books: string[] // 3–30 items
  upVotes?: integer // 0–30 · default 2
  downVotes?: integer // 0–30 · default 1
  allowMultipleVotes?: boolean // Several votes on one book. · default false
}
  | {
  kind: "join"
  id: string
  name: string // 1–40 characters once trimmed; inner whitespace collapses to one space.
}
  | {
  kind: "vote"
  id: string
  ballot: {
    up: string[] // ≤ 30 items
    down: string | string[] // An id is read as a list of one.
  }
}
  | {
  kind: "close"
  id: string
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The vote after the change. | `BcPollView` |
| 201 | Created. Keep `hostToken`: it is the only way to close the vote or see who voted. | below |
| 400 | Not JSON, bad text, a bad allowance or ballot, or an unknown kind. | `ApiError` |
| 403 | A missing or wrong token. | `ApiError` |
| 404 | A bad id, or the vote expired. | `ApiError` |
| 409 | Closed, a name in use, 100 voters already, or the ballot is already in. | `ApiError` |
| 413 | The body is too large. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`201`

```ts
{
  id: string // /^[a-f0-9]{24}$/
  hostToken: string // /^[a-f0-9]{64}$/
}
```

### Data: Browser session

| | |
| --- | --- |
| Where | Browser storage: `localStorage bookClub:host:{id}, bookClub:voter:{id}` |
| Format | string: the host token (from the link’s #host= fragment) or this voter’s random token |
| Written by | utils/bookClub/session.ts |
| Read by | The book club pages, as the bearer token. |

### Data: Vote

| | |
| --- | --- |
| Where | Redis: `bookClub:poll:{id}` |
| Format | JSON string; changed only by one Lua script (MUTATE_SCRIPT), so concurrent writes can’t overwrite each other |
| Written by | `POST /api/bookClub/poll` |
| Read by | Both book club routes. |
| Expires | 30 days from creation (writes keep the TTL) |

- Tokens are stored as SHA-256 hashes: `hostHash`, and voters keyed by their token’s hash.

Value:

```ts
{
  id: string
  title: string
  books: Array<{
    id: string // "1", "2", … in list order.
    title: string
  }>
  upVotes?: integer // Absent on early votes: 2.
  downVotes?: integer // Absent on early votes: 1.
  allowMultipleVotes?: boolean
  expiresAt: integer // ms since the epoch
  closed: boolean
  hostHash: string
  voters: Record<string, {
    name: string
    nameKey: string // NFKC, lower case: one name per vote.
    joinedAt: integer // ms since the epoch
    // The ballot’s JSON text (as the script stores it), an older object, or null before voting.
    ballot: 
      | 
      | string
      | {
      up: string[]
      down: string | string[]
    }
      | null
  }>
}
```

### Types

#### BcBallot

Book ids voted up and down.

```ts
{
  up: string[] // ≤ 30 items
  down: string[] // ≤ 30 items
}
```

#### BcPollView

A vote as the bearer may see it.

```ts
{
  id: string
  title: string
  books: Array<{
    id: string // "1", "2", … in list order.
    title: string
  }>
  upVotes: integer
  downVotes: integer
  allowMultipleVotes: boolean
  expiresAt: integer // ms since the epoch
  closed: boolean
  host: boolean // The bearer token is the host’s.
  // The bearer’s voter, if they joined.
  self: 
    | {
    name: string
    ballot: BcBallot | null
  }
    | null
  // Host only.
  participants?: Array<{
    name: string
    locked: boolean
  }>
  // Once closed: books by score, then list order.
  results?: Array<{
    id: string // "1", "2", … in list order.
    title: string
    up: integer
    down: integer
    score: integer
  }>
}
```

## Vampire Survivors Bot Lab

Page: `/vampire-survivors`

### `GET /api/vampire-survivors/scores`

The leaderboard: curated bots and agents, and each human’s best recorded run.

- **Cache-Control:** `no-store`

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The leaderboard. | below |

`200`

```ts
{
  scores: VsScore[] // Longest survival first, then most kills.
  leaderboardAvailable: boolean // False when Redis failed: only the curated scores are shown.
}
```

### `POST /api/vampire-survivors/scores`

Record a run from the local recorder. Only a name’s best (time, then kills) is kept.

- **Rate limit:** 30 per hour per IP address
- **Cache-Control:** `no-store`
- `Content-Type` must be `application/json`; bodies over 1024 characters answer 413.

**Body**

```ts
VsRecorderScore
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Saved, or kept the better run. | below |
| 400 | Not a valid score. | `ApiError` |
| 413 | The body is too large. | `ApiError` |
| 415 | Not JSON. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  improved: boolean // False when the name already had a run at least as good.
}
```

### Data: Human leaderboard

| | |
| --- | --- |
| Where | Redis: `{vampire-survivors}:leaderboard:v1:ranks, {vampire-survivors}:leaderboard:v1:results` |
| Format | sorted set: player key (NFKC, trimmed, lower case) → time × 100001 + kills; hash: player key → the run as JSON |
| Written by | `POST /api/vampire-survivors/scores` (one Lua script keeps only a better run). |
| Read by | The page loader and `GET /api/vampire-survivors/scores` (the top 100). |

Value: `VsRecorderScore`

### Data: Curated scores

| | |
| --- | --- |
| Where | This repository: `app/utils/vampireSurvivors/snapshot.json` |
| Format | JSON, bundled: `{ updatedOn, youtubeId, scores: VsScore[] }` |
| Written by | Edited by hand when a bot or agent is verified. |
| Read by | The leaderboard. |

Value:

```ts
{
  updatedOn: string
  youtubeId: string
  scores: VsScore[]
}
```

### Types

#### VsRecorderScore

A run the local recorder reports.

```ts
{
  name: string // 1–32 characters after NFKC and trimming; no control or format characters. Case-insensitive. · non-empty
  seed: unknown // Null when the run’s seed is unknown.
  time: integer // Seconds survived. · 1–3600
  level: integer // 1–500
  kills: integer // 0–100000
}
```

#### VsScore

A leaderboard row: a curated bot or RL agent, or a human’s best.

```ts
{
  name: string
  kind: "human" | "bot" | "rl"
  mode: string // How the score was made, e.g. "Mean of 192 seeds" or "Self-reported".
  seed: integer | null
  time: number // Seconds survived; a mean for agents scored over many seeds.
  level: number
  kills: number
  reached21: integer | null // Runs (of the seeds) that reached 21:00.
  reached26: integer | null
  // The agent’s game on the Bot Lab seed.
  seedGame: 
    | {
    seed: integer
    time: number
    level: number
    kills: number
  }
    | null
}
```

## Camel Up Cup

Page: `/camel-up-cup`

### `POST /api/camelUpCup/submit`

Enter a bot in the next tournament. Nothing submitted here runs on the site.

- **Rate limit:** 3 per hour per IP address
- **Body type:** `multipart/form-data`
- Requests over 64 KB plus 4 KB of form overhead answer 413 before the form is read.
- The fast checks on the code report every problem at once, joined in one message.

**Body**

```ts
{
  botName: string // /^[A-Za-z][A-Za-z0-9_-]{2,23}$/
  author: string // Stored trimmed. · ≤ 40 chars
  file: string // The bot as Python: a class with a move(player, gamestate) method, standard-library imports from an allow-list, and no exec, eval, open, __import__ or dunder attributes. · ≤ 65536 chars · binary
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Queued. Tyler is emailed and runs the tournament by hand. | below |
| 400 | A bad name, author or file, or code that fails the fast checks. | `ApiError` |
| 413 | The upload is too large. | `ApiError` |
| 429 | Over the rate limit, or the waiting list (25 bots) is full. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  id: string // `sub-<uuid>`.
  botName: string
  waiting: integer // Bots now waiting, this one included.
}
```

### Data: Leaderboard

| | |
| --- | --- |
| Where | CDN: `/images/camel-up/leaderboard.json (bucket key images/camel-up/leaderboard.json)` |
| Format | JSON |
| Written by | The tournament runner in the Camel_Up_Cup_2K18 repository, run by hand and uploaded to the CDN bucket. |
| Read by | The /camel-up-cup page loader, through CloudFront on the site’s own origin. |
| JSON Schema | [api/data/camel-up-cup-leaderboard.schema.json](api/data/camel-up-cup-leaderboard.schema.json) |

- Never put a sample under public/images/camel-up/: the deploy’s image sync would overwrite the live board.
- Anyone can download this file, so it holds only what the page shows. Fields not listed here are dropped before the page gets them.
- A board that doesn’t fit is logged and the page shows no standings.

Value: `CuLeaderboard`

### Data: Waiting bots

| | |
| --- | --- |
| Where | Redis: `camelup:pending` |
| Format | hash: submission id → JSON; at most 25 entries; no expiry (it’s a to-do list) |
| Written by | `POST /api/camelUpCup/submit` |
| Read by | `npm run camel:queue` (scripts/camel-queue.mjs), which pulls the bots and clears them after a tournament, and the `/camel-up-cup` page loader (metadata only — never `code`). |

Value: `CuPendingSubmission`

### Types

#### CuHeadToHead

```ts
{
  bot: string
  opponent: string
  games: integer // Recorded games with both bots at the table. · > 0
  aheadPct: number // Share of those games `bot` finished with more coins than `opponent`; a tie counts half. · 0–100
}
```

#### CuLeaderboard

Standings from the latest tournament.

```ts
{
  updated: string // ISO-8601 UTC.
  totalGames: integer
  bots: CuLeaderboardBot[]
  headToHead?: CuHeadToHead[] // One entry per pair of bots, in either order. Pairs with too few games are left out.
}
```

#### CuLeaderboardBot

```ts
{
  name: string
  author: string | null
  model?: string | null // The LLM that wrote the bot, if any (house bots only).
  note?: string | null // Free-text provenance, e.g. "Hand-coded; won the original Cup".
  year?: integer | null
  builtin: boolean // A house bot.
  submitted?: string | null // ISO-8601 UTC submission time; absent for house bots and older boards.
  elo?: number | null
  wins: number // Can be fractional when games end in a tie.
  games: integer
  winPct: number
  avgCoins: number
  maxMoveMs: number
}
```

#### CuPendingSubmission

A bot waiting for a tournament.

```ts
{
  id: string // /^sub-[0-9a-f-]{36}$/
  botName: string
  author: string
  code: string // The bot’s Python source.
  submitted: string // ISO-8601 UTC.
}
```

## Pokémon Cup

Page: `/pokemon-cup`

### `POST /api/pokemonCup/submit`

Enter the Pokémon Cup, or replace an entry. Nothing submitted here runs on the site.

- **Rate limit:** 10 per hour per IP address
- **Body type:** `multipart/form-data`
- Entries close at the end of 14 February 2027 in Denver.
- The site checks what it can quickly. `cup.py check` and `cup.py squad` in the cup repository are the full checks.

**Body**

```ts
{
  botName: string // 1–40 characters, no slashes or control characters. Stored trimmed. · ≤ 40 chars
  author: string // Stored trimmed. · ≤ 60 chars
  file: string // The bot as Python, as described in the pokemon-cup-2k27 repository. · ≤ 524288 chars · binary
  squad: string // Six Pokémon as a Showdown text export. · ≤ 6000 chars
  code?: string // The replacement code from an earlier entry with the same bot name. Empty for a new entry. · /^([0-9a-f]{32})?$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Entered. Tyler is emailed. | below |
| 400 | A bad field, or a bot or squad that fails the fast checks. | `ApiError` |
| 403 | Entries are closed, or the replacement code is wrong. | `ApiError` |
| 409 | Another entry has that bot name. | `ApiError` |
| 413 | The upload is too large. | `ApiError` |
| 429 | Over the rate limit, or there is no room for more entries. | `ApiError` |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  id: string
  botName: string
  code: string // Needed to replace this entry. Shown once.
  replaced: boolean
}
```

### Data: Entries

| | |
| --- | --- |
| Where | Redis: `pokemoncup:entries` |
| Format | hash: lowercase bot name → JSON; at most 40 entries; no expiry |
| Written by | `POST /api/pokemonCup/submit` |
| Read by | `npm run pokemon:queue` (scripts/pokemon-queue.mjs), and the `/pokemon-cup` page loader (names and dates only). |

- The source is in a second hash, `pokemoncup:bots`: lowercase bot name → base64 of the gzipped file. One script writes both.

Value: `PokemonCupEntry`

### Types

#### PokemonCupEntry

An entry waiting for the cup.

```ts
{
  id: string // /^entry-[0-9a-f-]{36}$/
  botName: string
  author: string
  squad: string // The squad as a Showdown text export.
  submitted: string // ISO-8601 UTC. When the entry was last sent.
  version: integer // 1 for a new entry, one more for each replacement.
  rules: integer // The rules version on the site when the entry was last sent.
  sha256: string // Of the bot’s source.
  size: integer // Bytes of source.
  stored: integer // Bytes the compressed source takes in Redis.
  codeHash: string // SHA-256 of the replacement code. The code itself is never stored.
}
```

## Media Format Appreciation Profile

Page: `/blog/mediaFormatAppreciationProfile`

### `POST /api/mediaProfile/share`

Save a card. Returns its id and the secret that lets this browser edit it.

- **Rate limit:** 20 per hour per IP address
- Bodies over 8 KB answer 413 before they're parsed.

**Body**

```ts
{
  scores: Record<"movies" | "tv" | "tv.reality" | "liveSports" | "music" | "music.recent" | "books" | "books.fiction" | "books.nonfiction" | "theater" | "theater.musicals" | "theater.plays" | "poetry" | "shortForm" | "longForm" | "podcasts" | "podcasts.scripted" | "podcasts.unscripted", integer>
  notes?: Record<"movies" | "tv" | "liveSports" | "music" | "books" | "theater" | "poetry" | "shortForm" | "longForm" | "podcasts", string> // Trimmed; empty notes are dropped.
  broadcaster?: boolean // The one yes/no follow-up: do you have a favorite broadcaster?
  isPublic?: boolean // List the card under the post.
  name?: string // A display label, never an identity. Control characters and runs of whitespace become one space; at most 40 characters after that; empty means none.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 201 | Saved. | below |
| 400 | Not JSON, or a result that breaks a rule above. | `ApiError` |
| 413 | The body is too large. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`201`

```ts
{
  id: string // 10 characters of base32 without l, o, 0 or 1. · /^[a-z2-9]{10}$/
  editToken: string // Shown once. Keep it to edit the card.
}
```

### `PUT /api/mediaProfile/share`

Replace a card you saved. The first save time is kept.

- **Auth:** The `editToken` `POST` returned for this card.
- **Rate limit:** 30 per hour per IP address
- Bodies over 8 KB answer 413 before they're parsed.
- A malformed token and a wrong one get the same 403.

**Body**

```ts
{
  scores: Record<"movies" | "tv" | "tv.reality" | "liveSports" | "music" | "music.recent" | "books" | "books.fiction" | "books.nonfiction" | "theater" | "theater.musicals" | "theater.plays" | "poetry" | "shortForm" | "longForm" | "podcasts" | "podcasts.scripted" | "podcasts.unscripted", integer>
  notes?: Record<"movies" | "tv" | "liveSports" | "music" | "books" | "theater" | "poetry" | "shortForm" | "longForm" | "podcasts", string> // Trimmed; empty notes are dropped.
  broadcaster?: boolean // The one yes/no follow-up: do you have a favorite broadcaster?
  isPublic?: boolean // List the card under the post.
  name?: string // A display label, never an identity. Control characters and runs of whitespace become one space; at most 40 characters after that; empty means none.
  id: string // 10 characters of base32 without l, o, 0 or 1. · /^[a-z2-9]{10}$/
  editToken: string // The secret `POST` returned. Only its SHA-256 is stored. · /^[A-Za-z0-9_-]{16,128}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Saved. | below |
| 400 | Not JSON, a bad id, or a result that breaks a rule. | `ApiError` |
| 403 | The token doesn’t match. | `ApiError` |
| 404 | No card has that id (it expired or never existed). | `ApiError` |
| 413 | The body is too large. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  id: string // 10 characters of base32 without l, o, 0 or 1. · /^[a-z2-9]{10}$/
}
```

### `GET /api/mediaProfile/share`

Read a card. Reading pushes its expiry back out to two years.

- **Rate limit:** 120 per minute per IP address
- **Cache-Control:** `no-store`
- A malformed id is rejected before the rate limit.

**Query**

```ts
{
  id: string // 10 characters of base32 without l, o, 0 or 1. · /^[a-z2-9]{10}$/
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The card. It never includes the edit token or its hash. | below |
| 400 | A missing or malformed id. | `ApiError` |
| 404 | No card has that id, or the stored one is unreadable. | `ApiError` |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  result: MpResult
}
```

### `GET /api/mediaProfile/public`

The cards their authors chose to list, newest first.

- **Rate limit:** 60 per minute per IP address
- **Cache-Control:** `public, max-age=60`

**Query**

```ts
{
  limit?: string // 1–50, default 25. More is capped; anything else counts as missing. · /^-?\d+$/
  t?: string // Ignored. The post adds a one-off value to miss the cache after an edit.
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The cards. | below |
| 429 | Over the rate limit. Header: `Retry-After`. | `ApiError` |
| 503 | Redis failed. | `ApiError` |

`200`

```ts
{
  cards: MpPublicCard[]
}
```

### Data: Card

| | |
| --- | --- |
| Where | Redis: `mediaProfile:result:{id}` |
| Format | JSON string |
| Written by | `POST` and `PUT /api/mediaProfile/share` |
| Read by | `GET /api/mediaProfile/share` and `/api/mediaProfile/public` |
| Expires | Two years, sliding: every read and every listing resets it. |

Value: `MpResult`

### Data: Edit token

| | |
| --- | --- |
| Where | Redis: `mediaProfile:edit:{id}` |
| Format | string: hex SHA-256 of the edit token, compared in constant time |
| Written by | `POST /api/mediaProfile/share` |
| Read by | `PUT /api/mediaProfile/share` |
| Expires | Same as the card, refreshed with it. |

### Data: Listed cards

| | |
| --- | --- |
| Where | Redis: `mediaProfile:public` |
| Format | sorted set: card id scored by `savedAt` in ms; the newest 200 are kept |
| Written by | `POST` and `PUT /api/mediaProfile/share` (a `PUT` with `isPublic` off removes the id) |
| Read by | `GET /api/mediaProfile/public` |

- The card’s own `isPublic` is the authority. Ids whose card expired or was unlisted are removed as the listing finds them.

### Types

#### MpPublicCard

```ts
{
  id: string
  result: MpResult
}
```

#### MpResult

A shared Media Format Appreciation Profile card.

```ts
{
  v: 1 // Payload version, so a future scale change can migrate old cards.
  name?: string
  scores: Record<string, number> // Scale id → 0–100.
  notes: Record<string, string> // Scale id → note.
  broadcaster?: boolean
  isPublic?: boolean
  savedAt: string // ISO-8601; when the card was first saved. Edits keep it.
  updatedAt?: string // ISO-8601; set once the author has changed something.
  [key: string]: unknown
}
```

## Runescape Rascals

Page: `/runescape-rascals`

### `GET /api/runescapeRascals/snapshot`

The party’s latest snapshot, or the archived one when no live run is publishing.

- **Cache-Control:** `public, max-age=10, s-maxage=10`

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | The snapshot, or null when nothing has been published or archived. | below |
| 500 | Redis failed. | `ApiError` |

`200`

```ts
{
  snapshot: RrSnapshot | null
}
```

### Data: Live fast lane

| | |
| --- | --- |
| Where | Redis: `runescapeRascals:snapshot:fast` |
| Format | JSON string |
| Written by | The party’s orchestrator (`runscape-local/agents/lanes.ts`), every 15 seconds. |
| Read by | `GET /api/runescapeRascals/snapshot` and the `/runescape-rascals` page loader. |
| Expires | 7 days (set by the publisher). |
| JSON Schema | [api/data/runescape-rascals-fast.schema.json](api/data/runescape-rascals-fast.schema.json) |

Value: `RrFastLane`

### Data: Live sections

| | |
| --- | --- |
| Where | Redis: `runescapeRascals:snapshot:{core\|log\|history\|routes\|achievements\|scorecard}` |
| Format | gzipped JSON |
| Written by | The party’s orchestrator (`runscape-local/agents/lanes.ts`), on slower cadences. |
| Read by | `GET /api/runescapeRascals/snapshot` and `/runescape-rascals`, cached in-process (30 s for `core`/`log`, 150 s for the rest) and merged with the fast lane. |
| Expires | 7 days (set by the publisher). |

- `core` holds the base `Snapshot` fields (without the fast lane or slower sections). Each other key wraps its own top-level property (`{ log }`, `{ history }`, `{ routes }`, `{ achievements }`, `{ scorecard }`).

### Data: Full snapshot (legacy & archive)

| | |
| --- | --- |
| Where | Redis: `runescapeRascals:snapshot (plain JSON, 7-day TTL) and runescapeRascals:archive (gzipped JSON, no expiry)` |
| Format | JSON string (legacy) / gzipped JSON (archive) |
| Written by | Older orchestrator builds (`runescapeRascals:snapshot`) and `scripts/archive-rascals.mjs` (`runescapeRascals:archive`). |
| Read by | `GET /api/runescapeRascals/snapshot` and `/runescape-rascals` as fallbacks when no live split publication is present. |
| JSON Schema | [api/data/runescape-rascals-snapshot.schema.json](api/data/runescape-rascals-snapshot.schema.json) |

- If an archived snapshot omits `assetBase`, the reader defaults it to `/images/rascals-live`.

Value: `RrSnapshot`

### Types

#### RrAchievement

```ts
{
  id: string
  name: string
  by: string // The character who unlocked it.
  t: integer // ms since the epoch
}
```

#### RrBot

```ts
{
  name: string
  totalLevel: integer
  combat: integer | null
  hp: 
    | {
    cur: integer
    max: integer
  }
    | null
  action: string // What they are doing now, e.g. "bronze bars: step 3/5, smelt (bronze) (2 min)".
  actionSince: integer // ms since the epoch
  location: string
  pos: 
    | {
    x: number
    z: number
  }
    | null
  // Recent positions, oldest first.
  trail: Array<{
    x: number
    z: number
  }>
  skills: RrSkill[]
  missing: string[]
  goal: string
  routine?: RrRoutine | null // The routine running now, if any.
  // Their bank as last seen open.
  bank?: 
    | {
    t: integer // ms since the epoch
    items: Record<string, number>
  }
    | null
  deaths: integer
  shotAt: integer // ms since the epoch; 0 if no screenshot yet.
  portraitVersion?: string // Version of the last published appearance; absent on older snapshots.
  portraitAngles?: integer // Views around the figure the live portrait was rendered with; absent means front view only.
  portraitAt?: integer // ms since the epoch
  metrics?: RrBotMetrics
  [key: string]: unknown
}
```

#### RrBotMetrics

```ts
{
  decisionsPerHour: number | null // Null for the first ten minutes of a run, when rates are noise.
  xpPerHour: number | null
  repeatRate: number
  rest: number
  leaningAlignment: number | null
  commitments: {
    made: integer
    done: integer
    dropped: integer
    open: integer
    carriedDone?: integer
    carriedDropped?: integer
  }
  costUsd: number
  cacheHitRate: number
  [key: string]: unknown
}
```

#### RrFastBot

A character’s fast-changing fields, laid over the core bot.

```ts
{
  name: string
  action: string
  actionSince: integer // ms since the epoch
  location: string
  pos: 
    | {
    x: number
    z: number
  }
    | null
  hp: 
    | {
    cur: integer
    max: integer
  }
    | null
  [key: string]: unknown
}
```

#### RrFastLane

The fast-lane payload published every 15 seconds.

```ts
{
  generatedAt: integer // ms since the epoch
  lastEventAt?: integer // ms since the epoch
  uptimeMin: number
  bots: RrFastBot[]
  [key: string]: unknown
}
```

#### RrLogEntry

```ts
{
  t: integer // ms since the epoch
  bot: string
  kind: string
  title: string
  detail?: string
}
```

#### RrMilestone

```ts
{
  id: integer
  what: string
  needs: string
  done: boolean
}
```

#### RrMission

```ts
{
  mission: string
  title: string
  why: string
  milestones: RrMilestone[]
  proposedBy: string
  council: integer
  set: integer // ms since the epoch
  unanimous: boolean
}
```

#### RrPost

```ts
{
  id: integer
  t: integer // ms since the epoch
  from: string
  to: string
  text: string
  council?: integer
}
```

#### RrRoute

One road in the party’s travel log, between two landmarks.

```ts
{
  from: string
  to: string
  trips: integer
  safe: integer
  hurt: integer
  died: integer
  failed: integer
  last: {
    bot: string
    t: integer // ms since the epoch
    outcome: "safe" | "hurt" | "died" | "failed"
    note?: string
  }
}
```

#### RrRoutine

A named sequence of steps a bot is running in order.

```ts
{
  name: string
  repeat: boolean
  step: integer // Index of the step running now.
  steps: string[]
}
```

#### RrScorecardRow

One change to the agents and how the party did until the next one (active time only).

```ts
{
  t: string
  name: string
  note: string
  from: integer // ms since the epoch
  to: integer // ms since the epoch
  activeHours: number
  decisionsPerHour: number | null
  stepsPerHour: number | null
  medianStepSeconds: number | null
  blocked: number | null
  interrupted: number | null
  postsPerHour: number | null
  xpPerHour: number | null
  xpShare: {
    making: number
    gathering: number
    combat: number
    thieving: number
  }
  deaths: integer
  milestones: integer
  costPerHour: number | null
  [key: string]: unknown
}
```

#### RrSkill

```ts
{
  name: string
  level: integer
}
```

#### RrSnapshot

The party’s assembled state, owned by the orchestrator in runscape-local/agents.

```ts
{
  generatedAt: integer // ms since the epoch
  assetBase?: string // Where live portraits and screenshots are served from (the bucket); absent means the API routes.
  lastEventAt?: integer // ms since the epoch; when any character last did or decided anything. Newer snapshots only.
  uptimeMin: number
  partyTotal: integer
  bots: RrBot[]
  plan: 
    | {
    council: integer
    made: integer // ms since the epoch
    agreed: boolean
    entries: Record<string, {
      commitment: string
      asks: Array<{
        to: string
        what: string
      }>
    }>
  }
    | null
  teamGoal: RrMission | null
  board: RrPost[]
  log: RrLogEntry[]
  history: Array<{
    t: integer // ms since the epoch
    levels: Record<string, integer>
  }>
  achievements?: RrAchievement[] // Every firsts-and-marks unlock, oldest first.
  landmarks: Array<{
    name: string
    short?: string
    x: number
    z: number
  }>
  routes?: RrRoute[]
  scorecard?: RrScorecardRow[]
  party: {
    costPerHour: number
    cacheHitRate: number
    councils: integer
    councilsAgreed: integer
  }
  spend: {
    usd: number
    budgetUsd: number
    calls: integer
    model: string
  }
  [key: string]: unknown
}
```

## National Pizza Ratings

Page: `/pizza-rating`

### Data: Smoothed score grid

| | |
| --- | --- |
| Where | CDN: `/images/pizza/pizza-network.json (repo: public/images/pizza/pizza-network.json)` |
| Format | JSON array |
| Written by | `scripts/generate-pizza-data.py` (from the external Google Places SQLite scrape). |
| Read by | `PizzaScoringMap.tsx` (fetched same-origin; the CDN bucket sends no CORS headers). |
| Expires | 1-hour CDN cache TTL so regenerations can replace files in place. |
| JSON Schema | [api/data/pizza-network.schema.json](api/data/pizza-network.schema.json) |

Value:

```ts
PzNetworkCell[]
```

### Data: Domino’s store locations

| | |
| --- | --- |
| Where | CDN: `/images/pizza/dominos-locations.json (repo: public/images/pizza/dominos-locations.json)` |
| Format | JSON array |
| Written by | `scripts/generate-pizza-data.py`. |
| Read by | `PizzaScoringMap.tsx` (store ratings layer). |
| Expires | 1-hour CDN cache TTL. |
| JSON Schema | [api/data/pizza-dominos-locations.schema.json](api/data/pizza-dominos-locations.schema.json) |

Value:

```ts
PzDominosLocation[]
```

### Data: Town lookup index

| | |
| --- | --- |
| Where | CDN: `/images/pizza/pizza-places.json (repo: public/images/pizza/pizza-places.json)` |
| Format | JSON array of 6-element tuples |
| Written by | `scripts/generate-pizza-data.py` (combining the scrape with Census Gazetteer places). |
| Read by | `app/utils/pizza/towns.ts` ("Check your town" search). |
| Expires | 1-hour CDN cache TTL. |
| JSON Schema | [api/data/pizza-places.schema.json](api/data/pizza-places.schema.json) |

Value:

```ts
PzPlaceRow[]
```

### Data: ZIP lookup index

| | |
| --- | --- |
| Where | CDN: `/images/pizza/pizza-zips.json (repo: public/images/pizza/pizza-zips.json)` |
| Format | JSON object: 5-digit ZIP → 5-element tuple |
| Written by | `scripts/generate-pizza-data.py` (combining the scrape with Census ZIP/place overlaps). |
| Read by | `app/utils/pizza/towns.ts` ("Check your town" search). |
| Expires | 1-hour CDN cache TTL. |
| JSON Schema | [api/data/pizza-zips.schema.json](api/data/pizza-zips.schema.json) |

Value:

```ts
Record<string, PzZipRow>
```

### Types

#### PzDominosLocation

One scraped Domino’s store plotted in the store-ratings layer.

```ts
{
  latitude: number // -90–90
  longitude: number // -180–180
  rating: number // Google Places star rating. · 0–5
  total_ratings: integer // Google Places review count. · ≥ 0
  state: string // Two-letter US state or territory code. · /^[A-Z]{2}$/
}
```

#### PzNetworkCell

One smoothed grid point on the national pizza map.

```ts
{
  latitude: number // -90–90
  longitude: number // -180–180
  pizza_score: number // Percentile score `5 × (1 − Φ(z))` over locally smoothed Domino’s ratings. · 0–5
  stores: integer // Domino’s within the 110 km smoothing radius. · ≥ 0
  reviews: integer // Total Google reviews across those stores. · ≥ 0
}
```

#### PzPlaceRow

Compact row for one US city or town, largest place first.

```ts
[string, string, number, number, number | null, integer]
```

#### PzZipRow

Compact row for one 5-digit US ZIP code.

```ts
[string | null, number, number, number | null, integer]
```

## Cat Work Tracker

Page: `/cat-tracker`

### Data: Summary endpoint

| | |
| --- | --- |
| Where | Third-party HTTP: `GET https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint` |
| Format | JSON string inside API Gateway `{ body }` |
| Written by | The `cat-finder` repository Lambdas (AWS API Gateway, us-west-2). |
| Read by | The `/cat-tracker` page loader (SSR) and 4-minute client poll. |
| JSON Schema | [api/data/cat-tracker-summary.schema.json](api/data/cat-tracker-summary.schema.json) |

- API Gateway returns a Lambda proxy envelope `{ body: string }`; the schema below is the parsed `body` JSON.

Value: `CtSummaryData`

### Data: Details endpoint

| | |
| --- | --- |
| Where | Third-party HTTP: `GET https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint/details` |
| Format | JSON string inside API Gateway `{ body }` |
| Written by | The `cat-finder` repository Lambdas. |
| Read by | The `/cat-tracker` browser client when "Show Details" is opened. |
| JSON Schema | [api/data/cat-tracker-details.schema.json](api/data/cat-tracker-details.schema.json) |

- API Gateway returns a Lambda proxy envelope `{ body: string }`; the schema below is the parsed `body` JSON.

Value: `CtDetailedData`

### Data: Camera frame endpoint

| | |
| --- | --- |
| Where | Third-party HTTP: `GET https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint/image` |
| Format | JSON string inside API Gateway `{ body }` |
| Written by | The `cat-finder` repository Lambdas. |
| Read by | `app/components/CatImage.tsx` in the browser. |
| JSON Schema | [api/data/cat-tracker-image.schema.json](api/data/cat-tracker-image.schema.json) |

- API Gateway returns a Lambda proxy envelope `{ body: string }`; the schema below is the parsed `body` JSON.

Value: `CtCameraImage`

### Types

#### CtCameraImage

Latest office camera frame returned inside the `/image` API Gateway `body` JSON string.

```ts
{
  image: string // Base64-encoded JPEG frame from the office camera.
  timestamp: string // Human-readable capture time shown below the photo.
  [key: string]: unknown
}
```

#### CtDetailedData

Historical breakdown returned inside the `/details` API Gateway `body` JSON string.

```ts
{
  today_work_time?: string // Duration formatted as `H:MM:SS`.
  last_week_work_time: number // Hours.
  thirty_days_work_time: number // Hours.
  lifetime_work_time: number // Hours.
  is_present: boolean
  cat: "Tuni" | "Checo" | null
  per_cat_work_time?: {
    tuni: CtPerCatWorkTime
    checo: CtPerCatWorkTime
    other: CtPerCatWorkTime // Pre-custom-model lifetime hours (~307 h) that cannot be attributed to either cat.
  }
  work_time_histogram: CtHistogramEntry[]
  [key: string]: unknown
}
```

#### CtHistogramEntry

```ts
{
  hour: integer // Mountain-Time hour, 0–23. · 0–23
  count: number // Minutes of work (`tuni + checo + other`, within rounding).
  tuni?: number
  checo?: number
  other?: number
}
```

#### CtPerCatWorkTime

```ts
{
  today: string // Duration formatted as `H:MM:SS`.
  last_week_hours: number
  thirty_days_hours: number
  lifetime_hours: number
}
```

#### CtSummaryData

Today’s summary returned inside the API Gateway `body` JSON string.

```ts
{
  work_time: string // Combined today total (`tuni + checo`), `H:MM:SS`.
  is_present: boolean
  checo_time: string // Duration formatted as `H:MM:SS`.
  tuni_time: string // Duration formatted as `H:MM:SS`.
  cat: string | null // Which cat is currently present, e.g. `"Checo"` or `"Tuni"`; null when neither is.
  [key: string]: unknown
}
```

## ApiError

```ts
{
  error: string // A message fit to show the person.
}
```
