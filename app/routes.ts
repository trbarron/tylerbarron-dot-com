import { type RouteConfig, type RouteConfigEntry, index, route } from '@react-router/dev/routes';

/** API folders whose URLs were camelCase until January 2027, with their old names. */
const LEGACY_API: Record<string, string> = {
  'blunder-watch': 'blunderWatch',
  'book-club': 'bookClub',
  'camel-up-cup': 'camelUpCup',
  'chesser-guesser': 'chesserGuesser',
  'collaborative-checkmate': 'collaborativeCheckmate',
  'marginal-maia-mentor': 'maiaDrills',
  'media-profile': 'mediaProfile',
  'multiple-choice-chess': 'multipleChoiceChess',
  'opening-blitz': 'openingBlitz',
  'pokemon-cup': 'pokemonCup',
  'runescape-rascals': 'runescapeRascals',
};

/** The old URL of each renamed API route, so pages opened before the rename keep working. */
function withLegacyApi(routes: RouteConfigEntry[]): RouteConfigEntry[] {
  const legacy = routes.flatMap((entry) => {
    const [api, folder, name] = entry.path?.split('/') ?? [];
    if (api !== 'api' || !LEGACY_API[folder]) return [];
    const path = `api/${LEGACY_API[folder]}/${name === 'claim-win' ? 'claimWin' : name}`;
    return [{ ...entry, path, id: `legacy-${path}` }];
  });
  return [...legacy, ...routes];
}

