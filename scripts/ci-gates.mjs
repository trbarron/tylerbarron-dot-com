#!/usr/bin/env node
/**
 * Decides whether CI must run 🧭 Journeys and 🧬 Formal checks.
 *
 * Skips a gate only when no changed file can affect it, or on a push to main
 * whose merged PR head has the exact same tree and already contained prior main
 * (so the PR's merge-ref check tested that tree). Unknown files, force pushes,
 * or API errors fail safe to running. Needs `fetch-depth: 0` (`filter: blob:none`
 * suffices since only trees are compared).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

/** The jobs' `name:` in deploy.yml; their check runs on a PR head are what case 2 trusts. */
export const JOURNEYS_CHECK = '🧭 Journeys';
export const FORMAL_CHECK = '🧬 Formal checks';

/**
 * Paths no journey loads. Journey pages are app routes served by the dev
 * server. Only skip known unrelated paths. See affected() for partial runs.
 */
const UNREACHABLE = [
  // Posts are lazily imported chunks only blog routes load (app/utils/postModules.ts).
  /^posts\//,
  // Post images, share cards (meta tags only), Camel Up's models.
  /^public\/images\/(posts|og|models)\//,
  /^public\/images\/og-default\.png$/,
  /^docs\//,
  /^tests\//,
  /^infra\//,
  /^(?!app\/|server\/|public\/).*\.md$/,
  // Generators and checks that run outside the dev server.
  /^scripts\/og-assets\//,
  /^scripts\/(generate-og-image|generate-pizza-data|generate-opening-frequencies|build-runescape-font)\.py$/,
  /^scripts\/(check-og-images|check-links|check-design|check-lint-disables|check-live-site|check-blunder-watch-games|check-lambda-bundle|build-lambda|plan-release|prune-old-assets|mutation-check|test-redis|bombadil|analyze-bundle)\.mjs$/,
  /^scripts\/lib\/(apiDocs\.ts|mutation-specs\.mjs)$/,
  // Blog-only component and projects with no journey or imports from journey pages.
  /^app\/routes\/(projects|chess)\.tsx$/,
  /^app\/components\/(DirectoryPage|ProjectDirectory)\.tsx$/,
  /^app\/utils\/projects\.ts$/,
  /^app\/components\/GoalsSheet\.tsx$/,
  /^app\/components\/PokemonCup\//,
  /^app\/contracts\/(catTracker|mediaProfile|pokemonCup)\.ts$/,
  /^app\/(utils|routes\/api)\/(mediaProfile|pokemonCup)\//,
  /^app\/routes\/pokemonCup\./,
  /^app\/styles\/pokemon-cup\.css$/,
  /^\.github\/workflows\/(nightly|weekly)\.yml$/,
  // Tooling config the dev server never reads.
  /^\.husky\//,
  /^(paseo\.json|\.prettierignore|\.gitignore|\.git-blame-ignore-revs|commitlint\.config\.js|eslint\.config\.js|vitest\.config\.ts)$/,
];

// This integration test runs alongside Opening Blitz journeys.
const practiceTest = 'tests/integration/openingBlitzPractice.test.ts';
// The fight page offers these species. The rest of the cup's own page has no journey.
const cupPool = 'app/utils/pokemonCup/pool.ts';
export const unreachable = (file) =>
  file !== practiceTest && file !== cupPool && UNREACHABLE.some((re) => re.test(file));

// Only known owners can narrow a run. Keep shared imports above directory rules.
const owners = new Map([
  ['beyondTheBook', 'beyond-the-book'],
  ['blunderWatch', 'blunder-watch'],
  ['bookClub', 'book-club'],
  ['chesserGuesser', 'chesser-guesser'],
  ['collaborativeCheckmate', 'collaborative-checkmate'],
  ['maiaDrills', 'maia-drills'],
  ['multipleChoiceChess', 'multiple-choice-chess'],
  ['openingBlitz', 'opening-blitz'],
  ['pokemonFight', 'pokemon-fight'],
  ['camelUpCup', 'camel-up-cup'],
  ['pizzaRating', 'pizza-rating'],
  ['runescapeRascals', 'runescape-rascals'],
  ['vampireSurvivors', 'vampire-survivors'],
]);

