# Multiple Choice Chess

## The idea

On each turn, choose one of four legal moves. The engine offers its first-, second-, fourth-, and sixth-ranked moves in random order. It reveals the rank after you play. Limiting the choices narrows the skill gap, while players who recognize stronger moves still have an advantage.

Scoring rewards better picks (4 points for rank 1, down to 1 point for rank 6), so you can track your decision quality across a game independently of the match result. You could lose the game while outscoring your opponent in move quality, or win while playing sloppily.

Because the engine runs locally in the browser, no server-side computation is needed beyond coordinating the two players. The game works on any modern device including smartphones.

## How it runs

The chess engine runs entirely client-side via WebAssembly. Game state is stored in the existing Redis instance and accessed through React Router resource routes — no separate game server is needed. The server trusts each client's engine: it stores the rank a client reports without checking it against an engine of its own. It does check everything else: that the move is legal, is one of the choices sent with it, and comes from the player whose turn it is.

A player id is a secret. It is the only thing `move`, `resign` and `claimWin` check, so the `state` endpoint returns a public view of the game with both ids removed and a `you` field (`"white"`, `"black"` or `null`) in their place. Joining, moving, resigning, claiming a win by abandonment, and presence touches are each atomic Redis Lua scripts, so two joins can't both take a seat, a move sent twice applies once, a stale resignation or abandonment claim can never overwrite a completed game or beat a live reconnect, and every move refreshes the mover's `last_seen`.

---

## Architecture

```
Player 1 device                    AWS Lambda (React Router)      Player 2 device
─────────────────                  ──────────────────────────     ─────────────────
Stockfish (WASM)                   Resource route handlers        Stockfish (WASM)
chess.js                           Redis game state               chess.js
Chessground board   <── HTTP ──>   (FEN, turn, scores,      <── HTTP ──>   Chessground board
                      polling        last move, choices)           polling
```

Each player's device runs Stockfish only on their own turn. The server never touches the engine. Poll rates are below.

---

## Pages

**Lobby** (`app/routes/multipleChoiceChess._index.tsx`): **Create New Game**, and **Open Games** waiting for a second player, polled every 5 s. An invite link is `/multiple-choice-chess?join=<code>` and joins on arrival. There are no usernames.

**Game** (`app/routes/multipleChoiceChess.$gameId.$playerId.tsx`): the board from your side, the four choices, whose turn it is, **Resign**, and the move history. Pointing at a choice shows its arrow on the board. The history shows the rank of each move and can step back through the game.

Components are in `app/components/MultipleChoiceChess/` (`MoveChoices`, `MoveHistory`, `RankBadge`, `EngineStatus`, `GameOverModal`, `SanText`). `app/hooks/useMultipleChoiceChessGame.ts` fetches, waits and draws. The rest is in `app/utils/multipleChoiceChess/`:

| File | What |
|---|---|
| `session.ts` | What each response or pick changes, and how often to poll; pure |
| `stockfishEngine.ts` | MultiPV analysis on the shared worker (`app/utils/chess/stockfish.ts`) |
| `moveParser.ts` | MultiPV output to ranked moves |
| `scoring.ts` | Points per rank, accuracy |
| `gameState.server.ts` | Redis state and the Lua scripts |

---

## Resource Routes (API)

