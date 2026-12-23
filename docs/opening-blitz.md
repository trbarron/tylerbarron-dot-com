# Opening Blitz (Timed Chessbook Drill)

**Status:** Built. Section 9 lists where the build differs from this spec.  
**Route:** `/opening-blitz`  
**Category:** `chess`  
**Commitlint scope:** `opening-blitz`

See the [2027 opening training roadmap](opening-training/roadmap.md) for proposed study, recognition, continuation play and game review.

## 1. Overview

**Opening Blitz** is a single-player, client-side timed opening repertoire trainer designed around **Chessbook** PGN exports (plus Lichess Studies and built-in starter repertoires). You import your repertoire once and drill your lines under a 5 s per-move shot clock with 3 strikes; points go to a shared leaderboard.

Because Chessbook does not expose a public API to pull user accounts directly, the primary import path is Chessbook's one-click **Export PGN** (file drop or paste), paired with Lichess Study URL import and built-in starter repertoires so anyone can play immediately.

In timed drills the opponent samples book replies by their frequency in rated Lichess blitz games at the selected rating. **Adaptive** practice favors unfamiliar and difficult positions. Both modes support optional **out-of-book deviations**.

### Design principles

- **Standard chess only:** no fairy pieces, no custom rules.
- **100% browser-only (zero server required):** parsing, repertoire storage (`IndexedDB` + `localStorage`), drill scheduling, Stockfish, and optional Maia-3 all run locally in the browser. No Redis keys or backend API routes are needed for v1.
- **Cold start** — Lichess blitz loads one local table for the selected rating band. Maia-3 downloads once if a position needs fallback, adaptive Elo weighting is on, or deviations are enabled. Stockfish loads only for deviations.
- **Plain, functional copy:** follow `AGENTS.md` product copy rules — literal controls ("Import PGN", "Start drill", "Out of book", "White", "Black"), no filler paragraphs or storage explanations.

---

## 2. Repertoire Import & Position Graph

### Supported sources

1. **Chessbook PGN (primary):**
   - File upload / drag-and-drop (`.pgn`) or paste into a text area.
   - Supports multi-game PGN files, headers (`[Event "..."]`, `[White "..."]`, etc.), `{comments}`, `; line comments`, NAGs (`!`, `?`, `!?`, `$1`–`$6`), and **arbitrarily nested RAV variations `(...)`**.
2. **Lichess Study URL:**
   - Accepts `https://lichess.org/study/<studyId>` (or bare 8-char study ID).
   - Fetches `https://lichess.org/api/study/<studyId>.pgn` directly from the browser (`https://lichess.org` is already granted in `app/utils/csp.server.ts`).
3. **Built-in Starter Repertoires:**
   - The **Starters** tab opens on a first visit. It offers the 2027 Black Two Knights & Budapest and White Scotch & Smith-Morra drills first (21 and 15 lines), then the corresponding full books (582 and 275 lines). Each Load button selects one color and edition.

### Color & line selection

- **Repertoire color (`white` | `black`):** auto-detected from branching structure (the side with mostly 1 move per node is the player's side; the side with multiple branches per node is the opponent's side), with an explicit **White / Black** toggle on import so the user can always override it.
- **Subtree / opening filter (optional before starting a run):** show top-level opening branches (e.g. first 2–4 plies with line counts, like `1. e4 c5 (34 lines)`, `1. e4 e5 (22 lines)`) as checkboxes so the user can drill either the full repertoire or one opening family.

### Transposition-aware graph (`app/features/openingBlitz/lib/pgnTree.ts`)

**Critical implementation note:** `chess.js` v1.4's `loadPgn()` discards `(...)` variations and only keeps the mainline. Do **not** rely on `chess.js`'s `loadPgn()` for parsing. Build a dedicated recursive-descent RAV PGN parser that uses `chess.js` strictly to validate and apply each SAN token at the current board state.

- **Position key:** normalize every FEN to its first 4 fields (`pieces + turn + castling + enPassant`), ignoring halfmove clock and fullmove number so transpositions merge cleanly.
- **Graph data structure:**