function affected(file) {
  if (file === 'app/utils/bookClub/types.ts') return ['all']; // isBookClubPath in root.tsx
  if (/^app\/(components\/(UsernameDialog|DailyLeaderboard)\.tsx|hooks\/useDailyLeaderboard\.ts)$/.test(file))
    return ['blunder-watch', 'chesser-guesser'];
  if (file === 'app/components/Leaderboard.tsx') return ['blunder-watch', 'chesser-guesser', 'opening-blitz'];
  if (/^app\/(components\/UsernameField\.tsx|hooks\/useUsername\.ts|(utils|contracts)\/username\.ts)$/.test(file))
    // Beyond the Book signs in through Opening Blitz's leaderboard.
    return ['beyond-the-book', 'blunder-watch', 'chesser-guesser', 'collaborative-checkmate', 'opening-blitz'];
  if (file === 'app/components/MaiaDrills/RunProgress.tsx') return ['maia-drills', 'opening-blitz'];
  if (/^app\/components\/(Board|Chessboard)\.tsx$/.test(file) || file.startsWith('app/utils/chess/'))
    return [
      'beyond-the-book',
      'blunder-watch',
      'chesser-guesser',
      'collaborative-checkmate',
      'maia-drills',
      'multiple-choice-chess',
      'opening-blitz',
    ];
  if (file === cupPool || file === 'app/styles/pokemon-fight.css') return ['pokemon-fight'];
  if (
    file.startsWith('app/utils/multiplayer/') ||
    ['app/components/OpenGames.tsx', 'app/hooks/useOpenGames.ts', 'app/utils/timeAgo.ts'].includes(file)
  )
    return ['collaborative-checkmate', 'multiple-choice-chess'];
  // Beyond the Book reads Opening Blitz's repertoires and reuses its move pickers.
  if (
    file === practiceTest ||
    file === 'scripts/test-practice-log.sh' ||
    file === 'app/hooks/usePracticeSync.ts' ||
    file === 'app/utils/beyondTheBook/game.ts' ||
    file === 'app/contracts/openingBlitz.ts' ||
    file === 'app/routes/api/openingBlitz/practice.ts' ||
    /^app\/features\/openingBlitz\/lib\/(practiceLog|leaderboard|pgnTree|reviews|scheduler|stats|storage|types)\.ts$/.test(
      file,
    ) ||
    /^app\/features\/openingBlitz\/server\/(practiceLog|leaderboard)\.server\.ts$/.test(file) ||
    /^app\/features\/openingBlitz\/components\/Promotions\.tsx$/.test(file)
  )
    return ['beyond-the-book', 'opening-blitz'];
  if (file === 'app/components/Segmented.tsx')
    return [
      'beyond-the-book',
      'chesser-guesser',
      'collaborative-checkmate',
      'maia-drills',
      'opening-blitz',
      'pokemon-fight',
    ];
  if (file === 'app/components/RatingField.tsx') return ['beyond-the-book', 'collaborative-checkmate', 'opening-blitz'];
  if (file === 'app/components/ChartMarkers.tsx') return ['runescape-rascals', 'vampire-survivors'];
  if (/^app\/(components\/VampireSurvivorsTitle|routes\/vampireSurvivorsRl)\.tsx$/.test(file))
    return ['vampire-survivors'];
  if (file === 'app/components/TrophyModel.tsx') return ['camel-up-cup'];
  if (
    /^app\/components\/(PizzaScoringMap|PizzaTownSearch|MapControls)\.tsx$/.test(file) ||
    file.startsWith('app/utils/pizza/') ||
    file.startsWith('public/images/pizza/')
  )
    return ['pizza-rating'];
  if (file === 'app/hooks/usePlayback.ts') return ['blunder-watch'];
  if (file === 'app/hooks/useRankedDay.ts') return ['chesser-guesser'];
  if (file === 'app/hooks/useCollaborativeCheckmate.ts') return ['collaborative-checkmate'];
  if (file === 'app/hooks/useMultipleChoiceChessGame.ts') return ['multiple-choice-chess'];
  for (const [key, feature] of owners) {
    const component = key[0].toUpperCase() + key.slice(1);
    if (
      file.startsWith(`app/routes/${key}.`) ||
      file.startsWith(`app/routes/api/${key}/`) ||
      file === `app/contracts/${key}.ts` ||
      file.startsWith(`app/features/${key}/`) ||
      file.startsWith(`app/utils/${key}/`) ||
      file.startsWith(`app/components/${component}/`) ||
      file.startsWith(`public/images/${component}/`) ||
      file === `scripts/journeys/${feature}.mjs`
    )
      return [feature];
  }
  return ['all'];
}

