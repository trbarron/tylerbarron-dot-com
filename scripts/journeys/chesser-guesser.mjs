const DAY_MS = 24 * 60 * 60 * 1000;
/** The date key the page and the API use, in UTC. */
const dateKey = (time = Date.now()) => new Date(time).toISOString().slice(0, 10);

const seedPuzzles = (redis, date) =>
  redis.set(
    `chesserGuesser:dailyPuzzles:${date}`,
    JSON.stringify({
      date,
      seed: Number(date.replaceAll('-', '')),
      puzzles: PUZZLES.map(({ fen, eval: e }) => ({ fen, eval: e })),
    }),
  );

// Ranked plays these instead of fetching four random positions, so every
// score is known in advance. Score = |guess - eval| in centipawns; lower is better.
const PUZZLES = [
  { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', eval: 50, turn: 'White' },
  { fen: '4r1k1/pp3ppp/2p5/2b5/4PB2/2P2P2/P5PP/3R2K1 w - - 0 1', eval: -125, turn: 'White' },
  { fen: '2r3k1/5ppp/p3p3/1p1pP3/3P4/1P2QP2/P5PP/3q2K1 w - - 0 1', eval: 280, turn: 'White' },
  { fen: '6k1/5ppp/4p3/3pP3/3P4/5P2/6PP/6K1 b - - 0 1', eval: -15, turn: 'Black' },
];
const GUESSES = [100, -100, 250, 0];
const SCORES = GUESSES.map((g, i) => Math.abs(g - PUZZLES[i].eval)); // 50, 25, 30, 15
const totalAfter = (n) => SCORES.slice(0, n).reduce((a, b) => a + b, 0);
const USERNAME = 'verify_bot';
// A new endless position waits on the live position API (and, once, on the dev
// server compiling the route's data reload); allow for a cold start.
const NEXT_POSITION = { timeout: 20_000 };

const pawns = (cp) => `${cp > 0 ? '+' : cp < 0 ? '-' : ''}${Math.abs(cp / 100).toFixed(2)}`;

function ui(page) {
  // The number shown above a label in the sidebar panels ("Rounds Played", "Total Score").
  const stat = (label) => page.getByText(label, { exact: true }).locator('xpath=preceding-sibling::div[1]');
  // The value beside a label in the result panel ("Your Guess", "Actual").
  const result = (label) => page.getByText(label, { exact: true }).locator('xpath=following-sibling::div[1]');
  return {
    stat,
    result,
    endless: page.getByRole('tab', { name: 'Endless', exact: true }),
    ranked: page.getByRole('tab', { name: 'Ranked', exact: true }),
    slider: page.getByRole('slider'),
    submit: page.getByRole('button', { name: /^(Submit|Loading|Daily complete)/ }),
    // The board is drawn from the side to move. Chessground marks that on its
    // wrapper; it has no accessible name.
    sideOnBoard: async () =>
      (await page.locator('.cg-wrap').getAttribute('class')).includes('orientation-black') ? 'Black' : 'White',
    // Chessground draws pieces as positioned elements; their layout is the position.
    boardLayout: () =>
      page.locator('cg-board piece').evaluateAll((pieces) =>
        pieces
          .map((p) => `${p.className}@${p.style.transform}`)
          .sort()
          .join('|'),
      ),
  };
}

async function guess(page, expect, centipawns) {
  const { slider, submit } = ui(page);
  await slider.fill(String(centipawns));
  await expect(submit).toHaveText(new RegExp(`^Submit\\s*${pawns(centipawns).replace('+', '\\+')}$`));
  await submit.click();
}

/** Today's daily puzzles in Redis. Used by the Bombadil runner (scripts/bombadil.mjs) and ranked-day. */
export const seed = (redis) => seedPuzzles(redis, dateKey());

export default {
  route: '/chesser-guesser',
  redis: true,
  upstreams: [
    {
      label: 'Chesser Guesser position API (endless positions, new daily sets)',
      url: 'https://f73vgbj1jk.execute-api.us-west-2.amazonaws.com/prod/chesserGuesser',
    },
  ],
  journeys: {
    /** Endless: guess, see the answer, get a new position; counts survive a reload. */
    'endless-guess': async ({ page, step, open, expect }) => {
      const cg = ui(page);
      let before;
      let actual;

      await step('Open Chesser Guesser: Endless is selected, nothing played yet', async () => {
        await open();
        await expect(cg.stat('Rounds Played')).toHaveText('0');
        await expect(cg.stat('Current Streak')).toHaveText('0');
        await expect(page.getByText(`${await cg.sideOnBoard()} to move`, { exact: true })).toBeVisible();
        before = await cg.boardLayout();
        expect(before.length).toBeGreaterThan(0);
      });

      await step('Set the guess to +1.50 and submit', async () => {
        await guess(page, expect, 150);
        await expect(cg.stat('Rounds Played')).toHaveText('1');
        await expect(page.getByText('Last Round', { exact: true })).toBeVisible();
        await expect(cg.result('Your Guess')).toHaveText('+1.50');
        actual = Math.round(Number((await cg.result('Actual').textContent()).replace('+', '')) * 100);
      });

      await step('The streak follows the side the guess favoured', async () => {
        // +1.50 picks White: right when the engine says White is ahead by more than 0.20.
        await expect(cg.stat('Current Streak')).toHaveText(actual > 20 ? '1' : '0');
        await expect(cg.stat('Best Streak')).toHaveText(actual > 20 ? '1' : '0');
      });

      await step('A new position replaces the one just guessed', async () => {
        await expect(cg.submit).toHaveText(/^Submit/, NEXT_POSITION);
        await expect.poll(cg.boardLayout, NEXT_POSITION).not.toBe(before);
      });

      await step('Reload: rounds played and best streak are kept', async () => {
        await open();
        await expect(cg.stat('Rounds Played')).toHaveText('1');
        await expect(cg.stat('Best Streak')).toHaveText(actual > 20 ? '1' : '0');
        await expect(cg.stat('Current Streak')).toHaveText('0');
      });
    },

    /** Review: step back through earlier positions, then return to play. */
    review: async ({ page, step, open, expect }) => {
      const cg = ui(page);

      await step('Play two endless rounds', async () => {
        await open();
        await guess(page, expect, 150);
        await expect(cg.stat('Rounds Played')).toHaveText('1');
        await expect(cg.submit).toHaveText(/^Submit/, NEXT_POSITION);
        await guess(page, expect, -150);
        await expect(cg.stat('Rounds Played')).toHaveText('2');
        await expect(cg.result('Your Guess')).toHaveText('-1.50');
      });

      await step('View All opens the latest round', async () => {
        await page.getByRole('button', { name: 'VIEW ALL' }).click();
        await expect(page.getByText('Puzzle #2 of 2', { exact: true })).toBeVisible();
        await expect(cg.result('Your Guess')).toHaveText('-1.50');
        await expect(cg.slider).toBeHidden();
        await expect(page.getByText(`${await cg.sideOnBoard()} to move`, { exact: true })).toBeVisible();
      });

      await step('Older puzzle shows round 1', async () => {
        await page.getByRole('button', { name: 'Older puzzle' }).click();
        await expect(page.getByText('Puzzle #1 of 2', { exact: true })).toBeVisible();
        await expect(cg.result('Your Guess')).toHaveText('+1.50');
        await expect(page.getByRole('button', { name: 'Older puzzle' })).toBeDisabled();
        await expect(page.getByText(`${await cg.sideOnBoard()} to move`, { exact: true })).toBeVisible();
      });

      await step('Exit Review returns to the current position', async () => {
        await page.getByRole('button', { name: 'EXIT REVIEW' }).click();
        await expect(page.getByText('Last Round', { exact: true })).toBeVisible();
        await expect(cg.slider).toBeVisible();
      });

      await step('Choosing a mode while reviewing also leaves review', async () => {
        await page.getByRole('button', { name: 'VIEW ALL' }).click();
        await expect(page.getByText('Puzzle #2 of 2', { exact: true })).toBeVisible();
        await cg.endless.click();
        await expect(page.getByText('Puzzle #2 of 2', { exact: true })).toBeHidden();
        await expect(cg.slider).toBeVisible();
        await expect(cg.submit).toBeEnabled();
      });
    },

    /** Midnight UTC passes between two puzzles: the game finishes on the day it began. */
    'ranked-over-midnight': async ({ page, step, open, expect, redis }) => {
      const cg = ui(page);
      const [yesterday, today] = [dateKey(Date.now() - DAY_MS), dateKey()];
      await seedPuzzles(redis, yesterday);
      await seedPuzzles(redis, today);

      await step('Start Ranked seconds before midnight UTC', async () => {
        await page.clock.setFixedTime(new Date(`${yesterday}T23:59:55Z`));
        await open();
        await cg.ranked.click();
        const dialog = page.getByRole('dialog', { name: 'Enter Your Username' });
        await dialog.getByLabel('Username').fill(USERNAME);
        await dialog.getByRole('button', { name: 'Submit', exact: true }).click();
        await expect(page.getByText('0/4 Completed')).toBeVisible();
      });

      await step('Puzzle 1, before midnight', async () => {
        await expect(cg.submit).toHaveText(/^Submit/, NEXT_POSITION);
        await guess(page, expect, GUESSES[0]);
        await expect(page.getByText('1/4 Completed')).toBeVisible();
      });

      await step('Puzzle 2, after midnight: still the same game and day', async () => {
        await page.clock.setFixedTime(new Date(`${today}T00:00:05Z`));
        await expect(cg.submit).toHaveText(/^Submit/, NEXT_POSITION);
        await guess(page, expect, GUESSES[1]);
        await expect(page.getByText('2/4 Completed')).toBeVisible();
        await expect(cg.stat('Total Score')).toHaveText(String(totalAfter(2)));
        const days = (await redis.keys('chesserGuesser:submission:*')).map((key) => key.split(':')[2]);
        expect(days).toEqual([yesterday, yesterday]);
      });

      await step('Leave Ranked and come back: today’s puzzles, from the start', async () => {
        await expect(cg.endless).toBeEnabled();
        await cg.endless.click();
        await cg.ranked.click();
        await expect(page.getByText('0/4 Completed')).toBeVisible();
      });
    },

    /** The day's puzzles don't load: nothing to guess on until a retry gets them. */
    'ranked-unavailable': async ({ page, step, open, expect, redis }) => {
      const cg = ui(page);
      const api = '**/api/chesser-guesser/puzzles*';
      const failed = page.getByText('Couldn’t load today’s puzzles.');
      await seedPuzzles(redis, dateKey());

      await step('Choose Ranked while its puzzles fail to load: a message, no board or slider', async () => {
        // A 200 that isn't a puzzle set: a real error status would count as a problem with the page.
        await page.route(api, (route) => route.fulfill({ status: 200, body: '{}' }));
        await open();
        await cg.ranked.click();
        const dialog = page.getByRole('dialog', { name: 'Enter Your Username' });
        await dialog.getByLabel('Username').fill(USERNAME);
        await dialog.getByRole('button', { name: 'Submit', exact: true }).click();
        await expect(failed).toBeVisible();
        await expect(cg.slider).toBeHidden();
        await expect(cg.submit).toBeHidden();
      });

      await step('Retry once they load: puzzle 1 can be guessed', async () => {
        await page.unroute(api);
        await page.getByRole('button', { name: 'Retry', exact: true }).click();
        await expect(failed).toBeHidden();
        await expect(page.getByText(`${PUZZLES[0].turn} to move`)).toBeVisible();
        await guess(page, expect, GUESSES[0]);
        await expect(page.getByText('1/4 Completed')).toBeVisible();
        await expect(cg.stat('Total Score')).toHaveText(String(totalAfter(1)));
      });
    },

    /** Ranked: name yourself, play the day's four puzzles (resuming after a reload), reach the leaderboard. */
    'ranked-day': async ({ page, step, open, expect, redis }) => {
      const cg = ui(page);
      const date = dateKey();
      await seedPuzzles(redis, date);
      const submission = async (i) =>
        JSON.parse((await redis.get(`chesserGuesser:submission:${date}:${USERNAME}:${i}`)) ?? 'null');
      // The API refuses a second submission from one user within 2 seconds.
      let lastSubmit = 0;
      const play = async (i) => {
        await expect(page.getByText(`${PUZZLES[i].turn} to move`)).toBeVisible();
        await expect(cg.submit).toHaveText(/^Submit/, NEXT_POSITION);
        await page.waitForTimeout(Math.max(0, lastSubmit + 2_200 - Date.now()));
        await guess(page, expect, GUESSES[i]);
        lastSubmit = Date.now();
        await expect(cg.stat('Total Score')).toHaveText(String(totalAfter(i + 1)));
        await expect(page.getByText(`Last: +${SCORES[i]}`)).toBeVisible();
        await expect(page.getByText(`${i + 1}/4 Completed`)).toBeVisible();
        const saved = await submission(i);
        expect(saved, `submission ${i} stored`).toMatchObject({
          guess: GUESSES[i],
          actualEval: PUZZLES[i].eval,
          score: SCORES[i],
        });
      };

      const numbered = (i) => expect(page.getByText(`Puzzle #${i + 1} Complete`, { exact: true })).toBeVisible();

      await step('Ranked asks for a username first', async () => {
        await open();
        await cg.ranked.click();
        await expect(page.getByRole('dialog', { name: 'Enter Your Username' })).toBeVisible();
      });

      await step('Enter a username: the first puzzle loads', async () => {
        const dialog = page.getByRole('dialog', { name: 'Enter Your Username' });
        await dialog.getByLabel('Username').fill(USERNAME);
        await dialog.getByRole('button', { name: 'Submit', exact: true }).click();
        await expect(dialog).toBeHidden();
        await expect(page.getByText('0/4 Completed')).toBeVisible();
        await expect(cg.stat('Total Score')).toHaveText('0');
        await expect(page.getByText(`${PUZZLES[0].turn} to move`)).toBeVisible();
      });

      await step(`Puzzle 1: guess ${pawns(GUESSES[0])}, scored ${SCORES[0]} and stored`, async () => {
        await play(0);
        await numbered(0);
      });
      await step(`Puzzle 2: guess ${pawns(GUESSES[1])}, scored ${SCORES[1]} and stored`, async () => {
        await play(1);
        await numbered(1);
      });

      await step('Reload, choose Ranked: resumes at puzzle 3 with the score kept', async () => {
        await open();
        await cg.ranked.click();
        await expect(page.getByRole('dialog')).toBeHidden();
        await expect(page.getByText('2/4 Completed')).toBeVisible();
        await expect(cg.stat('Total Score')).toHaveText(String(totalAfter(2)));
      });

      await step(`Puzzle 3: guess ${pawns(GUESSES[2])}, scored ${SCORES[2]} and stored`, async () => {
        await play(2);
        await numbered(2);
      });
      await step(`Puzzle 4 (Black to move): guess ${pawns(GUESSES[3])}, results open`, async () => {
        await play(3);
        const results = page.getByRole('dialog', { name: 'Daily Results' });
        await expect(results).toBeVisible();
        await expect(results.getByText(`${USERNAME} (you)`)).toBeVisible();
        await expect(results.getByText(String(totalAfter(4)), { exact: true }).first()).toBeVisible();
        expect(await redis.zscore(`chesserGuesser:leaderboard:${date}`, USERNAME)).toBe(String(totalAfter(4)));
        await numbered(3);
      });

      await step('Close results: the leaderboard lists the player and the day is complete', async () => {
        await page
          .getByRole('dialog', { name: 'Daily Results' })
          .getByRole('button', { name: /close/i })
          .first()
          .click();
        await expect(page.getByText(`${USERNAME} (you)`).first()).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Daily complete' })).toBeVisible();
        await expect(cg.submit).toHaveText(/^Daily complete/);
        await expect(cg.submit).toBeDisabled();
      });

      await step('Reload, choose Ranked: still complete, no second play', async () => {
        await open();
        await cg.ranked.click();
        await expect(cg.submit).toHaveText(/^Daily complete/);
        await expect(cg.submit).toBeDisabled();
      });

      await step('Endless can still be played once the day is complete', async () => {
        await cg.endless.click();
        await expect(cg.submit).toHaveText(/^Submit/, NEXT_POSITION);
        await guess(page, expect, 150);
        await expect(cg.stat('Rounds Played')).toHaveText('1');
      });
    },
  },
};