All routes live under `app/routes/api/multipleChoiceChess/` and are accessed via standard `fetch` calls from the client. Full request/response schemas live in [`app/contracts/multipleChoiceChess.ts`](../app/contracts/multipleChoiceChess.ts) and [API docs](api.md#multiple-choice-chess).

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/multipleChoiceChess/create` | Create a game in Redis, return `{ game_id, player_id, color: "white" }` |
| `POST` | `/api/multipleChoiceChess/join` | Join by code; without one, the newest waiting game, or 404 if there is none (the lobby always sends a code) |
| `GET` | `/api/multipleChoiceChess/state?gameId=&playerId=` | The public view of the game; also marks the player present |
| `POST` | `/api/multipleChoiceChess/move` | Write move + rank + choices to Redis |
| `POST` | `/api/multipleChoiceChess/resign` | Set game status to complete with result |
| `POST` | `/api/multipleChoiceChess/claimWin` | Claim win after opponent times out |
| `GET` | `/api/multipleChoiceChess/available` | List games with status `waiting` |

---

## Redis Schema

All game state lives in a single hash per game, with a 24-hour TTL to clean up abandoned games automatically.

```
multipleChoiceChess:game:{gameId}   Hash, 24 h: position, turn, both player ids, scores, moves and rank
                                    counts per side, status, result, last move with its rank and choices,
                                    white_last_seen / black_last_seen, created_at, last_updated
multipleChoiceChess:available       Sorted set of waiting game ids, by created_at
```

Every field is in [the API docs](api.md#multiple-choice-chess).

---

## Stockfish Integration

### Initialization

The worker starts when the game page opens. The engine (18 lite, single-threaded, ~7 MB) comes from unpkg and is cached by the browser.

### Analysis

When it is the local player's turn:

```
setoption name MultiPV value 6
position fen <current FEN>
go movetime <think_time_ms>
```

Collect the last `info ... multipv N ...` line for each N as they arrive. On `bestmove`, the analysis is complete. Extract moves at ranks 1, 2, 4, and 6.

### Think Time

| Condition | Think time |
|---|---|
| Default | 2000 ms |
| `navigator.hardwareConcurrency < 4` | 1000 ms |

After a timeout the engine is restarted once. If it still has no answer, the page offers random legal moves, which have rank 0 and score nothing.

---

## Polling Behavior

The game page polls with the shared `usePolling` hook (`app/hooks/usePolling.ts`): one request at a time, the rate set by the phase.

| Client state | Polling |
|---|---|
| Waiting for a second player | `/state` every 4 s |
| Opponent's turn | `/state` every 1.2 s |
| Your turn: engine analyzing, or choosing | `/state` every 10 s |
| Sending a move, game over | Off |

Polling continues on your own turn and while the tab is hidden, because polls are how the player shows they're still there (below), and how they hear that the opponent resigned. On each response, `last_updated` is compared with the last value seen; only a change updates the board, scores and history, and an older response is ignored.

What each response changes is decided in `app/utils/multipleChoiceChess/session.ts`, which is pure. `useMultipleChoiceChessGame` does the fetching, waiting and drawing.

---

## Scoring

| Engine rank chosen | Points |
|---|---|
| 1st best | 4 |
| 2nd best | 3 |
| 4th best | 2 |
| 6th best | 1 |

**Accuracy** = `(total points earned) / (moves played × 4) × 100`

Both scores are stored in Redis and returned on every state poll. The game result (win/loss/draw) is independent of score — it is possible to lose the match while outscoring the opponent in move quality.

---

## Game Flow

```
1. Player 1 opens lobby → creates game → copies shareable link
2. Player 2 opens link → joins game (status: waiting → active)
3. Player 1 is assigned white, Player 2 black

Loop:
  Active player's device:
    - Poll every 10 s, to stay present
    - Engine analyzes locally (spinner shown, board view-only)
    - 4 buttons appear in shuffled order
    - Player picks
    - POST /move with { move, rank, choices }
    - Redis updated: new FEN, turn flipped, last_updated bumped
    - Poll every 1.2 s (now waiting for opponent)

  Waiting player's device:
    - Polling detects last_updated changed
    - Move animates on board
    - The move and its rank appear in the history
    - Run engine for own turn

Until: checkmate / stalemate / resignation → status set to "complete"
```

---

## Disconnection Handling

Because the transport is polling rather than WebSockets, there's no connection to lose:

- A player who closes the tab and comes back resumes from the game URL; the state comes from Redis.
- A lost response needs no recovery of its own: the next poll puts the page right.
- Each `/state` poll records the player's `white_last_seen` / `black_last_seen`, at most every 3 s. After 45 s without the opponent polling, the page shows an "opponent inactive" banner; after 90 s the player can claim the win (`/claimWin`, which re-checks the 90 s on the server).

---

## Testing

- `tests/api/multipleChoiceChessLifecycle.test.ts`, `tests/api/multipleChoiceChessMove.test.ts`, `tests/api/multipleChoiceChessState.test.ts`: route validation, auth, turn order, and race `409` responses (Redis stubbed).
- `tests/integration/multipleChoiceChessGame.test.ts`: `gameState.server.ts` and the API routes against a **real** Redis (since `JOIN_SCRIPT`, `MOVE_SCRIPT`, `RESIGN_SCRIPT`, `CLAIM_WIN_SCRIPT`, and `TOUCH_SCRIPT` are Lua scripts), including concurrent joiners, duplicate moves, double-resign, resign racing checkmate, abandonment claim racing reconnect/move, and expired-key presence touches.
- `tests/integration/multipleChoiceChessConformance.test.ts`: spec-driven conformance suite replaying 30 deterministic ITF traces from `tests/specs/multiple_choice_chess.py` → `tests/specs/multiple_choice_chess.itf.ndjson` (configured in `tests/specs/multiple_choice_chess.spec.mjs`) against the real API route handlers + real Redis (DB 2). Regenerate traces and update reviewed file fingerprints with `npm run sync:specs -- tests/specs/multiple_choice_chess.spec.mjs`. CI runs both real-Redis suites and `tests/scripts/protocolSpecs.test.ts` in `🧪 Vitest` (`redis:7-alpine`), and verifies spec + trace freshness and the mutations below in `🧬 Formal checks` (`deploy.yml`, via `npm run check:specs`).
- `tests/utils/multipleChoiceChessSessionModel.test.ts`: one player's page against a server over a network that loses, delays and reorders answers.
- `tests/mutations/multipleChoiceChessServer.mjs` and `multipleChoiceChessSession.mjs`: bugs those tests must catch.
- `npm run verify -- --journey multiple-choice-chess`: two browsers play each other.

