# Marginal Maia Mentor

Marginal Maia Mentor turns positions from your games into flashcards. Each card shows a position where a slightly stronger player would choose a move that changes the evaluation.

The v1 route is `/marginal-maia-mentor`. On 2026-10-10 the project changed its name from Maia Drills. The 301 redirect in `legacy-redirect.ts` preserves query strings so old `/maia-drills?deck=` links still work. The code, files and API URLs took the new name in January 2027 (the old `/api/maiaDrills/` URLs still answer). Keep the original names of the Redis and localStorage keys (`maiaDrills:*`), the model cache (`maia-drills-models-v1`), and GA events (`maia_*`). Changing Redis keys would orphan saved decks. Changing the cache name would trigger a model download.

## The idea

[Maia](https://www.maiachess.com/) is a neural net trained to predict the move a *human* of a given rating would play, not the best move. That makes it a good stand-in for "you, but N points better". So:

1. Pull a few hundred of your games from Lichess or Chess.com. Pasted PGN isn't supported: without a site's ratings there's no baseline to add Δ to.
2. For every move you played, ask Maia what a player at **your rating + Δ** (default 200) would have played in that position, against the same opponent rating.
3. If Maia's move differs from yours, ask Stockfish to evaluate both. If yours gives up at least **T points of win chance** against Maia's (default 10), that position is an **error**: a card.
4. Drill the cards: the board is shown from your side, you play a move, and you find out whether you found the stronger player's move.

The pair of knobs (Δ, T) is the whole product. A small Δ with a big T finds outright blunders a slightly better you would avoid. A big Δ with a small T finds subtler "a 2000 plays this" habits.

### Why Maia *and* Stockfish

- Stockfish alone flags every inaccuracy, including ones no human at your level would find. That makes for noisy, demoralizing cards.
- Maia alone flags every stylistic difference, including equal alternatives. That makes for wrong cards.
- Only flagging where they agree gives you errors that matter *and* that are within reach.

## Where things run

| Step | Where | Notes |
|---|---|---|
| Fetch games | Browser → Lichess / Chess.com public APIs | Both send CORS headers; no proxy needed. |
| Maia inference | Browser, Web Worker, `onnxruntime-web` (WebGPU, else WASM) | ORT 1.30 is loaded from jsDelivr; the model from Hugging Face. |
| Stockfish | Browser, pool of Web Workers | Same lite single-threaded build Multiple Choice Chess uses. |
| Decks | Redis via `/api/marginal-maia-mentor/decks` | Only the finished cards are uploaded. No games and no analysis are sent to the server. |
| Drill progress | Redis via `/api/marginal-maia-mentor/progress` | Which cards are completed; shared by every device drilling the deck. |

These third-party hosts are granted in the CSP in `app/utils/csp.server.ts`: `lichess.org`, `api.chess.com`, `huggingface.co` plus `*.hf.co` (the model URL redirects to HF's storage CDN) in `connect-src`, and jsDelivr in `script-src`. Without them the page fails with a bare "Failed to fetch".

Nothing heavy touches the Lambda. The model (~44 MB) and the ORT wasm (~11 MB) are both over API Gateway's 6 MB response cap, and neither lives in this repo.

### The model

- Maia-3, 23M parameters, fp16 weights / fp32 I/O: `huggingface.co/bqrio/maia3-onnx`, file `maia3-23m.fp16.onnx` (~44 MB), pinned to commit `923df9a`. The repo belongs to a third party, so the URL names a revision rather than `main`; an upload there can't silently change Maia. This appears to be the same graph maiachess.com serves (`maia3_simplified.onnx`, 45.7 MB).
- Inputs are `tokens [B,64,12]`, `elo_self [B]` and `elo_oppo [B]`. Ratings are **continuous**: no 100-point buckets like Maia-2, so "rating + 137" means something.
- The encoding is in `app/utils/chess/maia/maia-encoding.ts`. It was checked against the real model in Node: the vocabulary matches the Maia platform's `all_moves_maia3_reversed.json` index for index, and outputs are sensible and rating-sensitive. For example, after 1.e4 at 2200 the top replies are c5 (27%) then e5; at 800 it's e5 (60%).
- Cached after first load with the Cache Storage API, so the download happens once per browser.
- License: the Maia-3 weights are AGPL-3.0. We load them at runtime from Hugging Face rather than redistribute them.

### Ratings

- Your rating for each game is the rating the site recorded for that game, so a deck spanning a rating climb uses the right baseline for each game. A game with no rating for you is skipped.
- Maia was trained on **Lichess** ratings. Chess.com ratings run lower at most levels, so for Chess.com games consider a larger Δ. The UI says so; we don't try to convert.
- The target rating is clamped to 600–2600, the range where Maia's training data is dense.

## Error definition (exact)

For each position `P` in which the user is to move and played `u`:

1. `m = argmax Maia(P, elo_self = userElo + Δ, elo_oppo = oppElo)`
2. If `m == u`: not an error.
3. Otherwise run Stockfish on `P` with `searchmoves m u`, `MultiPV 2`, at fixed depth (default 12). Both scores come from one search, from the mover's point of view.
4. Clamp each score to ±1000 cp (mate = ±1000). Otherwise every move in a won position is a "1500 cp error" against mate-in-3.
5. `loss = win%(score(m)) − win%(score(u))`, with Lichess's eval-to-win-chance curve (`win% = 50 + 50·(2/(1+e^(−0.00368208·cp)) − 1)`, `app/utils/chess/win-chance.ts`). Card if `loss ≥ T` (`settings.thresholdWin`, default 10). Win chance rather than cp, because the same cp gap matters less the more one-sided the position: 150 cp from level is ~13 points, from +6 it's ~3, and neither side's result changes. Decks built before this have `settings.thresholdCp` instead and keep the old `score(m) − score(u) ≥ T cp` rule when games are added, so a deck's cards all meet one rule; on the decks saved by 2026-10-18, 18% of cards (338 of 1,854) fall under 10 points, about half still winning after the move and half already losing.
6. Centipawn decks with the already-lost filter on: no card if `score(m) ≤ −700` and `score(u) ≤ −700` (`LOST_CP`). Even the stronger player's move leaves you down 7, so the "error" is a time scramble or a swindle attempt in a lost game, not a habit worth drilling. `score(m)` stands in for the position's eval before the move; it's what the search already returns, and a position where the best move is fine but `m` isn't is rare. Dropped cards are counted in `stats.lost` and mentioned on the deck page. Win-chance decks don't need the step: −7 is about 7% win chance, so no move from there can lose 10 points, and the build form no longer offers the option.

Optional filters: skip the first N moves of each game (default 0, since the opening is often where the habits are) and skip bullet games. Centipawn decks also store `settings.skipLost` (step 6), so adding newer games to one applies the same rule; decks built before it existed have no `skipLost` and keep every error.

**Drill grading:** you get two tries per card. A first miss just resets the board, with no hint. A second miss, or *Show answer*, reveals the answer. A right answer on either try *completes* the card, and completion is sticky: a later miss, in this session or any other, leaves it completed, so two sessions can't undo each other's work. Each card comes up once per round, right or wrong; the next round starts with the cards not yet completed. When every card is completed the drill shows *Deck cleared*, with *Reset and start again* (clears the deck's progress for every device, after a confirmation), *Review solved cards*, or back to the deck. The solved count and a progress bar also show on the deck page and the favorites list. Progress is stored with the deck on the server (see Storage), so a phone and a laptop share it. A miss isn't repeated a few cards later: the positions rarely recur in real games, so an immediate repeat tests memory of the answer rather than the judgment the tool is for. The verdict is plain black text; its words say whether it was right. Playing `m` is correct. Playing anything else triggers a quick Stockfish check at the same depth that scores your move with `m`, the game move and any earlier try in one search. If yours gives up at most `settings.alsoGoodWin` points of win chance against `m` (default 4), it's accepted as "also good"; a stronger player's choice isn't the only right answer. The answer then shows that search's evals, not the deck's: the same move scores tens of cp apart from one search to the next at depth 12, so mixing the two once showed a rejected move scoring better than the target.

## Storage

Redis, namespace `maiaDrills:`:

```
maiaDrills:deck:{id}                  JSON deck (TTL 30 days unless favorited)
maiaDrills:edit:{id}                  sha256 of the deck's edit token (same TTL)
maiaDrills:favorites                  ZSET of favorited deck ids, scored by when they were favorited
maiaDrills:favoriteSummaries          HASH of favorited deck id → its summary (name, settings, stats, card count), so the list never reads whole decks
maiaDrills:progress:{id}              HASH of completed card id → when it was first completed (ms); the deck's TTL
ratelimit:maiaDrills:{bucket}:{ip}:{window}
```

- Saving a deck mints an id plus a secret edit token, the same pattern as the Media Profile share cards. The browser that processed the games keeps the token in `localStorage`, and only that token can favorite or unfavorite, or add games to a deck that isn't a favorite.
- **Favoriting** persists the deck (removes the TTL) and adds it to one **global** favorites list, shown to every visitor at the bottom of the build page with the player's name on each deck. It's global on purpose: traffic is low, there are no accounts, and a per-player list could be filled by anyone who builds decks from that player's public games. Favorites open on any device with no reprocessing.
- The list keeps the 50 most recently favorited decks. Favoriting a 51st drops the oldest off the list, and that deck gets its 30-day expiry back, so nothing is blocked and nothing is kept forever off the list.
- **Adding games.** A deck records when its newest analyzed game was played (`newestGameAt`). On the deck page, the browser that built it can *Add new games*, and so can anyone on a favorite: favorites are communal. The server can't verify that cards came from the player's games, so someone could push junk into a favorite; that's accepted for a small site, and adds are rate-limited per address (20 an hour). Adding: it fetches only games after that (Lichess `since`, which is inclusive, so +1 ms; for Chess.com it walks monthly archives newest-first and stops at the first month that reaches it). The new games are analyzed with the deck's own settings and bullet choice, and the cards are sent to `PATCH`. The server does the merge, so a stale page can't drop cards: it skips cards it already has (same game and ply), keeps the 1,000 biggest misses by win chance lost (as a fresh build does), sums the stats, and moves `newestGameAt` forward. A stopped run sends its cards but not a new date, so the next add looks at those games again. An add restarts an unfavorited deck's 30 days.
- **Drill progress** is one hash per deck of completed card ids, written with `HSETNX`: the first completion stands and nothing overwrites it, so sessions on different tabs or devices only ever add to each other's progress. Only a reset (`DELETE`) clears it. Anyone who can open a deck can write its progress, the way anyone can add games to a favorite, so a favorite's progress is shared by everyone drilling it. The key takes the deck's expiry: none while it's a favorite, otherwise what the deck has left; favoriting, unfavoriting and adding games keep the two in step. Card ids are stable across adds, so progress survives them. A deck keeps at most 2,000 completed ids (twice the card cap, since ids of cards later dropped by the cap stay); past that it refuses more until a reset.
- **In the browser**, `localStorage` holds only completions the server hasn't confirmed (`maiaDrills:pending:{id}`): a right answer shows at once and is queued, and the queue rides along with the next send, so answers given offline aren't lost. Progress from before it moved to the server (`maiaDrills:progress:{id}`, last-answer-wins) is uploaded the first time its deck is opened or listed, then deleted.
- Limits: 1,000 cards per deck (about 400 KB; big on purpose, since working through a long deck is the point), 50 decks on the favorites list, 20 deck saves per IP per hour, 240 progress writes per IP per 10 minutes, 20 resets per IP per hour.

## API

| Method | Path | Body / query | Returns |
|---|---|---|---|
| `POST` | `/api/marginal-maia-mentor/decks` | deck (settings + cards) | `{ id, editToken }` |
| `GET` | `/api/marginal-maia-mentor/decks?id=` | | `{ deck, completed }` |
| `GET` | `/api/marginal-maia-mentor/decks` | | `{ decks: DeckSummary[] }` (the global favorites list, each with its `completed` count) |
| `PUT` | `/api/marginal-maia-mentor/decks` | `{ id, editToken, favorite }` | `{ id, favorite }` |
| `PATCH` | `/api/marginal-maia-mentor/decks` | `{ id, editToken, cards, stats, newestGameAt? }` | `{ added, cardCount, newestGameAt }` (merge new games' cards in) |
| `GET` | `/api/marginal-maia-mentor/progress?deck=` | | `{ completed }` (completed card ids) |
| `POST` | `/api/marginal-maia-mentor/progress` | `{ deck, completed: [ids] }` | `{ completed }` (every completed id, other devices' included) |
| `DELETE` | `/api/marginal-maia-mentor/progress?deck=` | | `{ completed: [] }` (reset) |

## Cost of processing

Maia runs on the GPU through WebGPU where the browser supports it, and otherwise on the CPU through WASM. Measured in Chrome on a laptop, with the same 439 positions on both:

| | Per game (~44 moves) | Agrees with CPU on the top move |
|---|---|---|
| WASM (CPU, single thread) | ~2.9 s | (reference) |
| WebGPU, ORT 1.30 | ~0.28 s | 48/48 in a direct check |
| WebGPU, ORT 1.22 | ~0.3 s | **4/48**: wrong, and fp32 weights didn't help |

- **ORT must be 1.30 or later.** 1.22's WebGPU backend miscomputes this graph without raising an error. (1.27 was close at 47/48.)
- **GPU results are checked before they're trusted.** Driver and runtime bugs produce confident nonsense rather than errors, so the engine first runs three positions with unambiguous human answers (the start position, the reply to 1.e4, and a back-rank mate in one). If any comes back wrong, it falls back to the CPU. This was verified by pointing it at 1.22: the check failed and it switched to the CPU.
- On WebGPU, **Stockfish is the bottleneck** again: 8 games took ~18 s end to end, with Maia finished well before the Stockfish checks. Lowering the default depth from 12 is the next lever if 200 games feels slow.
- CPU-only browsers take ~3 s per game, so roughly 10 minutes for 200 games. On the CPU, the progress panel says so and suggests a faster setup.
- **Phones and tablets always use the CPU** and at most two Stockfish workers (`app/utils/chess/maia/device.ts`). On an iPhone, WebGPU failed to start every time; the attempt loaded the larger GPU runtime and the whole model just before the CPU fallback needed its memory, and iOS killed the tab. Android was never seen to fail but gets the same treatment, since a phone has far less memory to spare than a computer. On the CPU, Maia runs batches of 16 (a ~157 MiB WASM heap, against ~227 MiB for 64, at the same speed) and runs one at startup, before Stockfish loads, so the heap peaks while it's the only engine.
- The model download (~44 MB) happens once and is then served from Cache Storage. The WebGPU runtime is a larger download than the CPU one, so browsers without a GPU adapter get the small one.
- Processing can be cancelled, and the cards found so far are still saved.

## Analytics

GA4 events, all sent from `app/features/marginal-maia-mentor/lib/tracking.ts`. No usernames are sent; an error message that quotes one has it blanked.

| Event | When | Params |
|---|---|---|
| `maia_analysis_start` | Build or add-games run starts | `mode` (build/add), `source`, `games_requested`, `handheld` |
| `maia_deck_built` | New deck saved | `source`, `games`, `cards`, `backend`, `seconds`, `stopped` |
| `maia_games_added` | Add-games run saved | `source`, `games`, `cards` (new), `backend`, `seconds` |
| `maia_analysis_error` | Run ended in an error, including "no games" and "no errors found" | `mode`, `stage`, `backend`, `error` |
| `maia_analysis_cancel` | Cancelled before anything was saved | `mode`, `stage` |
| `maia_drill_start` | "Start drilling" | `deck_cards` |
| `maia_drill_answer` | Each card answered or revealed | `verdict`, `first_try`, `tries` |
| `maia_deck_favorite` | Favorite toggled | `favorite` |

A run that starts but never reaches built, added, error or cancel was abandoned or crashed: a phone that kills the tab sends nothing else. Event counts work as is; summing `cards` or splitting by a param needs that param registered as a custom metric or dimension in the GA property, with event scope. Each param name means one thing in every event, so a metric summed across events never mixes, say, cards found with deck sizes.

GA is a sample, not a count. Ad blockers and privacy browsers drop every event: in the first week, two of the four outside players who built decks sent nothing at all. Count decks from Redis (`maiaDrills:*`); use GA for timing, device and drop-off.

## Out of scope for v1

- Spaced repetition. It was considered and left out on purpose: drilling a position until it's memorised doesn't fit a tool whose positions rarely come up again (see Drill grading).
- Server-side processing.
- Accounts. The only identity is "the browser that holds the edit token", and it's needed only to favorite or unfavorite, and to add games to a deck that isn't a favorite.
- Converting Chess.com ratings to Lichess ratings.

## Open questions

- Is 30 days the right TTL for unfavorited decks, or should unfavorited decks not be stored at all? (The current answer keeps "save" and "favorite" distinct, so a deck you just built survives a page reload.)
- Should a card require Maia to be *confident* (e.g. top move ≥ 30%)? This is easy to add as a third knob if the cards are noisy.
