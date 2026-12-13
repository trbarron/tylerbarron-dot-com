# Opening Blitz · Recognition

[Roadmap](roadmap.md) · [Study](study.md) · [Beyond the Book](beyond-the-book.md)

**Status.** Practice mode and the first content pack are built (`docs/opening-blitz.md`, *Recognition*). Not yet: the blind assessment, the optional 15-second target and scheduling missed cards. Engine checks changed three claims below; see *Corrections from the engine check*.

**Question.** Can the player tell when a familiar tactic has stopped working? A correct move earns recall credit. Explaining why it works and seeing the next decision are separate skills.

## One round

1. Select **Recognition** and either all available themes or one theme. Present a legal board from the player’s side with the last move shown. Hide the opening name, engine, comments and solution. Allow move-list access after commitment.
2. Play or type a move. Practice defaults to untimed with an optional 15-second target. Record time to the first legal move separately from reasoning time. In assessment, lock that move before displaying any explanation choices.
3. Ask **What changed?** Offer three short choices about specific squares, defenders or lines. Include a plausible explanation that was true on a different board. Shuffle answer order. Allow **Unsure**.
4. Play the authored opponent response and ask for the follow-up on the board. If the first move did not lead to the authored position, show the reference move before this step in practice. In a blind assessment, collect the player's predicted reply and continuation first, then review alternative lines manually. Never apply a scripted reply to an incompatible board.
5. In practice, show the cue, demonstrate the tempting mistake and its refutation, then allow replay. Show a related position after at least two unrelated ones. In assessment, defer all feedback until the end. Preserve the unaided answer even after correction.

## First content pack

Author four pairs, eight positions total, split across both colors. Validate each example against the **full** 2027 books. Label any example outside the selected short book as extra material and require opt-in. The table is for authors. Hide its labels during play.

| Common start | First decision | Contrast | Lesson |
|---|---|---|---|
| `1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Bc4 Bc5 5.c3` | `5...dxc3 6.Bxf7+ Kxf7 7.Qd5+` | `5...Nf6 6.e5 d5 7.Bb5` | A knight on f6 can capture on d5. |
| `1.e4 d5 2.exd5 Qxd5 3.Nc3` | `3...Qa5 4.b4 Qxb4 5.Rb1` | `3...Qd6 4.Nf3 Nf6 5.d4` | On d6 the queen is outside the b-pawn’s attack. |
| `1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6` | `4.Nc3 Nxe4 5.Nxe4 d5` | `4.d3 Bc5 5.O-O d6` | On d3 the pawn can recapture. Only the first position offers the same knight fork. |
| `1.d4 Nf6` | `2.c4 e5 3.dxe5 Ng4` | `2.Nf3 g6 3.c4 Bg7` | The knight on f3 controls e5. The Budapest depends on move order. |

For the first pair, use this worked contrast. After **5...Nf6**, ask why **6.Bxf7+ Kxf7 7.Qd5+** fails. The correct cue is **the f6 knight guards d5**. Distractors include “the bishop on c5 has moved” and “the king can castle out of check.” Show **7...Nxd5** on the board. On the other board the g8 knight cannot do that. Include the recapture example in the roadmap as a follow-on lesson about gaining a tempo.

## Corrections from the engine check

Stockfish 19, depth 20–25, from the side to move:

- **Scotch, 5…Nf6.** `6.Bxf7+ Kxf7 7.Qd5+` is illegal: Black's pawn still stands on d4. The sacrifice simply loses a piece (about −4). The built card's cue is *the d4 pawn blocks the queen from d5*; the f6 knight covering d5 is the second reason, in the explanation. The starter PGNs' comment on 6.e5 ("would lose the queen after Qd5+ Nxd5") has the same mistake.
- **Scandinavian.** `4.b4` against …Qa5 is a level gambit (about 0.0), and the engine prefers `4.d4` by about 0.7 on both boards. The pair teaches that b4 gains time only when it hits the queen; the …Qd6 board has no tempting move, so it doesn't count toward false sacrifices.
- **Budapest.** `2…e5` against `2.c4` is a gambit (about +0.8 for White). Against `2.Nf3` it loses a pawn: `3.dxe5` (+2.7), and after `3…Ng4 4.h3` about +4.9.

## Content and scoring

Each card needs a stable ID and revision, pair ID, theme, side, source book, legal route to a decision key, accepted moves, cue choices and correct ID, opponent reply per covered answer, accepted continuations, explanation, and an optional tempting move with a verified refutation. Record whether the tactic works, fails or is merely an alternative. Check the authored route against the book and replay every side line with chess.js. Treat the engine as a check on tactical claims. A missing PGN edge alone cannot prove a move fails.

Award one point each for move, cue and continuation. Report each denominator, assistance and timeouts. If a player chooses another sound continuation, keep book recall separate and allow manual review of the idea. A revealed follow-up is practice only. A transposed board with the same cue counts once.

- **Opportunity taken** counts the intended tactic played on positive examples divided by positive examples attempted.
- **False sacrifice** counts the specific refuted sacrifice played on negative examples divided by eligible negative examples attempted. Count a correct rejection only for an accepted alternative. Track passes and unrelated errors separately.
- **Both sides solved** requires the correct move and cue on both boards in a pair, unaided. Report incomplete pairs separately.

Recognition may schedule its own missed cards using the review intervals. Keep the four-pair practice pack separate from the ten-position monthly assessment. Reserve the monthly test’s unseen examples from routine drilling where possible. Later themes include clearance, pins, overloaded defenders, compensation, central breaks and returning material.

## Acceptance examples

- A player who always sacrifices on f7 succeeds on one Scotch board and records a false sacrifice on the other. A player who always abstains misses the opportunity. Neither passes the pair.
- Choosing the right recapture with a wrong reason records move credit alone until the continuation is tested. An illegal SAN attempt never reveals the cue.
- A normal PGN with no matching cards remains usable in Study. Disable Recognition with an explanation if no curated cards match. Never invent a tactic from a comment.
- Test both board orientations, separated pairs, deterministic shuffling with a seeded random source, no hints before commitment and assessment reload without duplicate credit.
