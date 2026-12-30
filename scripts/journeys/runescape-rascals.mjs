import { gzipSync } from 'node:zlib';

const MINUTE = 60_000;
const NAMES = ['Bram', 'Mike', 'Trish', 'Wren'];
const ASSETS = '/images/rascals-live';
const VIEWS = 8;

const fastBot = (name, i, now) => ({
  name,
  action: 'fish (lobster)',
  actionSince: now - MINUTE,
  location: 'Karamja dock',
  pos: { x: 3200 + i * 12, z: 3210 + i * 8 },
  hp: { cur: 10, max: 12 },
});

/** A small party as the orchestrator publishes it: `fast`, then the slower sections. */
function party(now) {
  const { fast, core, log, history, achievements } = {
    fast: { generatedAt: now, lastEventAt: now, uptimeMin: 90, bots: NAMES.map((n, i) => fastBot(n, i, now)) },
    core: {
      assetBase: ASSETS,
      partyTotal: 460,
      bots: NAMES.map((name, i) => ({
        ...fastBot(name, i, now),
        totalLevel: 100 + i * 10,
        combat: 20,
        trail: [],
        skills: [{ name: 'fishing', level: 40 + i }],
        missing: [],
        goal: 'Cook for the party',
        deaths: i,
        shotAt: now - MINUTE,
        portraitVersion: 'v1',
        portraitAngles: VIEWS,
      })),
      plan: null,
      teamGoal: {
        mission: 'Everyone wears steel armour.',
        title: 'Steel for all',
        why: 'Safer roads',
        milestones: [
          { id: 1, what: 'Mine 40 iron ore', needs: 'mining', done: true },
          { id: 2, what: 'Smelt 40 steel bars', needs: 'smithing', done: false },
        ],
        proposedBy: 'Trish',
        council: 3,
        set: now - 30 * MINUTE,
        unanimous: true,
      },
      // One more than fits the first five.
      board: Array.from({ length: 6 }, (_, i) => ({
        id: i + 1,
        t: now - (6 - i) * MINUTE,
        from: NAMES[i % 4],
        to: 'all',
        text: `Board post ${i + 1}`,
      })),
      landmarks: [{ name: 'Lumbridge castle', short: 'Lumbridge', x: 3222, z: 3218 }],
      party: { costPerHour: 0.5, cacheHitRate: 0.8, councils: 3, councilsAgreed: 3 },
      spend: { usd: 1.25, budgetUsd: 20, calls: 42, model: 'test' },
    },
    // Twelve decisions, three each: two more than the log shows at first.
    log: {
      log: Array.from({ length: 12 }, (_, i) => ({
        t: now - (12 - i) * MINUTE,
        bot: NAMES[i % 4],
        kind: 'decided',
        title: `Decision ${i + 1}`,
      })),
    },
    history: {
      history: Array.from({ length: 5 }, (_, i) => ({
        t: now - (5 - i) * MINUTE,
        levels: Object.fromEntries(NAMES.map((n, k) => [n, 96 + i + k * 10])),
      })),
    },
    achievements: { achievements: [{ id: 'first-steel', name: 'First steel bar', by: 'Wren', t: now - MINUTE }] },
  };
  return { fast, core, log, history, achievements };
}

const publishFast = (redis, fast) => redis.set('runescapeRascals:snapshot:fast', JSON.stringify(fast));

async function publish(redis, now) {
  const { fast, ...sections } = party(now);
  for (const [name, value] of Object.entries(sections))
    await redis.set(`runescapeRascals:snapshot:${name}`, gzipSync(JSON.stringify(value)));
  await publishFast(redis, fast);
  return fast;
}

/** The publisher uploads portraits and screenshots to the bucket. Any picture will do here. */
const servePictures = (page) =>
  page.route(`**${ASSETS}/**`, (route) =>
    route.fulfill({ path: 'public/images/runescape-rascals/portraits/bram-head.png', contentType: 'image/png' }),
  );

const character = (page, name) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });

