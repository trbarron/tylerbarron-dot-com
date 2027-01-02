// Project-specific commits take a kebab-case scope below; non-project commits omit it.
// A project's scope is its URL. Avoid other spellings (rr, cc, rascals, maia, pizza, chesserGuesser).

export const PROJECTS = {
  'book-club': 'Book club voting (/book-club), unlisted',
  'runescape-rascals': 'Runescape Rascals (/runescape-rascals), the agent party dashboard',
  'vampire-survivors': 'Vampire Survivors Bot Lab (/vampire-survivors)',
  'marginal-maia-mentor': 'Marginal Maia Mentor (/marginal-maia-mentor), once Maia Drills',
  'opening-blitz': 'Opening Blitz (/opening-blitz), the timed repertoire drill',
  'beyond-the-book': 'Beyond the Book (/beyond-the-book), playing on against Maia after the book',
  'pizza-rating': 'Pizza Rating and the pizza map (/pizza-rating)',
  'chesser-guesser': 'Chesser Guesser (/chesser-guesser)',
  'collaborative-checkmate': 'Collaborative Checkmate (/collaborative-checkmate)',
  'blunder-watch': 'Blunder Watch (/blunder-watch)',
  'multiple-choice-chess': 'Multiple Choice Chess (/multiple-choice-chess)',
  'cat-tracker': 'Cat Tracker (/cat-tracker)',
  'camel-up-cup': 'Camel Up Cup (/camel-up-cup)',
  'pokemon-cup': 'Pokémon Cup (/pokemon-cup)',
  'bouldering-tracker': 'Bouldering Tracker (/bouldering-tracker)',
  'generative-art': 'Generative Art (/generative-art)',
  'the-riddler': 'The Riddler (/the-riddler)',
  set: 'Set (/set)',
  ssbm: 'SSBM (/ssbm)',
  'pokemon-fight': 'Pokémon Fight (/pokemon-cup/fight), battle sim under Pokémon Cup',
  'media-profile': 'Media Format Appreciation Profile (embedded in /blog/media-format-appreciation-profile)',
  'critical-d4': 'Critical d4 (embedded in /blog/archimedean-d4)',
};

export const SHARED = {
  chess: 'the chess plumbing several projects share (board, engine, move helpers)',
  site: 'the site shell: navbar, footer, shared components, copy, favicon, layout',
  blog: 'blog posts and their pipeline (/blog)',
  og: 'OG share cards and their generator',
  deps: 'dependency updates',
  'deps-dev': 'development dependency updates (Dependabot)',
  misc: 'developer tooling and scripts that serve no single project (PR screenshots, CI helpers)',
};

export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [2, 'always', [...Object.keys(PROJECTS), ...Object.keys(SHARED)]],
  },
};
