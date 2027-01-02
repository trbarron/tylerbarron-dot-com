# Opening training · 2027 roadmap

**December 2026.** The first releases of the first three deliverables below were built; repertoire analytics was not. Recognition was removed the same month because it went unused, and Beyond the Book was removed in January 2027. Each spec's **Status** line says what is left. [Opening Blitz](../opening-blitz.md) describes the drill as built.

## What should improve?

A player can remember a move and still miss its purpose. Consider this Scotch Gambit position.

`1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Bc4 Bb4+ 5.c3 dxc3`

The repertoire asks for **6.bxc3**. The pawn on c3 attacks the bishop on b4. If the bishop retreats to c5, White can play **7.Bxf7+ Kxf7 8.Qd5+**, forking king and bishop. If it retreats to a5, White can castle. The opening name and the remembered recapture are identical. The bishop’s new square changes White’s plan.

Use this example throughout development. Can the player recall the recapture after a week, explain the tempo, choose the right continuation, and play on against a defense they have never seen?

## Build order

| Order | Deliverable | Player action | Evidence to collect |
|---|---|---|---|
| 1 | [Opening Blitz study and review](study.md) | Start on move five, study a mistake, come back when due | First unassisted answer after a delay |
| 2 | Recognition in Opening Blitz (removed) | Compare similar positions and name the decisive difference | Opportunities taken and unsound sacrifices avoided |
| 3 | Beyond the Book (removed) | Play five more moves against Maia | Where the player lost an advantage or missed a defense |
| 4 | [Repertoire analytics](analytics.md) | Compare practice with real games and choose the next lesson | Repeated gaps, clock use and quality after leaving theory |

Start with **one small release**. Add untimed Study with a starting move and whole-line review. Next add the due queue. Keep both in Opening Blitz because they use the same repertoire and move input. Recognition needs authored examples, so build it after Study works. Beyond the Book gets a separate game because multiple sound moves can succeed and play continues outside the PGN. Start analytics as a report accessible from Progress. Add a separate destination only if players need to compare multiple repertoires at once.

## Foundations at the time of planning

- Opening Blitz already imports PGNs and studies, merges transpositions, filters branches, supports board and SAN input, weights replies with Maia and grades one out-of-book response. Recent performance affects practice weights. Players can revisit misses and export their data.
- The 2027 starters have 79 White and 96 Black decisions. Their full books contain 487 and 922 respectively. Starter positions overlap the full editions. Keep the short books first and use the full ones for explanations and examples. Never enroll an entire full book automatically.
- Marginal Maia Mentor already compares human-like moves with engine evaluations. Reuse the browser-side game readers and evaluation utilities where appropriate. The new tools should work with local files and no account.
- Leave the timed Full Line rules, personal bests and leaderboard intact. New practice activities are local, single-player and unranked. No new server, paid service or hosted language model is required. First-time engine downloads and optional public game imports need a connection.

## Shared decisions for all four builds

1. Use standard legal chess. Keep a full starting FEN and the played path for replay, turn numbering and draw rules. Use the same four-field position key as Opening Blitz for matching. Normalize via chess.js, including legal en passant and castling rights. Compare moves in UCI and display SAN.
2. Keep one immutable snapshot of the selected repertoire per session. Identify a decision by saved repertoire ID, side and position key. Store its sorted accepted moves. On PGN replacement keep matching decisions, retire missing ones and reset scheduling for changed answers. Historical events keep the old answers. Never merge separate books’ progress silently.
3. Record a stable session and event ID, UTC time, activity, repertoire and revision, position and path, input mode, first answer, outcome, elapsed decision time if measured, help used and any engine settings. Record the first attempt before showing feedback. A correction, a pass, a timeout and an illegal notation attempt have different meanings. Keep score dimensions separate.
4. Use IndexedDB for local practice and a versioned export. Keep old v1 Opening Blitz logs readable. Missing activity data stays unknown. Preserve existing personal imports and history through upgrades. Allow deleting practice records. No raw games, annotations or free-text explanations go to the leaderboard.
5. Use the shared Chessboard, SAN input, PGN graph and browser Maia and Stockfish utilities. Keep workers lazy, cancel stale replies on restart, and test both orientations, keyboard input and phone widths. Fixtures should be synthetic or taken from the bundled repertoire. Keep personal game exports outside the repo.

## Pilot and decision rule

For four weeks, keep the core PGNs stable. Take a ten-position baseline before instruction. Retest with six repeated positions and four different ones after a month. Record correct move, relevant cue and sound reply separately. Compare first attempts on the repeated positions and report the fresh examples separately. Record clock at move 20 and enjoyment on a 1–5 scale in real games. Keep blitz and longer games separate.

A 25-minute session can fit five minutes of recall, five of recognition, ten of continuation play and five reviewing one game. Until each feature ships, substitute untimed analysis, the existing assessment cards and a practice board. Do not delay playing games.

- If entry moves are missed, schedule the earlier position.
- If the move is right but the reason is wrong, assign a contrasting pair.
- If understanding is sound but the next few moves deteriorate, replay from the decision against Maia.
- If a reply recurs outside the short PGN, look in the full book before proposing an extension.

Treat the schedule, session sizes and engine cutoffs below as pilot defaults. Avoid a single mastery score. A month without a specific trap is missing evidence of recognition.

## Release checklist

Each implementation gets tests for its acceptance examples and an affected desktop and phone journey. Run the route checks, update the feature map and journey ownership, and include PR screenshots for visible changes. Re-run mutation checks for covered state transitions. Register a separate game in the site catalog, routes, share cards and commit scopes when that game is built. Keep planned features out of the live feature map until then.
