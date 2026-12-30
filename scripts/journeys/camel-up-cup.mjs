const bot = (name, elo, winPct, maxMoveMs, extra = {}) => ({
  name,
  author: null,
  builtin: true,
  submitted: null,
  elo,
  wins: winPct * 10,
  games: 1000,
  winPct,
  avgCoins: 8,
  maxMoveMs,
  ...extra,
});

// Out of order, and with the most wins on the second-best Elo, so each sort gives a different table.
const BOARD = {
  updated: '2026-12-01T12:00:00Z',
  totalGames: 1000,
  bots: [
    bot('SlowSteady', 1480, 20, 900),
    bot('TopCamel', 1650, 30, 40, { author: 'Ada', builtin: false, submitted: '2026-11-30T09:00:00Z' }),
    bot('DiceRoller', 1300, 10, 5),
    bot('BetEarly', 1570, 40, 120),
  ],
  headToHead: [
    { bot: 'TopCamel', opponent: 'BetEarly', games: 400, aheadPct: 62 },
    { bot: 'BetEarly', opponent: 'SlowSteady', games: 400, aheadPct: 55 },
    { bot: 'TopCamel', opponent: 'SlowSteady', games: 400, aheadPct: 70 },
    { bot: 'TopCamel', opponent: 'DiceRoller', games: 400, aheadPct: 90 },
    { bot: 'BetEarly', opponent: 'DiceRoller', games: 400, aheadPct: 85 },
    { bot: 'SlowSteady', opponent: 'DiceRoller', games: 400, aheadPct: 75 },
  ],
};
const CODE = 'class Player:\n    def move(self, player, gamestate):\n        return [0]\n';

const standings = (page) => page.getByRole('table').filter({ hasText: 'Rank' });

export default {
  route: '/camel-up-cup',
  redis: true,
  files: { '/images/camel-up/leaderboard.json': BOARD },
  journeys: {
    /** Read the board: the champion, sorting, and who beats whom. */
    standings: async ({ page, step, open, expect }) => {
      const table = standings(page);
      const names = table.locator('tbody tr td:nth-child(2) .font-mono');
      const header = (name) => table.getByRole('columnheader', { name });

      await step('Open: the best Elo leads and holds the trophy', async () => {
        await open();
        await expect(names).toHaveText(['TopCamel', 'BetEarly', 'SlowSteady', 'DiceRoller']);
        await expect(page.getByText('Elo 1650.0 · 30% win rate')).toBeVisible();
        await expect(header('Elo')).toHaveAttribute('aria-sort', 'descending');
      });

      await step('Sort by Win %: the order changes, the ranks do not', async () => {
        await header('Win %').click();
        await expect(names).toHaveText(['BetEarly', 'TopCamel', 'SlowSteady', 'DiceRoller']);
        await expect(table.locator('tbody tr td:first-child')).toHaveText(['🥈', '🥇', '🥉', '4']);
      });

      await step('Sort by Win % again: worst first', async () => {
        await header('Win %').click();
        await expect(header('Win %')).toHaveAttribute('aria-sort', 'ascending');
        await expect(names).toHaveText(['DiceRoller', 'SlowSteady', 'TopCamel', 'BetEarly']);
      });

      await step('Sort by upload date: bots without one go last', async () => {
        await header('Uploaded').click();
        await expect(names.first()).toHaveText('TopCamel');
      });

      await step('Head to head reads both ways', async () => {
        const cell = (row, title) =>
          page.getByRole('row', { name: new RegExp(`^${row}`) }).getByTitle(new RegExp(title));
        await expect(cell('TopCamel', '^TopCamel finished ahead of BetEarly')).toHaveText('62');
        await expect(cell('BetEarly', '^BetEarly finished ahead of TopCamel')).toHaveText('38');
      });
    },

    /** Enter a bot: it waits on the board and in the queue. */
    'enter-bot': async ({ page, step, open, expect, redis }) => {
      const name = page.getByLabel('Bot name');
      const enter = page.getByRole('button', { name: 'Enter the tournament' });
      const waiting = standings(page).getByRole('row').filter({ hasText: 'pending calculation' });

      await step('A bot name that breaks the rules is not sent', async () => {
        await open();
        await name.fill('2fast');
        await page.getByLabel('Your name').fill('Grace');
        await page
          .getByLabel('Bot file (.py, max 64 KB)')
          .setInputFiles({ name: 'bot.py', mimeType: 'text/x-python', buffer: Buffer.from(CODE) });
        await enter.click();
        expect(await name.evaluate((input) => input.validity.patternMismatch)).toBe(true);
        expect(await redis.hlen('camelup:pending')).toBe(0);
      });

      await step('Fix the name and enter: confirmed, waiting on the board, form cleared', async () => {
        await name.fill('FastCamel');
        await enter.click();
        await expect(page.getByText('FastCamel is entered.')).toBeVisible();
        await expect(waiting).toContainText('FastCamel');
        await expect(waiting).toContainText('by Grace');
        await expect(name).toHaveValue('');
      });

      await step('The queue holds the code as uploaded', async () => {
        const [entry] = Object.values(await redis.hgetall('camelup:pending')).map((raw) => JSON.parse(raw));
        expect(entry).toMatchObject({ botName: 'FastCamel', author: 'Grace', code: CODE });
      });

      await step('Reload: still waiting, below the ranked bots', async () => {
        await open();
        await expect(standings(page).getByRole('row').last()).toContainText('FastCamel');
        await expect(waiting).toHaveCount(1);
      });
    },
  },
};
