# Collaborative Checkmate

Teams of two play chess: two against two, or two against Maia, a bot that plays the moves people of a chosen rating play. Each player can propose a move and see when their teammate has submitted one. The move stays hidden until the turn ends. If both propose the same move, the game plays it. If they disagree, Stockfish selects the stronger move. The turn log then shows both proposals.

## Rules

- **Players.** Whoever creates the game picks **2 vs Maia** (with Maia's rating, 600 to 2600) or **2 vs 2** in the lobby. Joining an existing code can't change it. A new code opened by URL is a four-player game.
- **Seats.** Opening `/collaborative-checkmate/<code>/<username>` creates the game if the code is new and seats you in the first free seat (White 1, White 2, Black 1, Black 2). Against Maia only the White seats exist. Anyone else watches. You can switch to a free seat until you ready up.
- **Start.** When every seat is filled and everyone is ready, White's first turn starts.
- **Turns.** A team has 15 seconds (`SELECTION_MS`). Each player drags a move (it shows as a blue arrow, and can be changed) and may lock it in. The turn ends at the deadline, or as soon as everyone on the team has locked in. An empty seat, or a seated player who never readied, counts as locked in.
- **Choosing.** Both picked the same move: played ("White agreed"). Different moves: the engine evaluates the position after each and plays the better one; a tie goes to the second seat, and an engine failure to the first. One move in: played. None: a random legal move.
- **Maia's reply** comes as soon as White has moved, with no clock. It's drawn from Maia's probabilities for the position at the game's rating, so it varies from game to game. If it fails twice, a random legal move is played and the log says so.
- **Leaving.** A seated player whose page hasn't polled for 30 seconds (`SEAT_TIMEOUT_MS`) loses the seat. Rejoining with the same URL takes the first free seat again.
- **End.** Checkmate, stalemate, or a draw by chess.js's rules (insufficient material, threefold repetition, 50 moves). The log reports how many moves each team agreed on. There's no rematch; start a new code.
- **Private games** (lobby checkbox) are never listed in the lobby. Public ones are listed while in setup with a free seat, for 20 minutes.

## How it runs

There is no game server. It's the site's own Lambda, Redis, and polling, the same pattern as Multiple Choice Chess.

```
browser (×2–4) ── POST /api/collaborativeCheckmate/join     open/create, take a seat
            ── POST /api/collaborativeCheckmate/action    take_seat | ready | not_ready | submit_move | lock_in
            ── GET  /api/collaborativeCheckmate/state     every 500 ms (POLL_MS)
            ── GET  /api/collaborativeCheckmate/available lobby, every 5 s
                         │
                Lambda (React Router resource routes) ── Redis
```

**The polls are the clock.** A turn's deadline is stored, not timed. Every request loads the game and calls `due()`: if every seat is ready it starts the game; if a turn's deadline has passed or the team has locked in, that request decides the move. A Redis lock (`collaborativeCheckmate:lock:<id>`, 15 s, storing a per-request UUID token and released with a compare-and-delete Lua script so a stalled request never deletes a retry worker's lock) makes sure only one request does it; the rest see the `teamN_computing` phase until it's done. If a Lambda dies mid-decision, the game stays in `computing`, and after 20 seconds the next poll redoes it. With everyone polling twice a second, a turn ends within about half a second of its deadline. Clients show the countdown from the server's `deadline` and `serverNow`, so device clocks don't matter.

**Stockfish runs on the server** (`app/utils/chess/stockfish.server.ts`): depth 18 or 1 second per position, whichever comes first, so a disagreement takes up to about 2 seconds. The engine isn't shipped in the Lambda; it's downloaded on first use and hash-checked (see `docs/deployment.md`).

**Maia runs on the server too** (`app/utils/chess/maia/maia.server.ts`), so players download nothing and no browser can hold up or choose the reply. In the rules, a game against Maia is a four-player game whose Black seats are always empty: an empty team counts as locked in, so Black's turn is due the moment it starts, and the request that decides it asks Maia. The lock, the retry and the counters are the same code. It's the model Maia Drills runs in the browser, on one CPU thread: about 0.1–0.3 s a move on a laptop, plus the first move in a container, which downloads it (~60 MB). It needs about 750 MB of memory; the Lambda has 2,048.

**Code:**

| File | What |
|---|---|
| `app/utils/collaborativeCheckmate/rules.ts` | The rules as pure functions on a game record (tested in `tests/utils/collaborativeCheckmateRules.test.ts`) |
| `app/utils/collaborativeCheckmate/game.server.ts` | Redis load/save, transitions, engine, stats |
| `app/utils/collaborativeCheckmate/types.ts` | Shared types and timings |
| `app/hooks/useCollaborativeCheckmate.ts` | Client: join, poll, actions; keeps only the newest response |
| `app/hooks/usePolling.ts` | Polling loop shared with Multiple Choice Chess; never overlaps requests |
| `app/utils/multiplayer/openGames.server.ts` | Lobby list shared with Multiple Choice Chess; `useOpenGames` and `<OpenGames>` show it |

## Redis

| Key | Type | Contents | TTL |
|---|---|---|---|
| `collaborativeCheckmate:game:<id>` | hash | `data` (the game as JSON: Maia's rating or null, seats, moves in UCI, deadline, log) and `version` | 24 h, refreshed on every save |
| `collaborativeCheckmate:seen:<id>` | hash | player → last poll (ms), written at most every 3 s per player | 24 h |
| `collaborativeCheckmate:lock:<id>` | string | held while a move is being decided | 15 s |
| `collaborativeCheckmate:open` | zset | public games in the lobby, by creation time | pruned after 20 min |
| `collaborativeCheckmate:stats` | hash | `games_started`, `games_finished`, `white_wins`, `black_wins` (four-player games), `maia_wins`, `maia_losses`, `draws`, `moves`, `same_moves`, `judged_moves` | none |
| `collaborativeCheckmate:finished` | list | last 200 finished games as JSON: Maia's rating or null, result, moves, agreement counts, players | none |

**Concurrency.** Players act at once, so every save is a compare-and-set: a small Lua script writes only if `version` hasn't changed since the read, and otherwise the change is re-applied to the fresh game (`update()` in `game.server.ts`). `update()` returns `{ game, saved }` so one-time side effects (`games_started`, `lobby.remove`, `lobby.add`, `recordFinish`) run only in the request whose CAS actually wrote the transition, never in a concurrent poll whose retry turned into a no-op. The decision lock stores a per-request token and releases via `UNLOCK_SCRIPT` (compare-and-delete) so a stalled worker finishing late cannot clear a retry worker's lock. It's done in Lua rather than `WATCH` because the Redis connection is shared by concurrent requests. Presence lives in its own hash so the polls don't contend with game changes, and a player's presence is written before they're seated, so another poll can't see them seated but absent.

**Load.** A poll is one Redis round trip (game and presence in one `MULTI`), plus a presence write every few seconds. That's roughly 2 operations a second per player, about 8–10 for a four-player game. Check the Redis plan's ops/s limit if many games run at once.

**Stats** are read straight from Redis:

```
redis-cli -u "$REDIS_TLS_URL" hgetall collaborativeCheckmate:stats
redis-cli -u "$REDIS_TLS_URL" lrange collaborativeCheckmate:finished 0 9
```

## Testing

- `tests/utils/collaborativeCheckmateRules.test.ts`: the rules, no Redis.
- `tests/api/collaborativeCheckmate.test.ts`: input validation and the API routes, game layer stubbed.
- `tests/utils/chessStockfishServer.test.ts`: the engine wrapper, including refusing a download whose hash doesn't match.
- `tests/live/maia.test.ts`: the real Maia download and a move from it, nightly (`npm run check:live`).
- `tests/integration/collaborativeCheckmateGame.test.ts`: `game.server.ts` against a **real** Redis, because the compare-and-set and compare-and-delete unlock are Lua scripts the fake Redis can't run. Players act at the same moment: simultaneous joins, readies and lock-ins, concurrent polls loading a ready setup (`games_started` counted once), a pile of polls after a deadline (one decision, two engine calls), a stuck decision redone, stalled-vs-retry worker races on lock ownership and game finish (`games_finished` and `finished` list written once in either completion order), presence written before seating (checked via `sendCommand`). Stockfish and Maia are stubbed and the clock faked.
- `tests/integration/collaborativeCheckmateConformance.test.ts`: spec-driven conformance tests (Level 3a). Replays 60 deterministic ITF traces (30 with four players, 30 against Maia) generated from the Wunderspec protocol model (`tests/specs/collaborative_checkmate.py` → `tests/specs/collaborative_checkmate.itf.ndjson`, configured in `tests/specs/collaborative_checkmate.spec.mjs`) against real `game.server.ts` + real Redis (DB 1) using `AsyncLocalStorage` pause gates, asserting that `phase`, `ply`, `games_started`, `games_finished`, `finished` list entries, and `lock` ownership match the spec at every step. Regenerate traces and update reviewed file fingerprints with `npm run sync:specs -- tests/specs/collaborative_checkmate.spec.mjs`.

  Both real-Redis suites skip unless `TEST_REDIS_URL` is set, and refuse any non-local Redis. `npm run test:redis -- tests/integration/collaborativeCheckmate` starts a throwaway one for them.

  CI runs both suites on every PR inside the `🧪 Vitest` job (`deploy.yml`, backed by `redis:7-alpine`), plus `tests/scripts/protocolSpecs.test.ts` (which fails if modeled files drift from `reviewed`). The `🧬 Formal checks` job also runs `npm run check:specs` (Wunderspec lint, exhaustive model check, trace freshness, and drift), and requires the mutations in `tests/mutations/collaborativeCheckmate.mjs` (the rules) and `collaborativeCheckmateServer.mjs` (the Redis layer) to be caught.

- `npm run verify -- --journey collaborative-checkmate`: `full-game` has four browsers play to checkmate; in `against-maia` two players beat Maia, with its replies scripted through the Redis hash `collaborativeCheckmate:scriptedMaia` (dev only).

## History

Until October 2026 the game ran on a separate Python (FastAPI) server on Fly.io (`trbarron/collaborative_checkmate_server`), over WebSockets, with game logs in Supabase. Moving it here removed the second deployment, the Fly cold start on first load, and the Supabase project. It also fixed the lobby's private-game checkbox, which never reached the old server, and the board's arrows, which the shared Chessboard had been overwriting. The old server stored keys as `game:<id>:<field>`; leftovers with that prefix are safe to delete.
