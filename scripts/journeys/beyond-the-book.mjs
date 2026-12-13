// Beyond the Book journeys. Feature notes: .claude/skills/verify-page/features/beyond-the-book.md
//
//   npm run verify -- --journey beyond-the-book
//
// Maia (a 44 MB model) and Stockfish are replaced by scripted engines: the dev
// server's build reads window.__beyondTheBookFixture (app/utils/beyondTheBook/engines.ts).

import { readFile } from 'node:fs/promises';
import { Chess } from 'chess.js';

const ROUTE = ['d4', 'Nf6', 'c4', 'e5', 'd5'];
// Black's five moves and Maia's replies between them.
const GAME = ['Bc5', 'Nc3', 'd6', 'e3', 'O-O', 'Nf3', 'Bg4', 'Be2', 'Nbd7'];
const key = (fen) => fen.split(' ').slice(0, 4).join(' ');

/** Scripted replies for every Maia turn, and scores that make …Bg4 the one bad move. */
function fixture() {
  const chess = new Chess();
  for (const san of ROUTE) chess.move(san);
  const replies = {};
  const scores = {};
  for (const [i, san] of GAME.entries()) {
    const fen = chess.fen();
    const move = chess.move(san);
    const uci = move.from + move.to;
    if (i % 2) replies[key(fen)] = uci;
    else scores[key(fen)] = san === 'Bg4' ? { [uci]: -150, a7a5: 20 } : { [uci]: 20, a7a5: 10 };
  }
  scores[key(chess.fen())] = { h2h3: 30 };
  return { replies, scores, final: chess.fen() };
}

/** Click-to-move with Black at the bottom. chessground's board has no accessible name. */
async function move(page, expect, from, to) {
  const board = page.locator('cg-board');
  await board.scrollIntoViewIfNeeded();
  const box = await board.boundingBox();
  const size = box.width / 8;
  const click = (sq) =>
    page.mouse.click(box.x + (7 - (sq.charCodeAt(0) - 97) + 0.5) * size, box.y + (Number(sq[1]) - 1 + 0.5) * size);
  await expect(async () => {
    if ((await board.locator('square.selected').count()) === 0) await click(from);
    await expect(board.locator('square.selected')).toHaveCount(1, { timeout: 250 });
  }).toPass({ timeout: 5000 });
  await click(to);
}

export default {
  route: '/beyond-the-book',
  journeys: {
    'declined-game': async ({ page, step, open, expect }) => {
      const { replies, scores, final } = fixture();
      await page.addInitScript(
        (f) => {
          window.__beyondTheBookFixture = f;
        },
        { replies, scores },
      );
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
        await move(page, expect, 'f8', 'c5');
        await expect(moves).toContainText('4. Nc3');
        await expect(page.getByText('Move 2 of 5')).toBeVisible();
        await move(page, expect, 'd7', 'd6');
        await expect(moves).toContainText('5. e3');
        await move(page, expect, 'e8', 'g8');
        await expect(moves).toContainText('6. Nf3');
        await move(page, expect, 'c8', 'g4');
        await expect(moves).toContainText('7. Be2');
        await move(page, expect, 'b8', 'd7');
      });

      await step('Review: four acceptable moves, …Bg4 the largest loss', async () => {
        await expect(page.getByText('5 moves played')).toBeVisible();
        await expect(page.getByText('Acceptable moves · 4 / 5')).toBeVisible();
        await expect(page.getByText(/Largest loss: Bg4 lost \d+ points\. Better: a5/)).toBeVisible();
        await expect(page.getByText('Start -0.2 · End +0.3 (White’s view)')).toBeVisible();
        await page.getByRole('button', { name: 'Largest loss' }).click();
        await expect(page.getByText(/Played here: You · Bg4 · Best a5 · lost \d+ points/)).toBeVisible();
        // The board after …Bg4 with its two arrows: the move played and Stockfish's choice.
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
        await move(page, expect, 'f8', 'c5');
        await expect(moves).toContainText('4. Nc3');
        await expect(yourMove).toBeVisible();
      });

      await step('A new move Maia can’t answer: try again is offered', async () => {
        await move(page, expect, 'a7', 'a5');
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
