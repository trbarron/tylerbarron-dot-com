import { chooseRanked, seed as seedPuzzles } from './chesser-guesser.mjs';

/** The page and the API key the day's game by UTC date. */
const today = () => new Date().toISOString().split('T')[0];

// Scholar's mate. Plies 2 (Qh5) and 4 (Bc4) are marked as blunders; after the
// last one the game fast-forwards to the end. Evals in centipawns.
const GAME = {
  gameId: 'bw-7',
  whiteElo: 1500,
  blackElo: 1480,
  moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
  blunderIndices: [2, 4],
  evals: [30, 20, -180, -170, -450, -430, -1000],
};
const USERNAME = 'verify_bot';
// A flag on a blunder earns 100, 90 or 80 by reaction time; a false positive costs 30.
const CATCH_POINTS = [100, 90, 80];

function ui(page) {
  const visible = (selector) => page.locator(`${selector}:visible`);
  return {
    howToPlay: page.getByText('How to play', { exact: true }),
    start: visible('button[aria-label="Start the game"]'),
    flag: visible('button[aria-label="Flag this move as a blunder"]'),
    // "n / 7" in the bar above the board: moves played so far.
    moveCounter: (n) => page.getByText(`${n} / ${GAME.moves.length}`, { exact: true }),
    // The live score in whichever score panel this width shows.
    liveScore: () =>
      visible('p.font-neo.font-black')
        .filter({ hasText: /^-?\d+\s*(pts)?$/ })
        .first(),
    // A number in the results' stats grid, by its label.
    resultStat: (label) =>
      page.getByText(label, { exact: true }).locator('xpath=preceding-sibling::p[1]').filter({ visible: true }),
  };
}

/** Today's game in Redis. Also used by the Bombadil runner (scripts/bombadil.mjs). */
export const seed = (redis) => {
  const date = today();
  return redis.set(`blunderWatch:game:${date}`, JSON.stringify({ ...GAME, date }));
};

/** Start, flag White's first move, let the first blunder pass, catch the second. Returns the live score. */
async function play(page, step, expect) {
  const bw = ui(page);
  let score;

  await step('Start the game: the starting position, 0 moves played', async () => {
    await bw.start.click();
    await expect(page.getByText(/^white to move$/i)).toBeVisible();
    await expect(bw.moveCounter(0)).toBeVisible();
  });

  await step('Flag 1.e4 (not a blunder): -30 and the button locks for that move', async () => {
    await expect(bw.moveCounter(1)).toBeVisible({ timeout: 5_000 });
    await bw.flag.click();
    await expect(bw.liveScore()).toHaveText(/^-30/);
    await expect(bw.flag).toBeDisabled();
  });

  await step('Let 2.Qh5 (a blunder) pass unflagged: no points', async () => {
    await expect(bw.moveCounter(4)).toBeVisible({ timeout: 10_000 });
    await expect(bw.liveScore()).toHaveText(/^-30/);
  });

  await step('Catch 3.Bc4 (a blunder) with Space: points for the reaction', async () => {
    await expect(bw.moveCounter(5)).toBeVisible({ timeout: 10_000 });
    // Space counts only when no button has focus (a focused button would click instead).
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press('Space');
    await expect(bw.flag).toBeDisabled();
    const text = await bw.liveScore().textContent();
    score = Number(text.match(/-?\d+/)[0]);
    expect(CATCH_POINTS.map((p) => p - 30)).toContain(score);
  });

  await step('The game plays out to checkmate', async () => {
    await expect(page.getByText(/^checkmate — white wins$/i)).toBeVisible({ timeout: 10_000 });
  });

  return score;
}

async function expectResults(page, expect, score) {
  const bw = ui(page);
  await expect(page.getByText(`Game #${GAME.gameId.slice(3)} Complete`, { exact: true })).toBeVisible();
  await expect(page.getByText(new RegExp(`^${score}\\s*pts$`))).toBeVisible();
  await expect(bw.resultStat('Caught')).toHaveText('1');
  await expect(bw.resultStat('Missed')).toHaveText('1');
  await expect(bw.resultStat('False pos.')).toHaveText('1');
}