export default withLegacyApi([
  index('routes/_index.tsx'),
  route('blog/:slug', 'routes/blog.$slug.tsx'),
  route('favicon.ico', 'routes/favicon[.]ico.ts'),
  route('healthcheck', 'routes/healthcheck.tsx'),

  // Shadow launch: deliberately absent from homepage, navigation and sitemap.
  route('book-club', 'routes/book-club.tsx'),
  route('snazzy-book-club-voting-tool', 'routes/book-club.alias.ts'),
  route('book-club/:pollId', 'routes/book-club.$pollId.tsx'),
  route('book-club/:pollId/host', 'routes/book-club.host.tsx'),
  route('api/book-club/poll', 'routes/api/book-club/poll.ts'),

  route('beyond-the-book', 'routes/beyond-the-book.tsx'),
  route('blunder-watch', 'routes/blunder-watch.tsx'),
  route('bouldering-tracker', 'routes/bouldering-tracker.tsx'),
  route('camel-up-cup', 'routes/camel-up-cup._index.tsx'),
  route('pokemon-cup', 'routes/pokemon-cup.tsx'),
  route('pokemon-cup/fight', 'routes/pokemon-fight.tsx'),
  route('camel-up-cup/2018', 'routes/camel-up-cup.2018.tsx'),
  // The live leaderboard moved up to /camel-up-cup; keep the old sub-path working.
  route('camel-up-cup/leaderboard', 'routes/camel-up-cup.leaderboard-redirect.ts'),
  route('cat-tracker', 'routes/cat-tracker._index.tsx'),
  route('cat-tracker/blog', 'routes/cat-tracker.blog.tsx'),
  route('chesser-guesser', 'routes/chesser-guesser.tsx'),
  route('collaborative-checkmate', 'routes/collaborative-checkmate._index.tsx'),
  route('collaborative-checkmate/:gameId/:playerId', 'routes/collaborative-checkmate.$gameId.$playerId.tsx'),
  route('generative-art', 'routes/generative-art.tsx'),
  route('marginal-maia-mentor', 'routes/marginal-maia-mentor.tsx'),
  route('opening-blitz', 'routes/opening-blitz.tsx'),
  route('pizza-rating', 'routes/pizza-rating.tsx'),
  route('runescape-rascals', 'routes/runescape-rascals.tsx'),
  route('vampire-survivors', 'routes/vampire-survivors.tsx'),
  route('vampire-survivors/rl', 'routes/vampire-survivors-rl.tsx'),
  route('api/vampire-survivors/scores', 'routes/api/vampire-survivors/scores.ts'),
  route('the-riddler', 'routes/the-riddler.tsx'),
  route('projects', 'routes/projects.tsx'),
  route('chess', 'routes/chess.tsx'),
  route('writing', 'routes/writing.tsx'),

  // Legacy camelCase and PascalCase URLs 301-redirect to the kebab-case
  // canonical routes (rendering the same content at both URLs hurt SEO).
  { path: 'boulderingTracker', file: 'routes/legacy-redirect.ts', id: 'legacy-bouldering-tracker' },
  { path: 'BoulderingTracker', file: 'routes/legacy-redirect.ts', id: 'legacy-bouldering-tracker-pascal' },
  { path: 'camelUpCup', file: 'routes/legacy-redirect.ts', id: 'legacy-camel-up-cup' },
  { path: 'CamelUpCup', file: 'routes/legacy-redirect.ts', id: 'legacy-camel-up-cup-pascal' },
  { path: 'catTracker', file: 'routes/legacy-redirect.ts', id: 'legacy-cat-tracker' },
  { path: 'CatTracker', file: 'routes/legacy-redirect.ts', id: 'legacy-cat-tracker-pascal' },
  { path: 'catTracker/blog', file: 'routes/legacy-redirect.ts', id: 'legacy-cat-tracker-blog' },
  { path: 'CatTracker/Blog', file: 'routes/legacy-redirect.ts', id: 'legacy-cat-tracker-blog-pascal' },
  { path: 'chesserGuesser', file: 'routes/legacy-redirect.ts', id: 'legacy-chesser-guesser' },
  { path: 'collaborativeCheckmate', file: 'routes/legacy-redirect.ts', id: 'legacy-collaborative-checkmate' },
  {
    path: 'collaborativeCheckmate/:gameId/:playerId',
    file: 'routes/legacy-redirect.ts',
    id: 'legacy-collaborative-checkmate-game',
  },
  { path: 'generativeArt', file: 'routes/legacy-redirect.ts', id: 'legacy-generative-art' },
  { path: 'GenerativeArt', file: 'routes/legacy-redirect.ts', id: 'legacy-generative-art-pascal' },
  { path: 'pizzaRating', file: 'routes/legacy-redirect.ts', id: 'legacy-pizza-rating' },
  { path: 'PizzaRating', file: 'routes/legacy-redirect.ts', id: 'legacy-pizza-rating-pascal' },
  { path: 'theRiddler', file: 'routes/legacy-redirect.ts', id: 'legacy-the-riddler' },
  { path: 'TheRiddler', file: 'routes/legacy-redirect.ts', id: 'legacy-the-riddler-pascal' },
  // Renamed projects: the old URL keeps working, query string and all.
  { path: 'maia-drills', file: 'routes/legacy-redirect.ts', id: 'legacy-maia-drills' },

  // Path matching is case-insensitive, so these also serve "/Set" and "/SSBM" (canonical links are lowercase).
  route('set', 'routes/set.tsx'),
  route('ssbm', 'routes/ssbm.tsx'),

  route('robots.txt', 'routes/robots[.]txt.ts'),
  route('sitemap.xml', 'routes/sitemap[.]xml.ts'),
  route('feed.xml', 'routes/feed[.]xml.ts'),

  route('api/chesser-guesser/puzzles', 'routes/api/chesser-guesser/puzzles.ts'),
  route('api/chesser-guesser/submit', 'routes/api/chesser-guesser/submit.ts'),
  route('api/chesser-guesser/leaderboard', 'routes/api/chesser-guesser/leaderboard.ts'),

  route('api/camel-up-cup/submit', 'routes/api/camel-up-cup/submit.ts'),

  route('api/pokemon-cup/submit', 'routes/api/pokemon-cup/submit.ts'),

  route('api/media-profile/share', 'routes/api/media-profile/share.ts'),
  route('api/media-profile/public', 'routes/api/media-profile/public.ts'),

  // Read-only; the party's orchestrator publishes to Redis.
  route('api/runescape-rascals/snapshot', 'routes/api/runescape-rascals/snapshot.ts'),

  route('api/blunder-watch/game', 'routes/api/blunder-watch/game.ts'),
  route('api/blunder-watch/submit', 'routes/api/blunder-watch/submit.ts'),
  route('api/blunder-watch/leaderboard', 'routes/api/blunder-watch/leaderboard.ts'),
  route('api/opening-blitz/player', 'routes/api/opening-blitz/player.ts'),
  route('api/opening-blitz/practice', 'routes/api/opening-blitz/practice.ts'),
  route('api/opening-blitz/run', 'routes/api/opening-blitz/run.ts'),
  route('api/opening-blitz/leaderboard', 'routes/api/opening-blitz/leaderboard.ts'),

  route('api/marginal-maia-mentor/decks', 'routes/api/marginal-maia-mentor/decks.ts'),
  route('api/marginal-maia-mentor/progress', 'routes/api/marginal-maia-mentor/progress.ts'),

  route('multiple-choice-chess', 'routes/multiple-choice-chess._index.tsx'),
  route('multiple-choice-chess/:gameId', 'routes/multiple-choice-chess.$gameId.tsx'),
  // Old links. They end in a player's id, which the page saves and removes.
  route('multiple-choice-chess/:gameId/:playerId', 'routes/multiple-choice-chess.$gameId.$playerId.tsx'),
  route('api/multiple-choice-chess/create', 'routes/api/multiple-choice-chess/create.ts'),
  route('api/multiple-choice-chess/join', 'routes/api/multiple-choice-chess/join.ts'),
  route('api/multiple-choice-chess/state', 'routes/api/multiple-choice-chess/state.ts'),
  route('api/multiple-choice-chess/move', 'routes/api/multiple-choice-chess/move.ts'),
  route('api/multiple-choice-chess/resign', 'routes/api/multiple-choice-chess/resign.ts'),
  route('api/multiple-choice-chess/claim-win', 'routes/api/multiple-choice-chess/claim-win.ts'),
  route('api/multiple-choice-chess/available', 'routes/api/multiple-choice-chess/available.ts'),

  route('api/collaborative-checkmate/join', 'routes/api/collaborative-checkmate/join.ts'),
  route('api/collaborative-checkmate/state', 'routes/api/collaborative-checkmate/state.ts'),
  route('api/collaborative-checkmate/action', 'routes/api/collaborative-checkmate/action.ts'),
  route('api/collaborative-checkmate/available', 'routes/api/collaborative-checkmate/available.ts'),

  // Catch-all 404 (must stay last) — serves the styled not-found page with a
  // 404 status while keeping the root loader (and analytics) active.
  route('*', 'routes/$.tsx'),
]) satisfies RouteConfig;
