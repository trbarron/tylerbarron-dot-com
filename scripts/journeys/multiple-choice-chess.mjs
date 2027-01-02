// The engine downloads (about 7 MB), then thinks for a second or two per move.
const ENGINE = { timeout: 60_000 };
// A waiting player polls every 4 seconds, and every 1.2 during the game.
const NEXT_POLL = { timeout: 15_000 };
const gameKey = (id) => `multipleChoiceChess:game:${id}`;

/** The game's own address, without a player's id. */
const gameUrl = (id) => new RegExp(`/multiple-choice-chess/${id}$`);

/** The four moves offered, beside the board. Their names are the moves, which the engine decides. */
const choices = (page) => page.locator('main div.grid-cols-2 > button');

/** Create a game as White and seat Black through the invite link. Returns the game's code. */
async function startGame({ page, black, step, open, expect }) {
  let id;
  await step('Create a game: an invite link to share', async () => {
    await open();
    await page.getByRole('button', { name: 'Create New Game' }).click();
    await expect(page.getByText('Waiting for opponent to join...')).toBeVisible(ENGINE);
    id = new URL(page.url()).pathname.split('/')[2];
    await expect(page).toHaveURL(gameUrl(id));
    await expect(page.locator('main input[readonly]')).toHaveValue(new RegExp(`\\?join=${id}$`));
  });

  await step(
    'The opponent opens the invite link: seated as Black, waiting for White',
    async () => {
      await black.goto(await page.locator('main input[readonly]').inputValue());
      await expect(black).toHaveURL(gameUrl(id));
      await expect(black.getByText("Opponent's turn", { exact: true })).toBeVisible(ENGINE);
    },
    { on: black },
  );
  return id;
}

/** Pick the first choice offered. */
async function pickMove(page, expect) {
  await expect(page.getByText('Your turn', { exact: true })).toBeVisible(ENGINE);
  await expect(choices(page)).toHaveCount(4, ENGINE);
  await choices(page).first().click();
  await expect(page.getByText("Opponent's turn", { exact: true })).toBeVisible(NEXT_POLL);
}

