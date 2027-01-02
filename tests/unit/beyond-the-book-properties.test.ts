/** Covered by tests/mutations/beyond-the-book.mjs (`npm run test:mutations`). */

import * as fc from 'fast-check';
import { winDrop } from '~/utils/chess/win-chance';
import { describe, expect, it } from 'vitest';
import {
  KEEP,
  MOVES,
  SCENARIOS,
  addMove,
  addSaved,
  endReviews,
  newGame,
  next,
  parseGames,
  playerMoves,
  replay,
  resign,
  review,
  settledGames,
  type Game,
  type SavedGame,
  type Scores,
} from '~/features/beyond-the-book/lib/game';

describe('Beyond the Book game.ts properties', () => {
  it('random legal move sequences stop on the 5th player move (or earlier terminal) and ignore illegal UCI moves', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...SCENARIOS),
        fc.array(fc.nat(100), { minLength: 12, maxLength: 16 }),
        (scenario, picks) => {
          let game = newGame(scenario, 1600, '  develop pieces  ', 'first', 1_700_000_000_000);
          expect(game.plan).toBe('develop pieces');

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

  it('review() enforces acceptable <= graded <= playerMoves, identifies largest player loss, and isolates opponent gifts', async () => {
    await fc.assert(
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

          // Each graded move is compared with a top-scoring move from the same position
          rev.grades.forEach((g, i) => {
            const mine = scores[i]?.get(game.moves[i].uci);
            if (mine === undefined) return expect(g).toBeNull();
            const top = Math.max(...scores[i]!.values());
            expect(scores[i]!.get(g!.best)).toBe(top);
            expect(g!.loss).toBeCloseTo(winDrop(top, mine));
          });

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

  it('addSaved() keeps newest first, deduplicates by game id, caps at KEEP, and parseGames() never throws', async () => {
    const makeSaved = (id: string): SavedGame => ({
      game: { ...newGame(SCENARIOS[0], 1500, '', 'first', 1), id },
      engine: { maia: '3', stockfish: '18', depth: 12 },
      grades: null,
    });

    await fc.assert(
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

    await fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (raw) => {
        expect(Array.isArray(parseGames(raw))).toBe(true);
      }),
    );
  });

  it('endReviews() settles every game without changing one already settled; settledGames() drops only those waiting', async () => {
    const entry = fc.record(
      {
        game: fc.nat().map((n): Game => ({ ...newGame(SCENARIOS[0], 1500, '', 'first', 1), id: `g-${n}` })),
        engine: fc.constant({ maia: '3', stockfish: '18', depth: 12 }),
        grades: fc.constantFrom<NonNullable<SavedGame['grades']> | null>(null, [], [null]),
      },
      { requiredKeys: ['game', 'engine'] },
    );
    await fc.assert(
      fc.property(fc.array(entry, { maxLength: 8 }), (list: SavedGame[]) => {
        const settled = settledGames(list);
        expect(settled).toEqual(list.filter((g) => 'grades' in g));
        const ended = endReviews(list);
        expect(settledGames(ended)).toEqual(ended);
        expect(ended.map((g) => g.game)).toEqual(list.map((g) => g.game));
        list.forEach((g, i) => expect(ended[i].grades).toEqual(g.grades ?? null));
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
