import { type RouteConfig, index, route } from '@react-router/dev/routes';

export default [
  index('routes/_index.tsx'),
  route('blog/:slug', 'routes/blog.$slug.tsx'),
  route('favicon.ico', 'routes/favicon[.]ico.ts'),
  route('healthcheck', 'routes/healthcheck.tsx'),

  // Shadow launch: deliberately absent from homepage, navigation and sitemap.
  route('book-club', 'routes/book-club.tsx'),
  route('snazzy-book-club-voting-tool', 'routes/book-club.alias.ts'),
  route('book-club/:pollId', 'routes/book-club.$pollId.tsx'),
  route('book-club/:pollId/host', 'routes/book-club.host.tsx'),
  route('api/bookClub/poll', 'routes/api/book-club/poll.ts'),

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
  route('marginal-maia-mentor', 'routes/maia-drills.tsx'),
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

  // Path matching is case-insensitive, so "set" also serves "/Set" (canonical link points at /set).
  route('set', 'routes/set.tsx'),
  route('SSBM', 'routes/ssbm.tsx'),

  route('robots.txt', 'routes/robots[.]txt.ts'),
  route('sitemap.xml', 'routes/sitemap[.]xml.ts'),
  route('feed.xml', 'routes/feed[.]xml.ts'),

  route('api/chesserGuesser/puzzles', 'routes/api/chesser-guesser/puzzles.ts'),
  route('api/chesserGuesser/submit', 'routes/api/chesser-guesser/submit.ts'),
  route('api/chesserGuesser/leaderboard', 'routes/api/chesser-guesser/leaderboard.ts'),

  route('api/camelUpCup/submit', 'routes/api/camel-up-cup/submit.ts'),

  route('api/pokemonCup/submit', 'routes/api/pokemon-cup/submit.ts'),

  route('api/mediaProfile/share', 'routes/api/media-profile/share.ts'),
  route('api/mediaProfile/public', 'routes/api/media-profile/public.ts'),

  // Read-only; the party's orchestrator publishes to Redis.
  route('api/runescapeRascals/snapshot', 'routes/api/runescape-rascals/snapshot.ts'),

  route('api/blunderWatch/game', 'routes/api/blunder-watch/game.ts'),
  route('api/blunderWatch/submit', 'routes/api/blunder-watch/submit.ts'),
  route('api/blunderWatch/leaderboard', 'routes/api/blunder-watch/leaderboard.ts'),
  route('api/openingBlitz/player', 'routes/api/opening-blitz/player.ts'),
  route('api/openingBlitz/practice', 'routes/api/opening-blitz/practice.ts'),
  route('api/openingBlitz/run', 'routes/api/opening-blitz/run.ts'),
  route('api/openingBlitz/leaderboard', 'routes/api/opening-blitz/leaderboard.ts'),

  route('api/maiaDrills/decks', 'routes/api/maia-drills/decks.ts'),
  route('api/maiaDrills/progress', 'routes/api/maia-drills/progress.ts'),

  route('multiple-choice-chess', 'routes/multiple-choice-chess._index.tsx'),
  route('multiple-choice-chess/:gameId/:playerId', 'routes/multiple-choice-chess.$gameId.$playerId.tsx'),
  route('api/multipleChoiceChess/create', 'routes/api/multiple-choice-chess/create.ts'),
  route('api/multipleChoiceChess/join', 'routes/api/multiple-choice-chess/join.ts'),
  route('api/multipleChoiceChess/state', 'routes/api/multiple-choice-chess/state.ts'),
  route('api/multipleChoiceChess/move', 'routes/api/multiple-choice-chess/move.ts'),
  route('api/multipleChoiceChess/resign', 'routes/api/multiple-choice-chess/resign.ts'),
  route('api/multipleChoiceChess/claimWin', 'routes/api/multiple-choice-chess/claim-win.ts'),
  route('api/multipleChoiceChess/available', 'routes/api/multiple-choice-chess/available.ts'),

  route('api/collaborativeCheckmate/join', 'routes/api/collaborative-checkmate/join.ts'),
  route('api/collaborativeCheckmate/state', 'routes/api/collaborative-checkmate/state.ts'),
  route('api/collaborativeCheckmate/action', 'routes/api/collaborative-checkmate/action.ts'),
  route('api/collaborativeCheckmate/available', 'routes/api/collaborative-checkmate/available.ts'),

  // Catch-all 404 (must stay last) — serves the styled not-found page with a
  // 404 status while keeping the root loader (and analytics) active.
  route('*', 'routes/$.tsx'),
] satisfies RouteConfig;