export default {
  route: '/multiple-choice-chess',
  redis: true,
  upstreams: [{ label: 'Stockfish download (unpkg)', url: 'https://unpkg.com/stockfish@18.0.7/package.json' }],
  journeys: {
    /** The lobby lists a waiting game; joining from it seats you as Black and takes it off the list. */
    'join-from-lobby': async ({ page, newPage, step, open, expect, redis, origin }) => {
      const lobby = async (player) => {
        await player.goto(`${origin}/multiple-choice-chess`, { waitUntil: 'load' });
      };
      const black = await newPage('black');
      await step('With no games waiting, the lobby says so', async () => {
        await open();
        await expect(page.getByText('No open games yet')).toBeVisible(NEXT_POLL);
      });

      let id;
      await step('Create a game', async () => {
        await page.getByRole('button', { name: 'Create New Game' }).click();
        await expect(page.getByText('Waiting for opponent to join...')).toBeVisible(ENGINE);
        id = new URL(page.url()).pathname.split('/')[2];
      });

      await step(
        'Another player joins it from Open Games: seated as Black',
        async () => {
          await lobby(black);
          await black.getByRole('button', { name: new RegExp(`^${id} .*Join$`) }).click(NEXT_POLL);
          await expect(black).toHaveURL(gameUrl(id));
          await expect(black.getByText("Opponent's turn", { exact: true })).toBeVisible(ENGINE);
          expect(await redis.hget(gameKey(id), 'status')).toBe('active');
        },
        { on: black },
      );

      const third = await newPage('third');
      await step(
        'A third player’s lobby no longer lists it',
        async () => {
          await lobby(third);
          await expect(third.getByText('No open games yet')).toBeVisible(NEXT_POLL);
        },
        { on: third },
      );
    },

    /** Two browsers: create, join by link, trade moves, resign, and both see the result. */
    'play-and-resign': async ({ page, newPage, step, open, expect, redis }) => {
      const black = await newPage('black');
      const id = await startGame({ page, black, step, open, expect });

      await step('White picks one of four moves: saved, and Black’s turn', async () => {
        await pickMove(page, expect);
        const game = await redis.hgetall(gameKey(id));
        expect(game).toMatchObject({ turn: 'black', whiteMoves: '1', status: 'active' });
        expect(JSON.parse(game.lastMoveChoices)).toHaveLength(4);
      });

      await step('Black sees the move and answers', () => pickMove(black, expect), { on: black });

      await step('White gets the turn back, with four new choices', async () => {
        await expect(page.getByText('Your turn', { exact: true })).toBeVisible(NEXT_POLL);
        await expect(choices(page)).toHaveCount(4, ENGINE);
      });

      await step(
        'Black resigns while White is choosing: Black sees the loss',
        async () => {
          await black.getByRole('button', { name: 'Resign' }).click();
          await black
            .getByRole('dialog', { name: 'Resign this game?' })
            .getByRole('button', { name: 'Resign' })
            .click();
          await expect(black.getByRole('dialog', { name: 'You lose' })).toBeVisible();
          expect(await redis.hgetall(gameKey(id))).toMatchObject({ result: 'white', resultReason: 'resignation' });
        },
        { on: black },
      );

      await step('White is told without having to move', async () => {
        await expect(page.getByRole('dialog', { name: 'You win!' })).toBeVisible({ timeout: 30_000 });
      });

      await step('Reload: the game is still over', async () => {
        await page.reload();
        await expect(page.getByRole('dialog', { name: 'You win!' })).toBeVisible(ENGINE);
      });
    },

    /** The address bar names the game and nobody's side: safe to share, and enough to come back. */
    'share-the-address': async ({ page, newPage, step, open, expect, redis, origin }) => {
      const turn = (player, label) => expect(player.getByText(label, { exact: true })).toBeVisible(ENGINE);
      let url;
      await step('Create a game and reload: still waiting for an opponent', async () => {
        await open();
        await page.getByRole('button', { name: 'Create New Game' }).click();
        await expect(page.getByText('Waiting for opponent to join...')).toBeVisible(ENGINE);
        await page.reload();
        await expect(page.getByText('Waiting for opponent to join...')).toBeVisible(ENGINE);
        url = page.url();
      });
      const id = new URL(url).pathname.split('/')[2];

      const black = await newPage('black');
      const watcher = await newPage('watcher');
      await step(
        'Two people open the address: each may join',
        async () => {
          for (const visitor of [black, watcher]) {
            await visitor.goto(url);
            await expect(visitor.getByRole('button', { name: 'Join Game' })).toBeVisible(NEXT_POLL);
          }
          expect(await redis.hget(gameKey(id), 'status')).toBe('waiting');
        },
        { on: watcher },
      );

      await step(
        'One joins: seated as Black, at the same address',
        async () => {
          await black.getByRole('button', { name: 'Join Game' }).click();
          await turn(black, "Opponent's turn");
          await expect(black).toHaveURL(gameUrl(id));
        },
        { on: black },
      );

      await step(
        'The other watches: no choices and no Resign',
        async () => {
          await turn(watcher, "White's turn");
          await expect(watcher.getByRole('button', { name: 'Join Game' })).toHaveCount(0);
          await pickMove(page, expect);
          await turn(watcher, "Black's turn");
          await expect(choices(watcher)).toHaveCount(0);
          await expect(watcher.getByRole('button', { name: 'Resign' })).toHaveCount(0);
        },
        { on: watcher },
      );

      const reopened = await black.context().newPage();
      await step(
        'Black closes the tab and opens the address again: still Black',
        async () => {
          await black.close();
          await reopened.goto(url);
          await pickMove(reopened, expect);
        },
        { on: reopened },
      );

      const old = await newPage('old link');
      await step(
        'An old link with White’s id still plays as White, and the id leaves the address and the history',
        async () => {
          await old.goto(`${url}/${await redis.hget(gameKey(id), 'whiteId')}`);
          await turn(old, 'Your turn');
          await expect(old).toHaveURL(gameUrl(id));
          expect(await old.evaluate(() => window.history.length)).toBe(2); // about:blank, then this
          await old.goBack();
          expect(old.url()).toBe('about:blank');
          await old.goto(`${origin}/multiple-choice-chess/${id}`);
        },
        { on: old },
      );

      await step(
        'White resigns: the watcher sees who won',
        async () => {
          await page.getByRole('button', { name: 'Resign' }).click();
          await page.getByRole('dialog', { name: 'Resign this game?' }).getByRole('button', { name: 'Resign' }).click();
          await expect(watcher.getByRole('dialog', { name: 'Black wins' })).toBeVisible(NEXT_POLL);
        },
        { on: watcher },
      );
    },

    /** Thinking is not leaving: with no time controls, a player choosing a move stays present. */
    'long-think': async ({ page, newPage, step, open, expect, redis }) => {
      const black = await newPage('black');
      const id = await startGame({ page, black, step, open, expect });
      await step('White’s choices appear', () => expect(choices(page)).toHaveCount(4, ENGINE));

      await step('White thinks without moving: the server still hears from them', async () => {
        const before = Number(await redis.hget(gameKey(id), 'whiteLastSeen'));
        await expect
          .poll(async () => Number(await redis.hget(gameKey(id), 'whiteLastSeen')), { timeout: 40_000 })
          .toBeGreaterThan(before);
        await expect(choices(page)).toHaveCount(4);
      });
    },

    /** The engine's download drops once: the page fetches it again without being asked. */
    'engine-download-drops': async ({ page, step, open, expect }) => {
      let requests = 0;
      await page.route('**/stockfish-*.wasm', (route) => (++requests === 1 ? route.abort('failed') : route.continue()));
      await step('Create a game while the engine download fails once: the engine still loads', async () => {
        await open();
        await page.getByRole('button', { name: 'Create New Game' }).click();
        await expect(page.getByText('Waiting for opponent to join...')).toBeVisible({ timeout: 30_000 });
        expect(requests).toBeGreaterThan(1);
      });
    },

    /** The connection drops right after a move is saved: the page recovers by itself. */
    'lost-refetch': async ({ page, newPage, step, open, expect }) => {
      const black = await newPage('black');
      await startGame({ page, black, step, open, expect });

      await step('White’s move is saved but the reply about it is lost', async () => {
        await expect(choices(page)).toHaveCount(4, ENGINE);
        let dropped = false;
        await page.route('**/api/multiple-choice-chess/state*', async (route) => {
          if (dropped) return route.fallback();
          dropped = true;
          return route.fulfill({ status: 200, body: 'not json' });
        });
        await choices(page).first().click();
        await expect(page.getByText("Opponent's turn", { exact: true })).toBeVisible(NEXT_POLL);
        await expect.poll(() => dropped).toBe(true);
      });

      await step('Black answers', () => pickMove(black, expect), { on: black });
      await step('White gets the turn back', async () => {
        await expect(page.getByText('Your turn', { exact: true })).toBeVisible(NEXT_POLL);
        await expect(choices(page)).toHaveCount(4, ENGINE);
      });
    },
  },
};
