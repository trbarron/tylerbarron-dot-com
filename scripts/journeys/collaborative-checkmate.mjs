import { movePiece } from '../lib/chessboard.mjs';

const GAME = 'verify-game';
const [WHITE, BLACK] = [
  ['ann', 'bo'],
  ['cy', 'di'],
];
// Fool's mate: Black mates on its second move. Teammates agree every time, so
// no turn waits for the engine or the clock.
const MOVES = [
  { team: WHITE, uci: 'f2f3', log: 'White agreed: f3' },
  { team: BLACK, uci: 'e7e5', log: 'Black agreed: e5' },
  { team: WHITE, uci: 'g2g4', log: 'White agreed: g4' },
  { team: BLACK, uci: 'd8h4', log: 'Black agreed: Qh4#' },
];
// 1. e4 g5 2. d4 f6 3. Qh5#. Teammates agree every time and Maia's replies are
// scripted, so no turn waits for an engine download or the clock.
const MAIA_GAME = [
  { uci: 'e2e4', log: 'White agreed: e4', reply: 'Maia: g5' },
  { uci: 'd2d4', log: 'White agreed: d4', reply: 'Maia: f6' },
  { uci: 'd1h5', log: 'White agreed: Qh5#' },
];
const MAIA_REPLIES = {
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': 'g7g5',
  'rnbqkbnr/pppppp1p/8/6p1/3PP3/8/PPP2PPP/RNBQKBNR b KQkq -': 'f7f6',
};
// Players poll twice a second; a turn lasts 15 seconds.
const NEXT_POLL = { timeout: 10_000 };

