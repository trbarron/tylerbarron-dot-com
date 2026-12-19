/**
 * Property tests for Beyond the Book's game state machine, sampling, move review
 * grading, and saved-game history.
 *
 * tests/mutations/beyondTheBook.mjs injects plausible bugs into game.ts and
 * requires this suite to catch every one.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  KEEP,
  MOVES,
  SCENARIOS,
  addMove,
  addSaved,
  newGame,
  next,
  parseGames,
  playerMoves,
  replay,
  resign,
  review,
  sample,
  type SavedGame,
  type Scores,
} from '~/utils/beyondTheBook/game';

describe('Beyond the Book game.ts properties', () => {
  it('random legal move sequences stop on the 5th player move (or earlier terminal) and ignore illegal UCI moves', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SCENARIOS),
        fc.array(fc.nat(100), { minLength: 12, maxLength: 16 }),
        (scenario, picks) => {
          let game = newGame(scenario, 1600, '  develop pieces  ', 'first', 1_700_000_000_000);
          expect(game.plan).toBe('develop pieces');

          // Illegal move never mutates game
          expect(addMove(game, 'a1h8', 'player', 1)).toBe(game);

          for (let i = 0; i < picks.length; i++) {
            const turn = next(game);
            if (turn === 'over') break;
            const chess = replay(game);
            const legal = chess.moves({ verbose: true });
            expect(legal.length).toBeGreaterThan(0);
            const chosen = legal[picks[i] % legal.length];
            const uci = chosen.from + chosen.to + (chosen.promotion ?? '');
            const at = 1_700_000_000_000 + (i + 1) * 1000;
            game = addMove(game, uci, turn, at);

            expect(playerMoves(game)).toBeLessThanOrEqual(MOVES);
            if (playerMoves(game) === MOVES) {
              expect(game.result).not.toBeNull();
              expect(game.endedAt).toBe(at);
              expect(next(game)).toBe('over');
            }
          }

          // Once over, resign is a no-op; if still active, resign finishes the game.
          const beforeResign = game;
          const afterResign = resign(game, 9_999_999);
          if (beforeResign.result) {
            expect(afterResign).toBe(beforeResign);
          } else {
            expect(afterResign.result).toEqual({ kind: 'resigned' });
            expect(afterResign.endedAt).toBe(9_999_999);
            expect(next(afterResign)).toBe('over');
          }
        },
      ),
      { numRuns: 20 },
    );
  });

  it('sample() always selects an existing move (or null iff empty) and never picks zero-probability moves when positive ones exist', () => {
    expect(sample([], () => 0.5)).toBeNull();

    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            { weight: 1, arbitrary: fc.constant(0) },
            { weight: 2, arbitrary: fc.double({ min: 0, max: 1, noNaN: true }) },
          ),
          { minLength: 1, maxLength: 12 },
        ),
        fc.oneof(
          { weight: 1, arbitrary: fc.constant(0) },
          { weight: 3, arbitrary: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }) },
        ),
        (probs, r) => {
          const predictions = probs.map((prob, i) => ({ uci: `m${i}`, prob }));
          const chosen = sample(predictions, () => r);
          expect(chosen).not.toBeNull();
          const entry = predictions.find((p) => p.uci === chosen);
          expect(entry).toBeDefined();
          if (probs.some((p) => p > 0)) {
            expect(entry!.prob).toBeGreaterThan(0);
          }
        },
      ),
    );
  });

  it('review() enforces acceptable <= graded <= playerMoves, identifies largest player loss, and isolates opponent gifts', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SCENARIOS),
        fc.array(fc.nat(100), { minLength: 6, maxLength: 10 }),
        fc.array(fc.option(fc.integer({ min: -500, max: 500 }), { nil: null }), { minLength: 12, maxLength: 12 }),
        fc.array(fc.integer({ min: -500, max: 500 }), { minLength: 12, maxLength: 12 }),
        (scenario, picks, playedScores, bestScores) => {
          let game = newGame(scenario, 1500, '', 'first', 1_700_000_000_000);
          for (const pick of picks) {
            const who = next(game);
            if (who === 'over') break;
            const legal = replay(game).moves({ verbose: true });
            const chosen = legal[pick % legal.length];
            game = addMove(game, chosen.from + chosen.to + (chosen.promotion ?? ''), who, 1_700_000_001_000);
          }

          const scores: (Scores | null)[] = game.moves.map((m, i) => {
            const pScore = playedScores[i % playedScores.length];
            if (pScore === null) return null;
            const legal = new ChessFromFen(m.fen).legalUcis;
            const alt = legal.find((u) => u !== m.uci) ?? m.uci;
            const map: Scores = new Map([[m.uci, pScore]]);
            if (alt !== m.uci) map.set(alt, bestScores[i % bestScores.length]);
            return map;
          });

          const finalScores: Scores = new Map([['e2e4', 50]]);
          const rev = review(game, scores, finalScores);

          expect(rev.grades.length).toBe(game.moves.length);
          expect(rev.acceptable).toBeLessThanOrEqual(rev.graded);
          expect(rev.graded).toBeLessThanOrEqual(playerMoves(game));

          // Every gift must be an unacceptable opponent move
          for (const g of rev.gifts) {
            expect(g.by).toBe('opponent');
            expect(g.ok).toBe(false);
          }

          // largest equals the player's maximum positive loss (or null if none lost > 0)
          const playerGrades = rev.grades.filter((g): g is NonNullable<typeof g> => g !== null && g.by === 'player');
          const maxLoss = playerGrades.reduce((m, g) => Math.max(m, g.loss), 0);
          if (maxLoss === 0) expect(rev.largest).toBeNull();
          else {
            expect(rev.largest).not.toBeNull();
            expect(rev.largest!.by).toBe('player');
            expect(rev.largest!.loss).toBe(maxLoss);
          }

          // On-board terminal games clear endEval
          const boardTerminal = game.result !== null && !['resigned', 'complete'].includes(game.result.kind);
          if (boardTerminal) expect(rev.endEval).toBeNull();
        },
      ),
      { numRuns: 15 },
    );
  });

  it('addSaved() keeps newest first, deduplicates by game id, caps at KEEP, and parseGames() never throws', () => {
    const makeSaved = (id: string): SavedGame => ({
      game: { ...newGame(SCENARIOS[0], 1500, '', 'first', 1), id },
      engine: { maia: '3', stockfish: '18', depth: 12 },
      grades: null,
    });

    fc.assert(
      fc.property(
        fc.array(
          fc.integer({ min: 1, max: 80 }).map((n) => `g-${n}`),
          { minLength: KEEP + 5, maxLength: KEEP + 30 },
        ),
        (ids) => {
          let list: SavedGame[] = [];
          for (const id of ids) {
            list = addSaved(list, makeSaved(id));
            expect(list[0].game.id).toBe(id);
            expect(list.length).toBeLessThanOrEqual(KEEP);
            const listIds = list.map((x) => x.game.id);
            expect(new Set(listIds).size).toBe(listIds.length);
          }
        },
      ),
    );

    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (raw) => {
        expect(Array.isArray(parseGames(raw))).toBe(true);
      }),
    );
  });
});

import { Chess } from 'chess.js';

class ChessFromFen {
  legalUcis: string[];
  constructor(fen: string) {
    this.legalUcis = new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''));
  }
}
