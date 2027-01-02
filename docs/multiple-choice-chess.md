# Multiple Choice Chess

## The idea

On each turn, choose one of four legal moves. The engine offers its first-, second-, fourth-, and sixth-ranked moves in random order. It reveals the rank after you play. Limiting the choices narrows the skill gap, while players who recognize stronger moves still have an advantage.

Scoring rewards better picks (4 points for rank 1, down to 1 point for rank 6), so you can track your decision quality across a game independently of the match result. You could lose the game while outscoring your opponent in move quality, or win while playing sloppily.

Because the engine runs locally in the browser, no server-side computation is needed beyond coordinating the two players. The game works on any modern device including smartphones.

## How it runs

The chess engine runs entirely client-side via WebAssembly. Game state is stored in the existing Redis instance and accessed through React Router resource routes — no separate game server is needed. The server trusts each client's engine: it stores the rank a client reports without checking it against an engine of its own. It does check everything else: that the move is legal, is one of the choices sent with it, and comes from the player whose turn it is.

A player id is a secret. It is the only thing `move`, `resign` and `claim-win` check, so the `state` endpoint returns a public view of the game with both ids removed and a `you` field (`"white"`, `"black"` or `null`) in their place. It is never in a URL either: `lib/seat.ts` saves it in the browser, once for the tab (so two tabs can hold the two sides) and once for the browser (so closing the tab doesn't lose the seat). Links from before that ended in the id. They still work: the page saves the id and replaces the address, and `app/utils/private-paths.ts` keeps analytics off it.

Joining, moving, resigning, claiming a win by abandonment, and presence touches are each atomic Redis Lua scripts, so two joins can't both take a seat, a move sent twice applies once, a stale resignation or abandonment claim can never overwrite a completed game or beat a live reconnect, and every move refreshes the mover's `lastSeen`.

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

**Lobby** (`app/routes/multiple-choice-chess._index.tsx`): **Create New Game**, and **Open Games** waiting for a second player, polled every 5 s. An invite link is `/multiple-choice-chess?join=<code>` and joins on arrival. There are no usernames.

**Game** (`app/routes/multiple-choice-chess.$gameId.tsx`): the board from your side, the four choices, whose turn it is, **Resign**, and the move history. Pointing at a choice shows its arrow on the board. The history shows the rank of each move and can step back through the game.

Anyone else who opens a game's address can **Join Game** while it waits for a second player. After that they watch: the board from White's side and the history, with no engine download.

Components are in `app/features/multiple-choice-chess/components/` (`MoveChoices`, `MoveHistory`, `RankBadge`, `EngineStatus`, `GameOverModal`, `SanText`). `app/features/multiple-choice-chess/hooks/use-multiple-choice-chess-game.ts` fetches, waits and draws; `use-seat.ts` knows which side you play. The rest is in `lib/` and `server/` beside them:

| File | What |
|---|---|
| `seat.ts` | The player ids saved in this browser |
| `session.ts` | What each response or pick changes, and how often to poll; pure |
| `stockfish-engine.ts` | MultiPV analysis on the shared worker (`app/utils/chess/stockfish.ts`) |
| `move-parser.ts` | MultiPV output to ranked moves |
| `scoring.ts` | Points per rank, accuracy |
| `game-state.server.ts` | Redis state and the Lua scripts |

---

## Resource Routes (API)

All routes live under `app/routes/api/multiple-choice-chess/` and are accessed via standard `fetch` calls from the client. Full request/response schemas live in [`app/contracts/multiple-choice-chess.ts`](../app/contracts/multiple-choice-chess.ts) and [API docs](api.md#multiple-choice-chess).

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/multiple-choice-chess/create` | Create a game in Redis, return `{ gameId, playerId, color: "white" }` |
| `POST` | `/api/multiple-choice-chess/join` | Join by code; without one, the newest waiting game, or 404 if there is none (the lobby always sends a code) |
| `GET` | `/api/multiple-choice-chess/state?gameId=&playerId=` | The public view of the game; also marks the player present |
| `POST` | `/api/multiple-choice-chess/move` | Write move + rank + choices to Redis |
| `POST` | `/api/multiple-choice-chess/resign` | Set game status to complete with result |
| `POST` | `/api/multiple-choice-chess/claim-win` | Claim win after opponent times out |
| `GET` | `/api/multiple-choice-chess/available` | List games with status `waiting` |

---

## Redis Schema

All game state lives in a single hash per game, with a 24-hour TTL to clean up abandoned games automatically.

```
multipleChoiceChess:game:{gameId}   Hash, 24 h: position, turn, both player ids, scores, moves and rank
                                    counts per side, status, result, last move with its rank and choices,
                                    positions since the last capture or pawn move (for repetition),
                                    whiteLastSeen / blackLastSeen, createdAt, lastUpdated
multipleChoiceChess:available       Sorted set of waiting game ids, by createdAt
```

Every field is in [the API docs](api.md#multiple-choice-chess).

---

## Stockfish Integration

### Initialization

The worker starts when a player opens the game page. The engine (18 lite, single-threaded, ~7 MB) comes from unpkg and is cached by the browser.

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

The game page polls with the shared `usePolling` hook (`app/hooks/use-polling.ts`): one request at a time, the rate set by the phase.

| Client state | Polling |
|---|---|
| Waiting for a second player | `/state` every 4 s |
| Opponent's turn | `/state` every 1.2 s |
| Your turn: engine analyzing, or choosing | `/state` every 10 s |
| Sending a move, game over | Off |

Someone watching polls at the first two rates, and not while the tab is hidden. For a player, polling continues on your own turn and while the tab is hidden, because polls are how the player shows they're still there (below), and how they hear that the opponent resigned. On each response, `lastUpdated` is compared with the last value seen; only a change updates the board, scores and history, and an older response is ignored.

What each response changes is decided in `app/features/multiple-choice-chess/lib/session.ts`, which is pure. `useMultipleChoiceChessGame` does the fetching, waiting and drawing.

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
    - Redis updated: new FEN, turn flipped, lastUpdated bumped
    - Poll every 1.2 s (now waiting for opponent)

  Waiting player's device:
    - Polling detects lastUpdated changed
    - Move animates on board
    - The move and its rank appear in the history
    - Run engine for own turn

Until: checkmate / draw / resignation → status set to "complete"
```

---

## Disconnection Handling

Because the transport is polling rather than WebSockets, there's no connection to lose:

- A player who closes the tab and comes back resumes from the game URL, in the same browser; the state comes from Redis.
- A lost response needs no recovery of its own: the next poll puts the page right.
- Each `/state` poll records the player's `whiteLastSeen` / `blackLastSeen`, at most every 3 s. After 45 s without the opponent polling, the page shows an "opponent inactive" banner; after 90 s the player can claim the win (`/claim-win`, which re-checks the 90 s on the server).

---

## Testing

- `tests/api/multiple-choice-chess-lifecycle.test.ts`, `tests/api/multiple-choice-chess-move.test.ts`, `tests/api/multiple-choice-chess-state.test.ts`: route validation, auth, turn order, and race `409` responses (Redis stubbed).
- `tests/integration/multiple-choice-chess-game.test.ts`: `game-state.server.ts` and the API routes against a **real** Redis (since `JOIN_SCRIPT`, `MOVE_SCRIPT`, `RESIGN_SCRIPT`, `CLAIM_WIN_SCRIPT`, and `TOUCH_SCRIPT` are Lua scripts), including concurrent joiners, duplicate moves, double-resign, resign racing checkmate, abandonment claim racing reconnect/move, expired-key presence touches, and each side's score and rank counts through a game. Skipped without `TEST_REDIS_URL`; `npm run test:redis` starts a throwaway Redis.
- `tests/unit/multiple-choice-chess-seat.test.ts`: saving and finding a seat, and old links.
- `tests/unit/multiple-choice-chess-session-model.test.ts`: one player's page against a server over a network that loses, delays and reorders answers.
- `tests/mutations/multiple-choice-chess-server.mjs` and `multiple-choice-chess-session.mjs`: bugs those tests must catch.
- `npm run verify -- --journey multiple-choice-chess`: two browsers play each other.