```typescript
export type Side = 'white' | 'black';

export interface RepertoireEdge {
  uci: string;            // e.g. "e2e4"
  san: string;            // e.g. "e4"
  nextKey: string;        // 4-field normalized FEN after move
  comment?: string;       // merged PGN {comment}, trimmed, capped at 280 chars
  nag?: string;           // optional symbol (!, ?, !?, etc.)
  lineCount: number;      // number of distinct leaf lines reachable through this edge
}

export interface RepertoireNode {
  key: string;            // 4-field normalized FEN
  fen: string;            // representative full FEN for display
  turn: Side;
  minPly: number;         // shortest ply depth from root (handles transpositions safely)
  edges: RepertoireEdge[];
}

export interface Repertoire {
  id: string;             // crypto.randomUUID()
  name: string;           // filename, study title, or user label
  side: Side;
  source: 'pgn' | 'lichess-study' | 'starter';
  rootKey: string;
  nodes: Record<string, RepertoireNode>;
  stats: {
    positionCount: number;      // player decision nodes
    lineCount: number;          // unique root-to-leaf lines
    maxDepthPlies: number;
  };
  createdAt: number;
}
```

- **Cycle safety:** transpositions can occasionally form loops in messy PGNs; line enumeration and drill stepping must track visited `PositionKey`s along the current path and stop if a key repeats.
- **Multiple player moves at one node:** if a repertoire includes more than one player move at the same `PositionKey`, **any** listed move is accepted as correct; the drill continues down whichever branch the player chose.

### Client-side persistence

- Store compiled `Repertoire` graphs in **IndexedDB** (`opening-blitz-db`, object store `repertoires`) — Chessbook repertoires can reach 500 KB–2 MB, which would quickly exhaust `localStorage`.
- Store small UI preferences, active repertoire ID, and high scores / run history in `localStorage` (`openingBlitz:prefs`, `openingBlitz:history`).
- Support managing multiple saved repertoires (switch, rename, replace PGN, delete).

---

## 3. Shot Clock Drill & Mechanics

### Shot clock & strikes

- **Per-move shot clock:** a fixed `5 s`. The clock starts as soon as the opponent's move finishes animating and resets to full on every correct move.
- **3 strikes:** a wrong move or a shot-clock expiration costs **1 strike** and resets the current streak. The run ends on the **3rd strike** (or when the player clicks **End run**).
- **Scoring:** `+1` per correct repertoire move, times a **streak multiplier**: `×1` for the first 5 right in a row, `×2` for the next 5, and so on up to `×5` (from the 21st in a row). A miss resets it with the streak. Out-of-book calls (`+2`) and good off-book replies (`+1`) are multiplied too. The summary also shows lines completed, longest streak, accuracy `%` and median ms/move.
- **Leaderboard:** every finished timed run adds its points to an all-players total; a player who has chosen a username also adds them to their own total, ranked on a shared leaderboard. Usernames are case-insensitive and can't be renamed. Entering a name already in use signs this browser in to it (keeping the first spelling), so one player can use several devices; anyone who types a name can add points to it. Choosing one right after a run credits that run.

### Start point

- **Timed** runs are **Full Line** only: every line starts from move 1 (or the root of the selected opening filter) and plays through to a leaf. (An earlier *Branch Sprint* mode that jumped to a due decision point was dropped.)
- **Study** starts at a chosen move instead; see below.

### Study and due reviews

Spec: `docs/opening-training/study.md`. Code: `app/features/openingBlitz/lib/study.ts` (starting positions, answers, the line), `reviews.ts` (the schedule), `StudySettings.tsx` and `StudyArena.tsx`.

- **Study** is untimed and never posts a score. **Start at move** counts full moves on the player's side (White 5 is after Black's fourth move; Black 4 is after White's fourth), from the root FEN's own move number. `studyStarts` walks every path from the selected branches, one route per board per depth, stopping at repeated positions and after 200,000 steps; it offers the first player decision at or after the requested move, and when no line gets that far it shows the deepest one.
- A non-book move says try again; **Show move** draws the answer and its PGN comment. Only the first try at each position counts: later tries, and every answer on a **Retry position**, are logged as `assisted` and never move the schedule.
- **Review due** serves up to 10 due positions (oldest due first, then recent misses, then the weakest by practice stats) for one decision each. A first-try miss comes back once after three other positions, assisted.
- **Review cards** (`reviewCards` store, one per repertoire and position) record the accepted answers, interval level and due day. The first unassisted book answer in Study or a timed run enrolls a position for tomorrow. A first right answer when due steps the interval through 1, 3, 7, 14 and 30 days; a miss or a reveal resets it to 1 day; early right answers change nothing. Days are local calendar days. Replacing a PGN keeps cards whose position still has the same answers and drops the rest. Existing timed history isn't scheduled until the player chooses **Add previously practised positions**.
- Answers given when due record `recall` (days since the last scheduled answer, and the input mode); **Progress** shows them as **Scheduled recall**.

