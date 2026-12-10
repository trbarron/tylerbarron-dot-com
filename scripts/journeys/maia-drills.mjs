// Marginal Maia Mentor journeys. Feature notes: .claude/skills/verify-page/features/maia-drills.md
//
//   npm run verify -- --journey maia-drills

// What a returning visitor's browser holds after building a deck (saveForm).
const SAVED_FORM = {
  source: 'chesscom',
  username: 'verify_bot',
  maxGames: 75,
  excludeBullet: false,
  settings: { delta: 250, thresholdWin: 12, alsoGoodWin: 3, depth: 14, skipMoves: 6 },
};

export default {
  route: '/marginal-maia-mentor',
  redis: true,
  journeys: {
    /** The deck form starts from the defaults, and from the last-used settings once the browser has some. */
    'remembered-form': async ({ page, step, open, expect }) => {
      const tab = (name) => page.getByRole('tab', { name });

      await step('First visit: the form shows the defaults', async () => {
        await open();
        await expect(tab('Lichess')).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByLabel('Username')).toHaveValue('');
        await expect(page.getByLabel('Games', { exact: true })).toHaveValue('200');
        await expect(page.getByLabel('Skip bullet games')).toBeChecked();
      });

      await step('Returning visitor: the form shows the settings they last used', async () => {
        await page.evaluate((form) => localStorage.setItem('maiaDrills:form', JSON.stringify(form)), SAVED_FORM);
        await open();
        await expect(tab('Chess.com')).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByLabel('Username')).toHaveValue(SAVED_FORM.username);
        await expect(page.getByLabel('Games', { exact: true })).toHaveValue(String(SAVED_FORM.maxGames));
        await expect(page.getByLabel('Skip bullet games')).not.toBeChecked();
        await expect(page.getByLabel('Rating gap (+ points)')).toHaveValue(String(SAVED_FORM.settings.delta));
        await expect(page.getByLabel('Stockfish depth')).toHaveValue(String(SAVED_FORM.settings.depth));
      });

      await step('The restored form can still be edited', async () => {
        await tab('Lichess').click();
        await page.getByLabel('Username').fill('someone_else');
        await expect(tab('Lichess')).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByLabel('Username')).toHaveValue('someone_else');
      });
    },
  },
};
