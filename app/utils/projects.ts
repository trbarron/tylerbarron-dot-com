/** Groups are in display order. Chess tools are listed once under /chess. */
export const PROJECT_CATEGORIES = [
  { id: 'tools', label: 'Tools & games' },
  { id: 'experiments', label: 'Experiments' },
  { id: 'archive', label: 'Archive' },
] as const;

export const CHESS_CATEGORIES = [
  { id: 'play', label: 'Play' },
  { id: 'practice', label: 'Practice' },
  { id: 'evaluate', label: 'Evaluate' },
] as const;

export type ProjectCategory = (typeof PROJECT_CATEGORIES | typeof CHESS_CATEGORIES)[number]['id'];

export type Project = {
  title: string;
  description: string;
  /** A site path (`/chesser-guesser`) or an absolute URL for an external project. */
  url: string;
} & (
  | { category: ProjectCategory }
  // Once a post owns a dashboard, keep its URL in the sitemap but out of the directories.
  | { category: 'article'; article: `/blog/${string}` }
);

export const PROJECTS: Project[] = [
  {
    title: 'Chess Tools',
    description: 'Play with friends, practice openings, or spot mistakes',
    url: '/chess',
    category: 'tools',
  },
  {
    title: 'Cat Work Tracker',
    description: 'See how long the cat spent in the office',
    url: '/cat-tracker',
    category: 'tools',
  },
  {
    title: 'National Pizza Ratings',
    description: 'Check the pizza score for your town',
    url: '/pizza-rating',
    category: 'tools',
  },
  {
    title: 'Pokémon Cup 2k27',
    description: 'Enter a bot in a Gen 3 Pokémon tournament',
    url: '/pokemon-cup',
    category: 'tools',
  },
  {
    title: 'Camel Up Cup',
    description: 'Enter a bot or check the tournament standings',
    url: '/camel-up-cup',
    category: 'tools',
  },
  {
    title: 'YouTube Speed Sense',
    description: 'Adjust video playback speed based on categories',
    url: 'https://chromewebstore.google.com/detail/youtube-speed-sense/efgmcojhefjjdpdnnmclekblhpaiaedo',
    category: 'tools',
  },
  {
    title: 'Spheroid Zero',
    description: 'A Godot game, a game jam submission',
    url: 'https://trbarron.itch.io/spheroid-zero',
    category: 'tools',
  },

  // Experiments
  {
    title: 'Runescape Rascals',
    description: 'Four AI agents playing a RuneScape-style world together',
    url: '/runescape-rascals',
    category: 'experiments',
  },
  {
    title: 'Vampire Survivors Bot Lab',
    description: 'Compare bot and human scores and watch a run from the browser demo',
    url: '/vampire-survivors',
    category: 'experiments',
  },

  // Archive
  { title: 'Planomancer', description: 'A card battler', url: '/blog/planomancer', category: 'archive' },
  {
    title: 'Stardew Valley Mod: LLM Dialog',
    description: 'Replacing character dialogue with AI-generated responses',
    url: '/blog/stardewLLMDialog',
    category: 'archive',
  },
  {
    title: 'Super Smash Bros. Melee Mods',
    description: 'Collection of hardware and software mods',
    url: '/SSBM',
    category: 'archive',
  },
  {
    title: "FiveThirtyEight's The Riddler",
    description: 'Math puzzles and problems',
    url: '/the-riddler',
    category: 'archive',
  },
  { title: 'Set', description: 'Using computer vision to play a board game', url: '/set', category: 'archive' },
  {
    title: 'Bouldering Tracker',
    description: 'Using computer vision to track climbing style',
    url: '/bouldering-tracker',
    category: 'archive',
  },
  {
    title: 'Vestaboard Display Controller',
    description: 'Showing information in a split-flap display',
    url: '/blog/vestaboardController',
    category: 'archive',
  },
  {
    title: 'Smart Cycling Fan Controller',
    description: 'Tying heart rate to fan speed',
    url: '/blog/smartCyclingFanController',
    category: 'archive',
  },
  {
    title: 'Generative Art',
    description: 'Dive into plotters and generative art',
    url: '/generative-art',
    category: 'archive',
  },

  // Play
  {
    title: 'Collaborative Checkmate',
    description: 'Play chess with your friends',
    url: '/collaborative-checkmate',
    category: 'play',
  },
  {
    title: 'Multiple Choice Chess',
    description: 'Pick the best move from four engine-generated options',
    url: '/multiple-choice-chess',
    category: 'play',
  },

  // Practice
  {
    title: 'Opening Blitz',
    description: 'Drill your opening repertoire against a shot clock',
    url: '/opening-blitz',
    category: 'practice',
  },
  {
    title: 'Beyond the Book',
    description: 'Play on against Maia where your opening preparation ends',
    url: '/beyond-the-book',
    category: 'practice',
  },
  {
    title: 'Marginal Maia Mentor',
    description: 'Flashcards from the moves a slightly stronger you would have played',
    url: '/marginal-maia-mentor',
    category: 'practice',
  },

  // Evaluate
  {
    title: 'Chesser Guesser',
    description: 'Can you tell who is winning the chess game?',
    url: '/chesser-guesser',
    category: 'evaluate',
  },
  {
    title: 'Blunder Watch',
    description: 'Spot the blunders as a chess game plays out',
    url: '/blunder-watch',
    category: 'evaluate',
  },
];

/** Hand-picked homepage cards, independent of directory order. */
const FEATURED_URLS = ['/cat-tracker', '/chess', '/pizza-rating', '/camel-up-cup'];

export const FEATURED_PROJECTS: Project[] = FEATURED_URLS.map((url) => {
  const project = PROJECTS.find((p) => p.url === url);
  if (!project) throw new Error(`Featured project ${url} is not in PROJECTS`);
  if (project.category === 'article') throw new Error(`Article-only project ${url} cannot be featured`);
  return project;
});

export function isExternal(url: string): boolean {
  return /^https?:\/\//.test(url);
}

/** Project pages on this site (not blog posts, not external links), for the sitemap. */
export const PROJECT_PATHS: string[] = PROJECTS.map((p) => p.url).filter(
  (url) => !isExternal(url) && !url.startsWith('/blog/'),
);