/**
 * Paths the models, properties and mutations can't depend on. Everything else
 * runs them all: they take about as long as the journeys, which run alongside,
 * and a list of modeled files would need updating with every new suite
 * (tests/scripts/mutationSpecs.test.ts checks this one against the suites).
 */
const INFORMAL = [
  /^posts\//,
  /^public\//,
  /^docs\//,
  /^infra\//,
  /^server\//,
  /\.(md|py|css|sh)$/,
  /^app\/(components|styles|features\/[^/]+\/(components|hooks))\//,
  /^app\/routes\/[^/]+$/,
  /^app\/[^/]+$/,
  /^tests\/(bombadil|components)\//,
  /^scripts\/(journeys|og-assets)\//,
  /^\.(husky|claude)\//,
  /^\.github\/(actions\/journeys|workflows\/(nightly|weekly))\b/,
];

const run = (reason, features = 'all') => ({ run: true, reason, features });
const skip = (reason) => ({ run: false, reason, features: '' });

export function formalByFiles(files) {
  const relevant = files.filter((f) => !INFORMAL.some((re) => re.test(f)));
  if (relevant.length === 0) return skip(`None of the ${files.length} changed file(s) can affect a model or property.`);
  return run(`Changed files the models or properties may use: ${relevant.slice(0, 5).join(', ')}.`);
}

function journeysByFiles(files) {
  if (files.length === 0) return skip('No files changed.');
  const reachable = files.filter((f) => !unreachable(f));
  if (reachable.length === 0) return skip(`None of the ${files.length} changed file(s) can reach a journey.`);
  const selected = new Set(reachable.flatMap(affected));
  const features = selected.has('all') ? 'all' : [...selected].sort().join(' ');
  const shown = reachable.slice(0, 5).join(', ');
  return run(
    `Changed files a journey can reach: ${shown}${reachable.length > 5 ? `, and ${reachable.length - 5} more` : ''}.`,
    features,
  );
}

export const JOURNEYS = { check: JOURNEYS_CHECK, byFiles: journeysByFiles };
export const FORMAL = { check: FORMAL_CHECK, byFiles: formalByFiles };

/**
 * Gate decision for one check; `io` abstracts git/GitHub calls for tests
 * (`changedFiles` returns null if `from` is absent; `conclusion` returns `'unfinished'` while pending).
 *
 * @param {{ eventName: string, before?: string, sha?: string }} context
 * @param {any} io
 * @param {{ check: string, byFiles: (files: string[]) => { run: boolean, reason: string, features: string } }} gate
 */