export default {
  route: '/collaborative-checkmate',
  redis: true,
  journeys: {
    'full-game': async ({ page, newPage, step, open, expect, redis, origin }) => {
      const pages = { ann: page };
      const log = (who, text) => pages[who].getByText(text, { exact: true });

      await step('Create a four-player game from the lobby: you are seated on White', async () => {
        await open();
        await page.getByLabel('Username').fill('ann');
        await page.getByLabel('Game Code').fill(GAME);
        await page.getByRole('radio', { name: '2 vs 2' }).click();
        await expect(page.getByLabel(/^Maia rating/)).toHaveCount(0);
        await page.getByRole('button', { name: 'Create/Join Game' }).click();
        await expect(page).toHaveURL(`${origin}/collaborative-checkmate/${GAME}/ann`);
        await expect(log('ann', 'ann joined White')).toBeVisible(NEXT_POLL);
        await expect(page.getByText('(You)')).toBeVisible();
      });

      pages.bo = await newPage('bo');
      await step(
        'A second player finds the game in the lobby and joins',
        async () => {
          await pages.bo.goto(`${origin}/collaborative-checkmate`, { waitUntil: 'networkidle' });
          const game = pages.bo.getByRole('button', { name: new RegExp(`^${GAME} 1/4 players`) });
          await expect(game).toBeVisible(NEXT_POLL);
          await pages.bo.getByLabel('Username').fill('bo');
          await game.click();
          await expect(log('bo', 'bo joined White')).toBeVisible(NEXT_POLL);
        },
        { on: pages.bo },
      );

      for (const who of BLACK) {
        pages[who] = await newPage(who);
        await step(
          `${who} opens the game’s link: seated on Black`,
          async () => {
            await pages[who].goto(`${origin}/collaborative-checkmate/${GAME}/${who}`, { waitUntil: 'load' });
            await expect(log(who, `${who} joined Black`)).toBeVisible(NEXT_POLL);
            if (who !== 'cy') return;
            // Before readying, a player can move to another free seat.
            await pages.cy.getByRole('button', { name: 'Join Black' }).click();
            await expect(log('cy', 'cy sat with Black')).toBeVisible(NEXT_POLL);
          },
          { on: pages[who] },
        );
      }

      await step('Everyone readies up: White to move, on every screen', async () => {
        for (const player of Object.values(pages)) await player.getByRole('button', { name: 'Ready Up' }).click();
        for (const who of Object.keys(pages)) await expect(log(who, 'Game on! White to move')).toBeVisible(NEXT_POLL);
      });

      for (const { team, uci, log: result } of MOVES) {
        const orientation = team === WHITE ? 'white' : 'black';
        await step(
          `Both ${orientation} players pick ${uci} and lock in: everyone sees “${result}”`,
          async () => {
            for (const who of team) {
              const lockIn = pages[who].getByRole('button', { name: 'Lock In Move' });
              await expect(lockIn).toBeDisabled();
              await movePiece(pages[who], uci.slice(0, 2), uci.slice(2), orientation);
              await expect(lockIn).toBeEnabled(NEXT_POLL);
              await lockIn.click();
            }
            for (const who of Object.keys(pages)) await expect(log(who, result)).toBeVisible(NEXT_POLL);
          },
          { on: pages[team[0]] },
        );
      }

      await step('Checkmate: every player sees the result, recorded once', async () => {
        for (const player of Object.values(pages))
          await expect(player.getByText(/^Checkmate! Black wins\./)).toBeVisible(NEXT_POLL);
        const finished = (await redis.lrange('collaborativeCheckmate:finished', 0, -1)).map((entry) =>
          JSON.parse(entry),
        );
        expect(finished).toHaveLength(1);
        expect(finished[0]).toMatchObject({ id: GAME, moves: 4, result: { winner: 'black', reason: 'checkmate' } });
      });

      await step('Reload: still seated, with the finished game', async () => {
        await open(`/collaborative-checkmate/${GAME}/ann`);
        await expect(page.getByText('(You)')).toBeVisible(NEXT_POLL);
        await expect(page.getByText(/^Checkmate! Black wins\./)).toBeVisible();
      });
    },

    'against-maia': async ({ page, newPage, step, open, expect, redis, origin }) => {
      const pages = { ann: page };
      const status = (player) => player.getByRole('status', { name: 'Game status' });
      const log = (who, text) => pages[who].getByText(text, { exact: true });

      await redis.hset('collaborativeCheckmate:scriptedMaia', MAIA_REPLIES);

      await step('Create a game against Maia 1800 from the lobby: you are seated', async () => {
        await open();
        await page.getByLabel('Username').fill('ann');
        await page.getByLabel('Game Code').fill(GAME);
        await page.getByLabel(/^Maia rating/).fill('1800');
        await page.getByRole('button', { name: 'Create/Join Game' }).click();
        await expect(page).toHaveURL(`${origin}/collaborative-checkmate/${GAME}/ann`);
        await expect(log('ann', 'ann joined White')).toBeVisible(NEXT_POLL);
        await expect(page.getByText('(You)')).toBeVisible();
        await expect(page.getByText('Maia · 1800')).toBeVisible();
        await expect(status(page)).toHaveText('Waiting for players');
      });

      pages.bo = await newPage('bo');
      await step(
        'A second player finds the game in the lobby and joins',
        async () => {
          await pages.bo.goto(`${origin}/collaborative-checkmate`, { waitUntil: 'networkidle' });
          const game = pages.bo.getByRole('button', { name: new RegExp(`^${GAME} 1/2 players · Maia 1800`) });
          await expect(game).toBeVisible(NEXT_POLL);
          await pages.bo.getByLabel('Username').fill('bo');
          await game.click();
          await expect(log('bo', 'bo joined White')).toBeVisible(NEXT_POLL);
        },
        { on: pages.bo },
      );

      pages.cy = await newPage('cy');
      await step(
        'A third person opens the game’s link: watching, with nothing to press',
        async () => {
          await pages.cy.goto(`${origin}/collaborative-checkmate/${GAME}/cy`, { waitUntil: 'load' });
          await expect(log('cy', 'bo joined White')).toBeVisible(NEXT_POLL);
          await expect(pages.cy.getByText('(You)')).toHaveCount(0);
          await expect(pages.cy.getByRole('button', { name: 'Ready Up' })).toHaveCount(0);
        },
        { on: pages.cy },
      );

      await step('Both ready up: the game starts on every screen', async () => {
        for (const who of ['ann', 'bo']) await pages[who].getByRole('button', { name: 'Ready Up' }).click();
        for (const who of Object.keys(pages)) await expect(log(who, 'Game on! White to move')).toBeVisible(NEXT_POLL);
        await expect(status(page)).toHaveText('Your move');
      });

      for (const { uci, log: result, reply } of MAIA_GAME) {
        await step(
          `Both pick ${uci} and lock in: everyone sees “${result}”${reply ? ` and “${reply}”` : ''}`,
          async () => {
            for (const who of ['ann', 'bo']) {
              const lockIn = pages[who].getByRole('button', { name: 'Lock In Move' });
              await expect(lockIn).toBeDisabled();
              await movePiece(pages[who], uci.slice(0, 2), uci.slice(2), 'white');
              await expect(lockIn).toBeEnabled(NEXT_POLL);
              await lockIn.click();
            }
            for (const who of Object.keys(pages)) {
              await expect(log(who, result)).toBeVisible(NEXT_POLL);
              if (reply) await expect(log(who, reply)).toBeVisible(NEXT_POLL);
            }
          },
        );
      }

      await step('Checkmate: every page shows the result, recorded once', async () => {
        for (const [who, player] of Object.entries(pages)) {
          await expect(status(player)).toHaveText('Checkmate. White wins', NEXT_POLL);
          await expect(log(who, 'Checkmate! White wins. Teammates agreed on 3 of 3 moves.')).toBeVisible();
        }
        const finished = (await redis.lrange('collaborativeCheckmate:finished', 0, -1)).map((entry) =>
          JSON.parse(entry),
        );
        expect(finished).toHaveLength(1);
        expect(finished[0]).toMatchObject({
          id: GAME,
          elo: 1800,
          moves: 5,
          result: { winner: 'white', reason: 'checkmate' },
        });
      });

      await step('Reload: still seated, with the finished game', async () => {
        await open(`/collaborative-checkmate/${GAME}/ann`);
        await expect(page.getByText('(You)')).toBeVisible(NEXT_POLL);
        await expect(status(page)).toHaveText('Checkmate. White wins');
      });
    },

    /** A code nobody has used, a bad name, and a game that is private. */
    'lobby-rules': async ({ page, newPage, step, open, expect, origin }) => {
      await step('Submit a username with a space: told what is allowed', async () => {
        await open();
        await page.getByLabel('Username').fill('two words');
        await page.getByLabel('Game Code').fill('hidden-game');
        await page.getByRole('button', { name: 'Create/Join Game' }).click();
        await expect(page.getByText('Use 1–20 letters, numbers or underscores.')).toBeVisible();
      });

      await step('Submit a code with a space: told what is allowed, until it changes', async () => {
        const rule = page.getByText('Use a game code of up to 32 letters, numbers, - or _.');
        await page.getByLabel('Username').fill('ann');
        await page.getByLabel('Game Code').fill('two words');
        await page.getByRole('button', { name: 'Create/Join Game' }).click();
        await expect(rule).toBeVisible();
        // The games list refreshes every 5 seconds, which used to clear this.
        await page.waitForResponse('**/api/collaborative-checkmate/available');
        await expect(rule).toBeVisible();
        await page.getByLabel('Game Code').fill('hidden-game');
        await expect(rule).toBeHidden();
      });

      await step('Create a private game', async () => {
        await page.getByLabel('Username').fill('ann');
        await page.getByLabel('Private game').check();
        await page.getByRole('button', { name: 'Create/Join Game' }).click();
        await expect(page.getByText('ann joined White', { exact: true })).toBeVisible(NEXT_POLL);
      });

      await step('Back in the lobby: the username is remembered', async () => {
        await open();
        await expect(page.getByLabel('Username')).toHaveValue('ann');
      });

      const stranger = await newPage('stranger');
      await step(
        'Someone else’s lobby does not list it',
        async () => {
          await stranger.goto(`${origin}/collaborative-checkmate`, { waitUntil: 'networkidle' });
          await expect(stranger.getByText(/^No open games yet/)).toBeVisible(NEXT_POLL);
          await expect(stranger.getByText(/hidden-game/)).toHaveCount(0);
        },
        { on: stranger },
      );
    },
  },
};
