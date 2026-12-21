// Collaborative Checkmate journeys. Feature notes: .claude/skills/verify-page/features/collaborative-checkmate.md
//
//   npm run verify -- --journey collaborative-checkmate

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
// Players poll twice a second; a turn lasts 15 seconds.
const NEXT_POLL = { timeout: 10_000 };

export default {
  route: '/collaborative-checkmate',
  redis: true,
  journeys: {
    /** Four people in four browsers sit down, ready up and play a whole game to checkmate. */
    'full-game': async ({ page, newPage, step, open, expect, redis, origin }) => {
      const pages = { ann: page };
      const log = (who, text) => pages[who].getByText(text, { exact: true });

      await step('Create a game from the lobby: you are seated on White', async () => {
        await open();
        await page.getByLabel('Username').fill('ann');
        await page.getByLabel('Game Code').fill(GAME);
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
          await expect(pages.bo.getByText(/Players: 1\/4/)).toBeVisible(NEXT_POLL);
          await pages.bo.getByLabel('Username').fill('bo');
          await pages.bo.getByRole('button', { name: 'Join', exact: true }).click();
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

    /** A code nobody has used, a bad name, and a game that is private. */
    'lobby-rules': async ({ page, newPage, step, open, expect, origin }) => {
      await step('Submit a username with a space: told what is allowed', async () => {
        await open();
        await page.getByLabel('Username').fill('two words');
        await page.getByLabel('Game Code').fill('hidden-game');
        await page.getByRole('button', { name: 'Create/Join Game' }).click();
        await expect(page.getByText(/Use a game code and username of letters/)).toBeVisible();
      });

      await step('Create a private game', async () => {
        await page.getByLabel('Username').fill('ann');
        await page.getByLabel('Private game').check();
        await page.getByRole('button', { name: 'Create/Join Game' }).click();
        await expect(page.getByText('ann joined White', { exact: true })).toBeVisible(NEXT_POLL);
      });

      const stranger = await newPage('stranger');
      await step(
        'Someone else’s lobby does not list it',
        async () => {
          await stranger.goto(`${origin}/collaborative-checkmate`, { waitUntil: 'networkidle' });
          await expect(stranger.getByText(/^No available games found/)).toBeVisible(NEXT_POLL);
          await expect(stranger.getByText(/hidden-game/)).toHaveCount(0);
        },
        { on: stranger },
      );
    },
  },
};