### Recognition

Spec: `docs/opening-training/recognition.md`. Code: `app/features/openingBlitz/lib/recognition.ts` (the cards, matching, order, scoring), `RecognitionSettings.tsx` and `RecognitionArena.tsx`.

- Eight curated cards in four pairs, four per color: the same idea on two similar boards, working on one and failing on the other. Each card has its route, book move, book reply and next move, three reasons (the right one, the other board's right one, and one that is false on both), an explanation, and for the failing boards the tempting move and its refutation. `tests/utils/openingBlitzRecognition.test.ts` checks every card against the full 2027 books; Stockfish 19 checked the tactical claims (noted in the source).
- A card is in the repertoire when its board has its book move; the others are offered behind **Include positions outside this repertoire**. The opening filter doesn't apply.
- A round: the move (no opening name, comments or move list until then), **What changed?** (shuffled, plus **Unsure**), then the next move after the book reply. When the first move wasn't the book's, the book move is shown first and the next move is practice only. The result shows the reason, the explanation, and the book line and the mistake to step through.
- Sessions are ordered from a seed: pairs shuffled, then one board of each pair before the other board of any, so two boards of a pair are as far apart as the session allows.
- Scores: moves, reasons and next moves, each over its own count; **Tactic found** (the book move on boards where it works); **False sacrifices** (the refuted move on boards that have one); **Pairs solved** (move and reason right on both boards). Rounds are logged as `recognition` answers, which never change practice stats or the review schedule.
- Not built yet: the blind monthly assessment, a 15-second target, and scheduling missed cards.

### Line selection & pacing

- Opponent replies animate rapidly (`180 ms`) with `lastMove` highlighted so the player stays in flow.
- **Adaptive scheduling**
  - Track lightweight per-position session stats in memory (and persist summary miss counts per `(repertoireId, positionKey)` in `IndexedDB`): `seen`, `missed`, `avgMs`.
  - Prioritize unvisited branches first in a run, then weight toward positions with higher miss rates or slower response times.
  - When **Weight replies by Elo** is enabled, multiply each opponent branch's selection weight by `Math.max(0.01, maiaProb(edge.uci, targetElo))` so common human replies at your Elo appear far more often than obscure sidelines.
- **Mistake & timeout handling:**
  - Playing an illegal move: prevented by Chessground legal move destinations.
  - Playing a legal non-book move or letting the shot clock hit `0.0 s`:
    - Costs **1 strike** and resets the current streak.
    - Pause the shot clock, reset the board piece (`resetKey`), flash a brief red indicator, draw a green arrow for the book move (and show the PGN `{comment}` if present), and let the player physically play the revealed move to advance (no second strike on the same position).
    - If that was strike 3, the answer is still shown the same way; playing it ends the run and opens **Run Summary** (the missed position is recorded). Off-book strike 3 (a deviation timeout or a graded blunder) shows its feedback for the usual post-miss pause, then ends the run.
### Input modes (Board vs. Type Notation)

- **Board** *(default)*: drag-and-drop or click-to-move on `Chessboard.tsx` (with auto-queening on promotion).
- **Type Notation (SAN variant):** trains board coordinates and algebraic notation simultaneously by replacing piece dragging with a keyboard move input (`e4`, `Nf3`, `Bxf7+`, `O-O`, etc.):
  - The board runs with `movable={false}` so the player cannot drag/click pieces to move; opponent moves and accepted typed moves still animate normally on the board.
  - **Forgiving SAN parser (`app/features/openingBlitz/lib/sanInput.ts`):**
    1. Trim whitespace and strip trailing `+`, `#`, `!`, `?`.
    2. Normalize `0-0` / `0-0-0` (and lowercase `o-o` / `o-o-o`) to `O-O` / `O-O-O`.
    3. Try exact SAN match against `chess.moves({ verbose: true })` (with `+`/`#` stripped).
    4. If no exact match and input starts with lowercase `n`, `r`, `q`, `k` (never pawn files), retry with uppercase first letter (`nf3` → `Nf3`, `qxd5` → `Qxd5`).
    5. If input starts with lowercase `b`: only retry as `B...` if it is **not** a legal pawn move (so `b4` and `bxc3` stay pawn moves, while `bc4` resolves to `Bc4` and `bxf7` resolves to `Bxf7`).
    6. Also accept UCI coordinate input (e.g. `e2e4`)? **No** — keep it SAN-only so the player practices real algebraic notation and piece+square coordinates.
  - **Keyboard ergonomics:**
    - Input stays focused automatically across every turn; press `Enter` to submit, `Escape` to clear.
    - When **Out-of-book deviations** are enabled, `Space` triggers **Out of book** only when the input box is empty (or via clicking the button).
  - **Typo vs. wrong move handling:**
    - **Not a legal move** (typo like `Nff3` or `e9`): show an inline `"Illegal move"` shake and select/clear the input **without charging a strike** (the shot clock keeps running).
    - **Legal non-book move** (e.g. typed `Nc3` when book is `Nf3`): counts as a normal miss (**1 strike**), pauses the shot clock, draws the green hint arrow, and shows the book SAN so the player types the correct move to advance.
  - The shot clock is the same `5 s` as on the board.

---

## 4. Optional Maia-3 & Stockfish Features

Both features live behind clean toggles in the drill setup panel and are **off by default** so first-time users start drilling with zero download wait:

### A. Opponent replies

**Lichess blitz** is the timed default. At each opponent choice, divide each eligible move’s count by the sum of the eligible counts. An 80/20 split stays 80/20 on every visit, regardless of previous answers. Sampling is independent, so short runs will vary. Selected opening prefixes also use those probabilities, counting each distinct reply once. Player moves in a prefix are chosen uniformly. Study, Recognition and missed-position review keep their own scheduling.

Statistics by [MyChessLab](https://mychesslab.uk/open-data), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [1.0.19 dataset](https://huggingface.co/datasets/mychesslab/open-chess-evals/tree/f5e7175b4b9d910f0d08240ae095a98617e0e9d4) covers November 2024 through October 2026. Both players must be in the selected rating band. The generator selects the combined Lichess blitz counts, joins the move and position tables and saves only four-field FEN, UCI move and game count. Each band includes the 20,000 most played positions with at least two published moves (or all if fewer), plus available positions from the bundled books. The browser fetches one gzipped JSON file from the site before play. No explorer login or per-move request is needed.

To regenerate, install `duckdb huggingface_hub chess` in a Python 3.11+ virtual environment and run `python3 scripts/generate-opening-frequencies.py`. The script verifies the pinned Parquet files in `~/.cache/tylerbarron-opening-blitz`. Keep the nine generated files in `app/features/openingBlitz/lib/frequencies/` together. When updating the snapshot, update the revision, both checksums and the dates here.

MyChessLab omits counts below five. If any eligible reply lacks a count, use Maia’s probabilities for that entire choice, with no practice multipliers or probability floor. If Maia is unavailable, draw uniformly there. Covered positions still use their counts. **Adaptive** keeps the earlier practice weighting, including the option to turn off Elo weighting. Existing users who turned off Elo weighting keep Adaptive with Maia off. Other existing settings default to Lichess blitz.

- **Opponent Elo** spans 600–2600 in steps of 100 and defaults to 1500. **Weight replies by Elo** applies only to Adaptive.
- Runs Maia-3 locally via the shared browser worker (see Section 6).
- Lazily computes and caches `(positionKey, elo) -> Record<uci, prob>` in memory (and optionally `IndexedDB`) for opponent decision nodes with `edges.length > 1`. Shows a small progress indicator on first load of the 44 MB model (or instant ready if already cached from Marginal Maia Mentor).

### B. "Out of Book" Deviations
- Toggle: **Include out-of-book deviations** (frequency slider or toggle, default `15%` of lines when enabled; requires Maia-3 + Stockfish).
- On a deviation line, at an opponent node with at least 1 ply already played, query Maia-3 at `targetElo` and pick the highest-probability legal move **not** in the player's repertoire (`prob >= 0.08`).
- When the opponent plays that off-book move:
  - The player can click **Out of book** (shortcut: `Space`) to call the deviation cleanly (+2 bonus points, immediate feedback showing the deviation move and Stockfish's top reply).
  - Or the player can simply play a move on the board: Stockfish (depth `10`–`12`, single quick check) grades the move against the best move using `app/utils/chess/winChance.ts`.
    - If win-chance loss `<= 5%`: accepted as **"Good off-book move"** (+1 point).
    - If win-chance loss `> 5%`: flagged as **"Opponent left book — blunder"** (catches blind autopiloting of a memorized move that no longer works!) and shows Stockfish's best move.
  - Pressing **Out of book** when the opponent is actually **still in book** counts as a miss/strike (`"Still in book"`).

---

## 5. User Interface & Screens

### 1. Setup / Library View (when no drill is active)
- **Header:** **Opening Blitz** + one-line subtitle (*"Study opening lines or drill against the clock."*).
- **Repertoire selector / Import panel (`Panel`):**
  - Tabs: **Import PGN** (dropzone + paste box + color toggle + name input), **Lichess Study** (URL input + fetch button), **Starters** (1-click built-in repertoires).
  - Saved repertoires list: name, color badge, line/position counts, best score, **Select** / **Delete** actions.
- **Drill settings panel (`Panel`):**
  - Mode (`Timed` | `Study`), saved with the other settings.
  - Input mode (`Board` | `Type Notation`).
  - A line stating the rules: `5 s per move · 3 strikes · ×5 max multiplier`.
  - Optional opening branch filter (collapsible list of top-level variations with checkboxes).
  - **Opponent** options include Lichess blitz, Adaptive, opponent Elo and out-of-book deviations.
- **Leaderboard panel (`Panel`)**, under the settings and beside the run summary: the all-players total, the top 20 totals (your row highlighted, and added below if you're outside it), and a **Username** field until one is saved.
  - Primary CTA: **Start drill**.

### 2. Active Drill View
- Two-column desktop layout (`lg:grid-cols-[minmax(0,1fr)_340px]`), stacked on mobile:
  - **Left column:**
    - Top bar: large tabular-nums shot clock (`font-mono`, e.g. `4.2s` + subtle progress bar), score (`18 moves`), `Streak 12`, remaining strikes (`●●○`), and **End run** button.
    - Board (`Chessboard.tsx`, `orientation={repertoire.side}`, `playableColor={repertoire.side}`, `movable={inputMode === 'board'}`, `animationDuration={180}`).
    - In **Type Notation** mode: focused move input bar directly under the board (`font-mono`, placeholder `e4, Nf3, O-O`, **Play** submit button for mobile keyboards, inline `"Illegal move"` feedback).
    - The line's moves: on desktop a numbered two-column list (White, Black) in the side panel, as Lichess shows it, with the current move highlighted and the list kept scrolled to it; on phones a compact strip below the board (`1. e4 c5 2. Nf3 d6 3. d4 ...`).
  - **Right column (`Panel`):**
    - Current opening label / branch depth.
    - Feedback area: plain verdict (`Correct`, `Missed — try Nf3`, `Out of book`), PGN `{comment}` if the current/missed node has one, and **Out of book (`Space`)** button when deviation mode is active.
    - Live run metrics: accuracy `%`, median ms/move, lines completed.

### 3. Run Summary View
- Final score (moves solved + lines completed), accuracy `%`, average time per move, longest streak, and personal best badge if beaten.
- **Missed positions list:** every missed position from the run with its SAN line, what you played, what your book recommends, and a **Practice misses** button that launches an untimed quick review of just those missed positions!
- **Drill again** and **Change settings** buttons.

---

## 6. Architecture & Shared Chess Plumbing

### Shared Maia-3 refactor (important!)

Right now `MaiaEngine`, `maiaEncoding`, and `device` live under `app/utils/maiaDrills/`. To avoid duplicating 500+ lines of ONNX worker code across projects:

1. Move `maiaEngine.ts`, `maiaEncoding.ts`, and `device.ts` to `app/utils/chess/maia/` (or keep them canonical there and re-export from `app/utils/maiaDrills/` so Marginal Maia Mentor needs zero behavior changes).
2. **Preserve `MODEL_CACHE = 'maia-drills-models-v1'`** and the pinned `MAIA_MODEL_REVISION` (`923df9a2e9396b168bb858ebbd5e5b76bc`). Any visitor who already downloaded Maia-3 on `/marginal-maia-mentor` will get instant cache hits on `/opening-blitz`.
3. **CSP & full-page-load rule (load-bearing!):**
   - Add `'/opening-blitz'` to `EVAL_PAGES` in `app/utils/csp.server.ts` so `onnxruntime-web`'s WebGPU build has `'unsafe-eval'`.
   - Copy the exact `loader` + `clientLoader` + `shouldRevalidate` pattern from `app/routes/maiaDrills.tsx` into `app/routes/openingBlitz.tsx` so client-side navigation into `/opening-blitz` forces a real document load with the right CSP header.
   - Never import `MaiaEngine` or `Stockfish` at module scope of an SSR file — dynamically import them inside client hooks/handlers so `npm run test:deploy` (Googlebot SSR check) stays clean.

### Reusable modules already in the repo

- Board: `app/components/Chessboard.tsx`
- Chess helpers: `app/utils/chess/moves.ts` (`parseUci`, `uciArrow`), `app/utils/chess/stockfish.ts`, `app/utils/chess/winChance.ts`, `app/utils/chess/evaluation.ts`
- Shared UI: `Navbar`, `Footer`, `Button`, `Panel`, `Notice`, `Field`, `Dialog`, `Timer`
- Shared hooks: `useNow`, `useStoredValue`, `useWindowEvent`

### New files to create

```text
app/
  routes/
    openingBlitz.tsx                           # Page route: loader/clientLoader/meta/links + composition
  features/openingBlitz/
    components/    # Setup, drill, recognition, study, progress and leaderboard views
    hooks/         # Repertoire management, run state, engines, logging and leaderboard polling
    lib/           # Repertoire graphs, PGN worker, drill rules, scheduling and browser storage
      repertoires/ # Starter and full PGNs
    server/        # Redis leaderboard and DynamoDB practice log
  routes/api/openingBlitz/  # HTTP actions and loaders
  hooks/usePracticeSync.ts  # Shared with Beyond the Book
  utils/chess/              # Shared Maia and Stockfish engines
scripts/journeys/opening-blitz.mjs             # verify journeys; notes in .claude/skills/verify-page/features/opening-blitz.md
```

---

## 7. Edge Cases & Constraints

- **Large Chessbook exports:** a full Chessbook repertoire can have 1,000–5,000 moves and deep nested `(...)` variations. Parsing should run synchronously only if fast (< 100 ms) or chunk/yield cleanly so the UI doesn't freeze; cap single import at `5 MB` raw PGN with a clear validation message.
- **Malformed PGNs / unsupported variants:** if a PGN contains Chess960 / non-standard `[FEN "..."]` starting positions or unparseable SAN tokens, report the exact line/move error clearly rather than failing silently. (Support standard `[FEN "..."]` if valid, otherwise default to startpos.)
- **Clock fairness:** pause the countdown clock while waiting on Stockfish/Maia async inference (e.g. grading an off-book move or fetching Maia weights) so hardware speed never penalizes the player's score.
- **Private browsing / unavailable IndexedDB:** fall back gracefully to in-memory repertoire state for the current session with a brief inline `Notice`.
- **Handheld devices:** inherit `isHandheld()` from the shared Maia helper (CPU WASM fallback on phones/tablets so iOS Safari never OOM-kills the tab).

---

## 8. Repo Integration & Verification Checklist

Every item below is enforced by CI or repo conventions (`AGENTS.md`, `docs/code-standards.md`):

- [x] Add `route('opening-blitz', 'routes/openingBlitz.tsx')` to `app/routes.ts`.
- [x] Add `'/opening-blitz'` to `EVAL_PAGES` in `app/utils/csp.server.ts` and implement the `loader` + `clientLoader` + `shouldRevalidate` pattern in `app/routes/openingBlitz.tsx`.
- [x] Add project entry to `app/utils/projects.ts` (`category: 'chess'`).
- [x] Add `'opening-blitz'` scope to `commitlint.config.js`.
- [x] Add share card entry in `app/utils/projectCards.json` (`theme: "chess"`, opening FEN + arrows) and run `python3 scripts/generate-og-image.py`, committing the generated PNG in `public/images/og/`.
- [x] Add a `## /opening-blitz` section to `docs/feature-map.md`.
- [x] Follow `docs/code-standards.md`: zero `useEffect` directly in components (`local/effects-in-hooks`), no banned `eslint-disable`, `font-neo` / `font-mono`, explicit TypeScript interfaces, no `any`.
- [x] Unit tests:
  - `tests/utils/openingBlitzPgnTree.test.ts`: nested RAV variations `(...)`, sibling variations, `{comments}`, `; comments`, NAGs, multi-game PGNs, transpositions merging to one `PositionKey`, cycle prevention, color auto-detection, Chessbook-formatted PGN fixture, malformed PGN errors.
  - `tests/utils/openingBlitzScheduler.test.ts`: Full Line starts, opening branch filtering, miss weighting, Maia probability weighting, multiple valid player moves at one node.
  - `tests/utils/openingBlitzFrequencies.test.ts` checks proportional draws, filtered starts, fallback decisions, saved defaults and the generated tables.
  - `tests/utils/openingBlitzSanInput.test.ts`: exact SAN, stripped `+`/`#`, castling `0-0`/`o-o`, lowercase piece letters (`nf3`), ambiguous `b` (`b4` pawn vs `bc4` bishop), illegal moves rejected without throwing.
  - `tests/utils/openingBlitzDeviation.test.ts`: off-book move selection (excludes repertoire moves, respects probability floor) and win-chance grading threshold.
  - Existing `maiaDrills` unit tests still pass after extracting shared Maia utilities.
- [x] Add a runnable verification journey under `.claude/skills/verify-page/features/opening-blitz/` covering starter repertoire load, PGN paste import, completing a shot-clock drill in both **Board** and **Type Notation** modes (correct move + wrong move feedback + summary), and mobile layout.
- [x] Run and pass: `npm run typecheck`, `npm run lint`, `npm test`, `npm run check:og`, `npm run test:deploy`, `npm run verify -- --route /opening-blitz`, and `npm run verify -- --journey opening-blitz`.

---

## 9. As built: differences from this spec

- **Shared engines:** `maiaEngine.ts`, `maiaEncoding.ts` and `device.ts` moved to `app/utils/chess/maia/` (no re-exports; every import was updated), and `stockfishPool.ts` moved to `app/utils/chess/` since both tools use it now. `MODEL_CACHE` and the model revision are unchanged, so a model cached by Marginal Maia Mentor is reused.
- **Starters:** The four 2027 PGNs load on demand through the import worker. Each has its own saved copy, progress and best score. Give new editions fresh IDs so older saved copies, including any replaced PGNs, stay available. Update the line counts in `starters.ts` and check the parser tests and `starter-load` journey when updating a book.
- **Journeys** live in `scripts/journeys/opening-blitz.mjs` (where the runner looks), with the feature notes in `.claude/skills/verify-page/features/opening-blitz.md`: `starter-load`, `paste-and-drill` (Board) and `type-notation`.
- **Deviations:** on a deviation line (15%), the opponent tries to leave the book from its 1st, 2nd or 3rd move of the line (chosen at random), and keeps trying at later moves if Maia has no off-book move at ≥ 8%. A blunder against a deviation, and running out of time after one, cost a strike; the line then ends. Off-book misses are listed in the summary but not in Practice misses, since they aren't repertoire positions.
- **Practice misses** records misses without strikes, so its summary shows "right first time".
- **Large PGNs** are parsed in a Web Worker (`pgn.worker.ts`, falling back to the main thread), so the page never freezes. chess.js costs ~50 µs a move, and moves already seen from the same position come from a cache, so multi-game files that repeat openings (Lichess studies) parse quickly.
- **Out-of-book feedback** shows Stockfish's top reply (all legal moves at depth 10) when the call is right; grading uses the same search.

- **Third strike:** the answer is still shown (green arrow, comment); playing it ends the run. Off-book third strikes show their feedback for the post-miss pause, then end it.
- **Opening names:** the drill panel's title bar shows the name and ECO code of the line's latest named position (Lichess's CC0 [chess-openings](https://github.com/lichess-org/chess-openings) list, matched by position, so transpositions are named too). The table is `app/features/openingBlitz/lib/openingNames.json` (~70 KB gzipped, its own chunk), regenerated by `node scripts/generate-opening-names.mjs`.
- **Clock and start (December 2026)** — the 3 s / 10 s clocks and Branch Sprint were removed, leaving a fixed 5 s clock and Full Line.
- **Leaderboard:** `app/features/openingBlitz/server/leaderboard.server.ts` (Redis: `openingBlitz:total`, `:runs`, the `:totals` sorted set, `:name:<lowercase>` claims, `:token:<sha256>` → username, and `:unclaimed:<id>` for a run posted before a name, kept an hour) behind `/api/openingBlitz/{player,run,leaderboard}`. The browser keeps `{ username, token }` in `localStorage` (`openingBlitz:player`). Runs are scored in the browser, since repertoires never leave it, so the server only rejects impossible runs (more right answers than attempts, more points than the multiplier allows, over 5,000 answers) and rate-limits by address (120 runs and 10 usernames an hour). The token is sent in the POST body because CloudFront doesn't forward `Authorization` headers it doesn't key the cache on.
- **Clock bar and line changes:** the shot-clock bar is drained by the browser (a Web Animation from the clock's start to its deadline), so it moves every frame; the tenths readout ticks at 10 Hz. When a line ends without a miss the board dims and the panel says "Line complete"; the next line's pieces slide back over 400 ms (`RESET_ANIMATION_MS`, against 180 ms for a reply), and its clock, or the opponent's first move, waits until they've landed. After a miss the board isn't dimmed, so the answer stays readable.
- **Progress:** a Progress view (from Drill settings or the run summary) reads the per-position stats. It groups the repertoire's positions by opening family (the Lichess name before the colon) and grades each on its positions' last 5 answers (`RECENT_ANSWERS` in `stats.ts`; lifetime totals are kept too), so early misses stop counting once a position is learned; the practice weighting reads the same window. Grades: *new* under 3 answers, *weak* under 70% right, *shaky* under 90% or slower than 2.5 s on average, otherwise *strong* (ready for deeper lines). *Weakest positions* lists up to 10 positions seen at least twice with a miss or a slow average, ranked by recent miss rate plus a time penalty, with the line and book move; *Practice these* drills them untimed. Stats stay per browser, so a phone and a desktop keep separate progress. A book's only first move (1.e4 in a one-move White book, `isForcedStart` in `stats.ts`) is asked and scored like any move and kept in the answer log, but updates no stats, makes no review card and isn't counted in Progress: every line starts with it, so it said nothing about recall and inflated accuracy by about a fifth. The board-coordinates toggle was removed.
- **Combined practice log.** In the leaderboard, select **Change username** if needed, then **Sync practice** once per browser. This includes prior practice in that browser regardless of its previous leaderboard name. Old scores stay under their original name. Anyone who enters the name can upload and download history. **Pause sync** stops uploads. Resuming sends outstanding entries. Progress, review scheduling and the existing per-book export remain local.
- **Upload and export.** IndexedDB v5 indexes existing runs and answers in `practiceChanges`. New changes and the corresponding local records commit together. The browser also copies saved Beyond the Book games (up to 50 at opt-in) to `practiceGames`. Each username has an acknowledged cursor. The browser retries on reconnect or reopening either game. The practice endpoint derives the username from the leaderboard token. Conditional writes deduplicate retries by run phase, answer (run ID plus local answer key) or game ID. **Download combined log** saves version 2 JSON with all runs, answers and games in chronological order within each list, including device IDs. New runs include book name, side and a hash of the move graph. Older runs retain their original repertoire ID and answers because their historical PGN cannot be reconstructed.
- **Answer log:** every answer in every run, timed or practice, is logged in IndexedDB (`answers`, `runs`; database version 5), so reports can be built later without losing history. An answer records when it was given, the position key and the moves to it, book or off-book, the outcome (right, wrong, time, or unchecked when Stockfish couldn't grade), what was played, the right moves, the time from the clock starting (null untimed), points and the streak before it. A run records its settings, whether the engines loaded, start and end times and its totals; it's written when it starts, and its answers as they're given, so a run left mid-way keeps them. Playing a move after it's been revealed isn't an answer. **Download data** in Progress saves the repertoire's runs, answers and per-position stats as JSON (`exportLog.ts`, `version: 1`). Deleting a repertoire deletes its local log. Uploaded copies remain in the combined log. Version 3 migrates earlier progress to one row per repertoire and position. Each timed book answer and its position update share one IndexedDB transaction. Untimed and off-book answers still go into the log without affecting progress.

- **Run settings and timing** are fixed at the start of each drill. Inputs at or after the deadline count as timeouts even when the timer callback is delayed. In Board mode, promotion buttons below the board offer every legal choice. Moving the pawn on the board still promotes to a queen.
- **Score retries** use a run ID. Redis keeps the receipt and any anonymous claim ID for an hour. The page holds failed submissions in memory and offers a retry within 55 minutes. A username can claim the latest anonymous run once posting completes.
