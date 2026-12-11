// Marginal Maia Mentor journeys. Feature notes: .claude/skills/verify-page/features/maia-drills.md
//
//   npm run verify -- --journey maia-drills

import { createHash } from 'node:crypto';

// What a returning visitor's browser holds after building a deck (saveForm).
const SAVED_FORM = {
  source: 'chesscom',
  username: 'verify_bot',
  maxGames: 75,
  excludeBullet: false,
  settings: { delta: 250, thresholdWin: 12, alsoGoodWin: 3, depth: 14, skipMoves: 6 },
};

// Seeded favorite deck for Bombadil (scripts/bombadil.mjs) so exploration can
// open and drill cards against scratch Redis without hitting live Lichess/Chess.com.
const SEED_DECK_ID = 'bombadil0001';
const SEED_EDIT_TOKEN = 'bombadil_edit_token_000000000001';
const SEED_CREATED_AT = '2026-10-01T12:00:00.000Z';
const SEED_DECK = {
  v: 1,
  source: 'lichess',
  username: 'verify_bot',
  favorite: true,
  excludeBullet: true,
  createdAt: SEED_CREATED_AT,
  newestGameAt: Date.parse(SEED_CREATED_AT),
  settings: { delta: 200, thresholdWin: 10, alsoGoodWin: 3, depth: 12, skipMoves: 4 },
  stats: { games: 12, positions: 340, disagreements: 41 },
  cards: [
    {
      id: 'seedgame1-6',
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      ply: 6,
      color: 'w',
      played: { uci: 'b1c3', san: 'Nc3' },
      target: { uci: 'f3g5', san: 'Ng5', prob: 0.42 },
      evalPlayed: 15,
      evalTarget: 120,
      userElo: 1450,
      targetElo: 1650,
      oppElo: 1460,
      opponent: 'seed_opp_1',
      speed: 'rapid',
    },
    {
      id: 'seedgame2-5',
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 2 3',
      ply: 5,
      color: 'b',
      played: { uci: 'g8f6', san: 'Nf6' },
      target: { uci: 'g7g6', san: 'g6', prob: 0.65 },
      evalPlayed: 220,
      evalTarget: -40,
      userElo: 1450,
      targetElo: 1650,
      oppElo: 1440,
      opponent: 'seed_opp_2',
      speed: 'blitz',
    },
    {
      id: 'seedgame3-8',
      fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5',
      ply: 8,
      color: 'w',
      played: { uci: 'h2h3', san: 'h3' },
      target: { uci: 'c2c3', san: 'c3', prob: 0.51 },
      evalPlayed: -45,
      evalTarget: 65,
      userElo: 1450,
      targetElo: 1650,
      oppElo: 1475,
      opponent: 'seed_opp_3',
      speed: 'rapid',
    },
  ],
};

/** Seed one favorited 3-card deck into scratch Redis. Used by scripts/bombadil.mjs. */
export const seed = async (redis) => {
  const tokenHash = createHash('sha256').update(SEED_EDIT_TOKEN).digest('hex');
  const summary = {
    id: SEED_DECK_ID,
    username: SEED_DECK.username,
    source: SEED_DECK.source,
    settings: SEED_DECK.settings,
    stats: SEED_DECK.stats,
    cardCount: SEED_DECK.cards.length,
    createdAt: SEED_DECK.createdAt,
  };
  await redis
    .multi()
    .set(`maiaDrills:deck:${SEED_DECK_ID}`, JSON.stringify(SEED_DECK))
    .set(`maiaDrills:edit:${SEED_DECK_ID}`, tokenHash)
    .zadd('maiaDrills:favorites', Date.now(), SEED_DECK_ID)
    .hset('maiaDrills:favoriteSummaries', SEED_DECK_ID, JSON.stringify(summary))
    .exec();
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
