// Maia (a 44 MB model) and Stockfish are replaced by scripted engines: the dev
// server's build reads window.__beyondTheBookFixture (app/features/beyond-the-book/lib/engines.ts).

import { readFile } from 'node:fs/promises';
import { movePiece } from '../lib/chessboard.mjs';
import { importLine } from './opening-blitz.mjs';
import { Chess } from 'chess.js';

const ROUTE = ['d4', 'Nf6', 'c4', 'e5', 'd5'];
// Black's five moves and Maia's replies between them.
const GAME = ['Bc5', 'Nc3', 'd6', 'e3', 'O-O', 'Nf3', 'Bg4', 'Be2', 'Nbd7'];
// Opening Blitz's importLine() saves this line as White, so Maia moves first after 3.Bb5.
const SAVED_ROUTE = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'];
const SAVED_GAME = ['a6', 'Ba4', 'Nf6'];
const key = (fen) => fen.split(' ').slice(0, 4).join(' ');

/** Scripted replies for every Maia turn, and scores that make …Bg4 the one bad move. */
function fixture(route = ROUTE, game = GAME, you = 'b') {
  const chess = new Chess();
  for (const san of route) chess.move(san);
  const replies = {};
  const scores = {};
  for (const san of game) {
    const fen = chess.fen();
    const yours = chess.turn() === you;
    const move = chess.move(san);
    const uci = move.from + move.to;
    if (!yours) replies[key(fen)] = uci;
    else scores[key(fen)] = san === 'Bg4' ? { [uci]: -150, a7a5: 20 } : { [uci]: 20 };
  }
  scores[key(chess.fen())] = { h2h3: 30 };
  return { replies, scores, final: chess.fen() };
}

const useFixture = (page, { replies, scores }) =>
  page.addInitScript(
    (f) => {
      window.__beyondTheBookFixture = f;
    },
    { replies, scores },
  );