export default {
  route: '/runescape-rascals',
  redis: true,
  journeys: {
    /** The party is playing: look around, then see it move without a reload. */
    live: async ({ page, step, open, expect, redis }) => {
      await servePictures(page);
      const fast = await publish(redis, Date.now());

      await step('Open while the party plays: Live, four characters and their mission', async () => {
        await open();
        await expect(page.getByText('Live', { exact: true })).toBeVisible();
        for (const [i, name] of NAMES.entries()) {
          await expect(character(page, name)).toContainText(`${100 + i * 10}`);
          await expect(character(page, name)).toContainText('Fishing lobster');
        }
        await expect(page.getByText('Mission: Steel for all')).toBeVisible();
        await expect(page.getByText('Smelt 40 steel bars')).toBeVisible();
        await expect(page.getByText('Mine 40 iron ore')).toBeHidden();
      });

      await step('View Wren’s character and turn it with the arrow keys, both ways', async () => {
        await page.getByRole('button', { name: "View Wren's character" }).click();
        const figure = page.getByRole('group', { name: 'Rotate Wren' });
        await expect(page.getByAltText(`Wren's head, view 1 of ${VIEWS}`)).toBeVisible();
        await figure.press('ArrowRight');
        await expect(page.getByAltText(`Wren's head, view 2 of ${VIEWS}`)).toBeVisible();
        await figure.press('ArrowLeft');
        await figure.press('ArrowLeft');
        await expect(page.getByAltText(`Wren's full figure, view ${VIEWS} of ${VIEWS}`)).toBeVisible();
      });

      await step('Close it and open Mike’s screen', async () => {
        await page.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(page.getByRole('group', { name: 'Rotate Wren' })).toBeHidden();
        await page.getByRole('button', { name: "View Mike's screen" }).click();
        await expect(page.getByAltText('In-game view from Mike')).toBeVisible();
      });

      const log = page.getByRole('group', { name: 'Filter the log' });
      const decisions = page.getByText(/^Decision \d+$/);
      await step('Decision log: newest ten, then all twelve, then only Trish’s three', async () => {
        await expect(decisions).toHaveCount(10);
        await expect(decisions.first()).toHaveText('Decision 12');
        await page.getByRole('button', { name: 'Show more (2)' }).click();
        await expect(decisions).toHaveCount(12);
        await log.getByRole('button', { name: 'Trish' }).click();
        await expect(decisions).toHaveText(['Decision 11', 'Decision 7', 'Decision 3']);
      });

      await step('Message board: the sixth post is behind Show all', async () => {
        const posts = page.getByText(/^Board post \d$/);
        await expect(posts).toHaveCount(5);
        await page.getByRole('button', { name: 'Show all 6' }).click();
        await expect(posts).toHaveCount(6);
      });

      await step('Wren starts mining: the page shows it without a reload', async () => {
        const now = Date.now();
        const bots = fast.bots.map((b) => (b.name === 'Wren' ? { ...b, action: 'mine (iron)', location: 'Mine' } : b));
        await publishFast(redis, { ...fast, generatedAt: now, bots });
        // The page asks every 15 seconds.
        await expect(character(page, 'Wren')).toContainText('Mining iron', { timeout: 40_000 });
        await expect(character(page, 'Mike')).toContainText('Fishing lobster');
      });
    },

    /** No live run: the saved one, dated and clearly not live. */
    archive: async ({ page, step, open, expect, redis }) => {
      await servePictures(page);
      const { fast, core, ...rest } = party(Date.parse('2026-11-20T12:00:00Z'));
      // The archive has no image address; the page knows where the pictures stay.
      const saved = {
        ...core,
        ...Object.assign({}, ...Object.values(rest)),
        ...fast,
        bots: core.bots,
        assetBase: undefined,
      };
      await redis.set('runescapeRascals:archive', gzipSync(JSON.stringify(saved)));

      await step('Open with only the archive: last seen, its date and last known locations', async () => {
        await open();
        await expect(page.getByText(/^Last seen \d+h ago$/)).toBeVisible();
        await expect(page.getByText('Last activity · 2026-11-20')).toBeVisible();
        await expect(page.getByText('Last known locations')).toBeVisible();
        await expect(page.getByText('Live', { exact: true })).toBeHidden();
        for (const name of NAMES) await expect(character(page, name)).toBeVisible();
      });
    },

    /** Nothing published or saved. */
    offline: async ({ page, step, open, expect }) => {
      await step('Open with nothing saved: the party is offline', async () => {
        await open();
        await expect(page.getByText('The party is offline')).toBeVisible();
        await expect(page.getByRole('article')).toHaveCount(0);
      });
    },
  },
};