export default {
  route: '/blunder-watch',
  redis: true,
  visits: ['/chesser-guesser'],
  journeys: {
    /** Play, name yourself at the end, land on the leaderboard; a reload says you already played. */
    'play-and-submit': async ({ page, step, open, expect, redis }) => {
      const bw = ui(page);
      await seed(redis);

      await step('Open Blunder Watch: How to play shows, the game is ready', async () => {
        await open();
        await expect(bw.howToPlay).toBeVisible();
        await expect(
          page
            .getByText(new RegExp(`^${GAME.moves.length} moves$`, 'i'))
            .filter({ visible: true })
            .first(),
        ).toBeVisible();
      });

      await step('Dismiss How to play', async () => {
        await page.getByRole('button', { name: 'Dismiss' }).click();
        await expect(bw.howToPlay).toBeHidden();
      });

      const score = await play(page, step, expect);

      await step('At the end, it asks for a username', async () => {
        await expect(page.getByRole('dialog', { name: 'Enter Your Username' })).toBeVisible();
      });

      await step('Enter a username: results match the live score and are stored', async () => {
        const dialog = page.getByRole('dialog', { name: 'Enter Your Username' });
        await dialog.getByLabel('Username').fill(USERNAME);
        await dialog.getByRole('button', { name: 'Submit', exact: true }).click();
        await expect(dialog).toBeHidden();
        await expectResults(page, expect, score);
        await expect(page.getByText(/You ranked\s*#1\s*of\s*1\s*players today/)).toBeVisible();
        const stored = JSON.parse(await redis.get(`blunderWatch:submission:${today()}:${USERNAME}`));
        expect(stored).toMatchObject({ score, blundersCaught: 1, blundersMissed: 1, falsePositives: 1 });
      });

      await step('The Daily Leaderboard lists the player', async () => {
        await expect(page.getByText(`${USERNAME} (you)`).first()).toBeVisible();
      });

      await step('Reload: already played today, How to play stays dismissed', async () => {
        await open();
        await expect(page.getByText('You already played today', { exact: true })).toBeVisible();
        await expect(bw.howToPlay).toBeHidden();
        await expect(bw.start).toBeHidden();
      });
    },

    /** Midnight UTC passes during the game: it still counts for the day it was played. */
    'over-midnight': async ({ page, step, open, expect, redis }) => {
      await seed(redis);
      const day = today();
      await step('Open Blunder Watch seconds before midnight UTC', async () => {
        // Runs on from here, so the day changes a few moves into the game.
        await page.clock.install({ time: new Date(`${day}T23:59:54Z`) });
        await open();
      });
      const score = await play(page, step, expect);

      await step('Enter a username after midnight: ranked on the game’s day', async () => {
        expect(await page.evaluate(() => new Date().toISOString().slice(0, 10))).not.toBe(day);
        const dialog = page.getByRole('dialog', { name: 'Enter Your Username' });
        await dialog.getByLabel('Username').fill(USERNAME);
        await dialog.getByRole('button', { name: 'Submit', exact: true }).click();
        await expect(dialog).toBeHidden();
        await expectResults(page, expect, score);
        expect(await redis.keys('blunderWatch:submission:*')).toEqual([`blunderWatch:submission:${day}:${USERNAME}`]);
      });
    },

    /** The score doesn't reach the server: the page says so, and Retry submits it. */
    'failed-submit': async ({ page, step, open, expect, redis }) => {
      const api = '**/api/blunder-watch/submit';
      await seed(redis);
      await step('Open Blunder Watch', () => open());
      const score = await play(page, step, expect);

      await step('Submit while the server can’t answer: results, and a message that they weren’t sent', async () => {
        // A 200 that isn't a result: a real error status would count as a problem with the page.
        await page.route(api, (route) => route.fulfill({ status: 200, body: 'not json' }));
        const dialog = page.getByRole('dialog', { name: 'Enter Your Username' });
        await dialog.getByLabel('Username').fill(USERNAME);
        await dialog.getByRole('button', { name: 'Submit', exact: true }).click();
        await expect(page.getByText('Couldn’t submit your score.')).toBeVisible();
        await expectResults(page, expect, score);
        await expect(page.getByText(/You ranked/)).toBeHidden();
        expect(await redis.keys('blunderWatch:submission:*')).toEqual([]);
      });

      await step('Retry: the same score is stored and ranked', async () => {
        await page.unroute(api);
        await page.getByRole('button', { name: 'Retry', exact: true }).click();
        await expect(page.getByText(/You ranked\s*#1\s*of\s*1\s*players today/)).toBeVisible();
        await expect(page.getByText('Couldn’t submit your score.')).toBeHidden();
        await expect(page.getByText(`${USERNAME} (you)`).first()).toBeVisible();
        await expectResults(page, expect, score);
        const stored = JSON.parse(await redis.get(`blunderWatch:submission:${today()}:${USERNAME}`));
        expect(stored).toMatchObject({ score, blundersCaught: 1, falsePositives: 1 });
      });
    },

    /** One username per browser: a name given to Chesser Guesser is the one Blunder Watch plays under. */
    'shared-username': async ({ page, step, open, expect, redis }) => {
      await seed(redis);
      await seedPuzzles(redis);
      await step('Chesser Guesser: enter a username to play Ranked', async () => {
        await open('/chesser-guesser');
        await chooseRanked(page, USERNAME);
        await expect(page.getByText('0/4 Completed')).toBeVisible();
      });
      await step('Open Blunder Watch', () => open());
      const score = await play(page, step, expect);

      await step('The score is submitted under that name without asking for one', async () => {
        await expect(page.getByText(/You ranked\s*#1\s*of\s*1\s*players today/)).toBeVisible();
        await expect(page.getByRole('dialog', { name: 'Enter Your Username' })).toHaveCount(0);
        await expectResults(page, expect, score);
        await expect(page.getByText(`${USERNAME} (you)`).first()).toBeVisible();
        expect(await redis.keys('blunderWatch:submission:*')).toEqual([
          `blunderWatch:submission:${today()}:${USERNAME}`,
        ]);
      });
    },

    /** Skip the username: results are worked out in the browser and nothing is stored on the server. */
    'skip-username': async ({ page, step, open, expect, redis }) => {
      await seed(redis);
      await step('Open Blunder Watch', () => open());
      const score = await play(page, step, expect);

      await step('Skip the username: local results, nothing submitted', async () => {
        const dialog = page.getByRole('dialog', { name: 'Enter Your Username' });
        await expect(dialog).toBeVisible();
        await dialog.getByRole('button', { name: 'Skip', exact: true }).click();
        await expect(dialog).toBeHidden();
        await expectResults(page, expect, score);
        expect(await redis.keys('blunderWatch:submission:*')).toEqual([]);
      });

      await step('Reload: already played today', async () => {
        await open();
        await expect(page.getByText('You already played today', { exact: true })).toBeVisible();
      });
    },
  },
};