export default {
  route: '/beyond-the-book',
  redis: true, // Opening Blitz's page loads its leaderboard.
  visits: ['/opening-blitz'],
  journeys: {
    /** A repertoire saved in Opening Blitz is a position to play here, until it is deleted there. */
    'saved-repertoire': async ({ page, step, open, expect }) => {
      await useFixture(page, fixture(SAVED_ROUTE, SAVED_GAME, 'w'));
      const moves = page.locator('[aria-label="Moves"]:visible');
      const position = (name) => page.getByRole('radio', { name: `Transition · ${name}` });
      const saved = (name) => page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });

      await step('Opening Blitz: save the same line as two repertoires', async () => {
        await open('/opening-blitz');
        for (const name of ['Ruy line', 'Old line']) {
          await importLine(page, name);
          await expect(saved(name)).toContainText('1 lines · 3 positions');
        }
      });

      await step('Beyond the Book offers both as positions', async () => {
        await open();
        await expect(position('Ruy line')).toBeVisible();
        await expect(position('Old line')).toBeVisible();
        await expect(page.getByText('A random line end, as White')).toHaveCount(2);
      });

      await step('Start from one: the saved line is played out and Maia moves first', async () => {
        await position('Ruy line').check();
        await page.getByRole('button', { name: 'Start' }).click();
        await expect(page.getByText('Move 1 of 5 · White · Maia 1500')).toBeVisible();
        await expect(moves).toHaveText('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
        await expect(page.getByText('Your move', { exact: true })).toBeVisible();
        await expect(page.locator('cg-board piece:not(.ghost)')).toHaveCount(32);
      });

      await step('Play a move and resign: the game is listed under the repertoire’s name', async () => {
        await movePiece(page, 'b5', 'a4');
        await expect(moves).toHaveText('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6');
        await page.getByRole('button', { name: 'Resign' }).click();
        await expect(page.getByText('Acceptable moves · 1 / 1')).toBeVisible();
        await page.getByRole('button', { name: 'New game' }).click();
        const recent = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Recent games' }) });
        await expect(recent.getByRole('listitem')).toHaveText(/^Transition · Ruy line\s*1 \/ 1 · Resigned$/);
      });

      await step('Opening Blitz: delete the other repertoire', async () => {
        await open('/opening-blitz');
        await saved('Old line').getByRole('button', { name: 'Delete' }).click();
        const dialog = page.getByRole('dialog', { name: 'Delete repertoire?' });
        await dialog.getByRole('button', { name: 'Delete' }).click();
        await expect(saved('Old line')).toHaveCount(0);
      });

      await step('Beyond the Book offers only the one that is left', async () => {
        await open();
        // Both come from one read, so once this one shows the other would too.
        await expect(position('Ruy line')).toBeVisible();
        await expect(position('Old line')).toHaveCount(0);
      });
    },

    /** A finished game is kept whether or not its review is, and the practice log gets its grades. */
    'unfinished-review': async ({ page, step, open, expect, redis }) => {
      await useFixture(page, fixture());
      const recent = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Recent games' }) });
      const button = (name) => page.getByRole('button', { name, exact: true });
      /** One move of the Budapest, then resign. */
      const playAndResign = async () => {
        await page.getByText('Declined · Budapest 3.d5').first().click();
        await button('Start').click();
        await expect(page.locator('cg-board piece:not(.ghost)')).toHaveCount(32);
        await movePiece(page, 'f8', 'c5', 'black');
        await expect(page.getByText('Move 2 of 5')).toBeVisible();
        await expect(page.getByText('Your move', { exact: true })).toBeVisible();
        await button('Resign').click();
      };
      const holdReview = () =>
        page.evaluate(() => {
          const { promise, resolve } = Promise.withResolvers();
          Object.assign(window.__beyondTheBookFixture, { hold: promise, release: resolve });
        });
      /** Each game in the shared practice log, oldest first: whether it has grades. */
      const logged = async () => {
        const [log] = await redis.keys('practice:*');
        const games = Object.entries(log ? await redis.hgetall(log) : {})
          .filter(([id]) => id.startsWith('game-'))
          .map(([, row]) => JSON.parse(row).event.data);
        return games.sort((a, b) => a.game.startedAt - b.game.startedAt).map((g) => Boolean(g.grades));
      };

      await step('Opening Blitz: save a username and sync practice', async () => {
        await open('/opening-blitz');
        await page.getByLabel('Username', { exact: true }).fill('verify_bot');
        await button('Save username').click();
        await button('Sync practice').click();
        await expect(page.getByText('Practice synced', { exact: true })).toBeVisible();
      });

      await step('New game before the review ends: the game is listed, not graded', async () => {
        await open();
        await holdReview();
        await playAndResign();
        await expect(page.getByText('Analysing · 0 of 3')).toBeVisible();
        await button('New game').click();
        await expect(recent.getByRole('listitem')).toHaveText([/Not graded · Resigned$/]);
        await expect.poll(logged).toEqual([false]);
      });

      await step('Reload during the next review: that game is listed too', async () => {
        await playAndResign();
        await expect(page.getByText('Analysing · 0 of 3')).toBeVisible();
        await open();
        await expect(recent.getByRole('listitem')).toHaveText([/Not graded · Resigned$/, /Not graded · Resigned$/]);
      });

      await step('A third game isn’t logged while its review runs', async () => {
        await holdReview();
        await playAndResign();
        await expect(page.getByText('Analysing · 0 of 3')).toBeVisible();
        await expect.poll(logged).toEqual([false, false]);
        // The log keeps the first copy it gets, so give an early one time to arrive.
        await page.waitForTimeout(1000);
        expect(await logged()).toEqual([false, false]);
      });

      await step('Its review ends: listed and logged with its grades', async () => {
        await page.evaluate(() => window.__beyondTheBookFixture.release());
        await expect(page.getByText('Acceptable moves · 1 / 1')).toBeVisible();
        await expect.poll(logged).toEqual([false, false, true]);
        await button('New game').click();
        await expect(recent.getByRole('listitem').first()).toHaveText(/1 \/ 1 · Resigned$/);
        await expect(recent.getByRole('listitem')).toHaveCount(3);
      });
    },

    'declined-game': async ({ page, step, open, expect }) => {
      const script = fixture();
      const { final } = script;
      await useFixture(page, script);
      const moves = page.locator('[aria-label="Moves"]:visible');
      const yourMove = page.getByText('Your move', { exact: true });
      const pieces = page.locator('cg-board piece:not(.ghost)');

      await step('Pick the declined Budapest and write a plan', async () => {
        await open();
        await expect(page.getByText('Transition · Scotch Gambit')).toBeVisible();
        await page.getByText('Declined · Budapest 3.d5').click();
        // Only the scripted Scotch position offers a fixed first reply.
        await expect(page.getByRole('radiogroup', { name: 'Maia’s first move' })).toHaveCount(0);
        await page.getByLabel('Plan (optional)').fill('Develop and castle');
        await page.getByRole('button', { name: 'Start' }).click();
        await expect(page.getByText('Move 1 of 5 · Black · Maia 1500')).toBeVisible();
        await expect(yourMove).toBeVisible();
        await expect(pieces).toHaveCount(32);
        await expect(page.getByText('Develop and castle')).toBeVisible();
      });

      await step('Play five moves; Maia answers each but the last', async () => {
        await movePiece(page, 'f8', 'c5', 'black');
        await expect(moves).toContainText('4. Nc3');
        await expect(page.getByText('Move 2 of 5')).toBeVisible();
        await movePiece(page, 'd7', 'd6', 'black');
        await expect(moves).toContainText('5. e3');
        await movePiece(page, 'e8', 'g8', 'black');
        await expect(moves).toContainText('6. Nf3');
        await movePiece(page, 'c8', 'g4', 'black');
        await expect(moves).toContainText('7. Be2');
        await movePiece(page, 'b8', 'd7', 'black');
      });

      await step('Review: four acceptable moves, …Bg4 the largest loss', async () => {
        await expect(page.getByText('5 moves played')).toBeVisible();
        await expect(page.getByText('Acceptable moves · 4 / 5')).toBeVisible();
        await expect(page.getByText(/Largest loss: Bg4 lost \d+ points\. Better: a5/)).toBeVisible();
        await expect(page.getByText('Start -0.2 · End +0.3 (White’s view)')).toBeVisible();
        await page.getByRole('button', { name: 'Largest loss' }).click();
        await expect(page.getByText(/Played here: You · Bg4 · Best a5 · lost \d+ points/)).toBeVisible();
        await expect(pieces).toHaveCount(32);
        const arrows = page.locator('svg.cg-shapes g[cgHash]');
        await expect(arrows).toHaveCount(2);
        await expect(arrows.and(page.locator('[cgHash$=",c8,g4,red"]'))).toHaveCount(1);
        await expect(arrows.and(page.locator('[cgHash$=",a7,a5,green"]'))).toHaveCount(1);
      });

      await step('Export PGN: the whole game, legal', async () => {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: 'Export PGN' }).click(),
        ]);
        const pgn = await readFile(await download.path(), 'utf8');
        expect(pgn).toContain('[Black "You"]');
        const chess = new Chess();
        chess.loadPgn(pgn);
        expect(chess.fen()).toBe(final);
      });

      await step('Retry position: Maia’s earlier replies come back without the engine', async () => {
        // Take Maia's script away: the retry must replay the first game's moves.
        await page.evaluate(() => {
          window.__beyondTheBookFixture.replies = {};
        });
        await page.getByRole('button', { name: 'Retry position' }).click();
        await expect(page.getByText('Move 1 of 5')).toBeVisible();
        await movePiece(page, 'f8', 'c5', 'black');
        await expect(moves).toContainText('4. Nc3');
        await expect(yourMove).toBeVisible();
      });

      await step('A new move Maia can’t answer: try again is offered', async () => {
        await movePiece(page, 'a7', 'a5', 'black');
        await expect(page.getByText('Maia couldn’t move')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
      });

      await step('Resign, then the game is listed under Recent games', async () => {
        await page.getByRole('button', { name: 'Resign' }).click();
        await expect(page.getByText('Resigned', { exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'New game' }).click();
        const recent = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Recent games' }) });
        await expect(recent.getByRole('listitem')).toHaveCount(2);
        await expect(recent.getByRole('listitem').nth(1)).toContainText('4 / 5 · 5 moves played');
      });
    },
  },
};