export async function decide({ eventName, before, sha }, io, { check, byFiles } = JOURNEYS) {
  if (eventName === 'pull_request') {
    // The checkout is the PR's merge ref: its first parent is the base branch.
    const files = await io.changedFiles('HEAD^1', 'HEAD');
    return files ? byFiles(files) : run('Could not diff the pull request against its base.');
  }
  if (eventName !== 'push') return run(`A ${eventName} run always runs everything.`);
  if (!before || /^0+$/.test(before)) return run('New branch: nothing to compare against.');

  const files = await io.changedFiles(before, sha);
  if (!files) return run(`${before.slice(0, 7)} is not in the history (force push?).`);
  const byPath = byFiles(files);
  if (!byPath.run) return byPath;

  const verify = (why) => run(`${byPath.reason} ${why}`, byPath.features);
  const pr = await io.mergedPr(sha);
  if (!pr) return verify(`Not a pull request merge.`);
  if (!(await io.sameTree(sha, pr.headSha)))
    return verify(`The merge differs from #${pr.number}'s head, so its checks don't cover it.`);
  if (!(await io.contains(pr.headSha, before)))
    return verify(`#${pr.number} was behind main when merged, so its checks ran on other code.`);
  let conclusion = await io.conclusion(pr.headSha, check);
  // A merge can beat the PR's own check. Only wait for an existing matching
  // check, for at most 90 seconds of sleep. Never treat a timeout as success.
  for (let attempt = 0; conclusion === 'unfinished' && attempt < 9; attempt++) {
    await io.wait(10_000);
    conclusion = await io.conclusion(pr.headSha, check);
  }
  if (conclusion !== 'success')
    return verify(`#${pr.number}'s check ${conclusion ? `ended ${conclusion}` : 'has no result'}.`);
  return skip(`#${pr.number} passed on this exact tree (${pr.headSha.slice(0, 7)}).`);
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

const gitOk = (...args) => {
  try {
    git(...args);
    return true;
  } catch {
    return false;
  }
};

function githubIo() {
  const api = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  const get = async (path) => {
    const res = await fetch(`${api}/repos/${repo}${path}`, {
      signal: AbortSignal.timeout(10_000),
      headers: {
        accept: 'application/vnd.github+json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) throw new Error(`GitHub API ${path}: HTTP ${res.status}`);
    return res.json();
  };
  return {
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    changedFiles(from, to) {
      if (!gitOk('cat-file', '-e', `${from}^{commit}`)) return null;
      // --no-renames lists both ends of a move, so moving a file out of app/ still counts.
      const out = git('diff', '--name-only', '--no-renames', from, to);
      return out ? out.split('\n') : [];
    },
    async mergedPr(sha) {
      const pulls = await get(`/commits/${sha}/pulls`);
      const pr = pulls.find((p) => p.merged_at && p.merge_commit_sha === sha);
      if (!pr) return null;
      // The head of a merged PR isn't on any branch the checkout fetched.
      git(
        'fetch',
        '--no-tags',
        '--quiet',
        'origin',
        `+refs/pull/${pr.number}/head:refs/remotes/origin/pr/${pr.number}`,
      );
      return { number: pr.number, headSha: pr.head.sha };
    },
    sameTree: (a, b) => git('rev-parse', `${a}^{tree}`) === git('rev-parse', `${b}^{tree}`),
    contains: (descendant, ancestor) => gitOk('merge-base', '--is-ancestor', ancestor, descendant),
    async conclusion(sha, check) {
      const { check_runs: runs } = await get(
        `/commits/${sha}/check-runs?check_name=${encodeURIComponent(check)}&filter=latest`,
      );
      const ours = runs.filter((r) => r.app?.slug === 'github-actions');
      if (!ours.length) return null;
      return ours.every((r) => r.conclusion === 'success')
        ? 'success'
        : (ours.find((r) => r.conclusion !== 'success').conclusion ?? 'unfinished');
    },
  };
}

async function main() {
  const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')) : {};
  const context = {
    eventName: process.env.GITHUB_EVENT_NAME ?? 'local',
    before: event.before,
    sha: process.env.GITHUB_SHA ?? git('rev-parse', 'HEAD'),
  };
  const io = githubIo();
  const decideOrRun = (gate) =>
    decide(context, io, gate).catch((error) => run(`Could not decide (${error.message}), so running them.`));
  const [journeys, formal] = [await decideOrRun(JOURNEYS), await decideOrRun(FORMAL)];
  const summary = [
    `Journeys ${journeys.run ? `run (${journeys.features})` : 'skipped'}: ${journeys.reason}`,
    `Formal checks ${formal.run ? 'run' : 'skipped'}: ${formal.reason}`,
  ].join('\n\n');
  console.log(summary);
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `run=${journeys.run}\nfeatures=${journeys.features}\nformal=${formal.run}\n`,
    );
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
