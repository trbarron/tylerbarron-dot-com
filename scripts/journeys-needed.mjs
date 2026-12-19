#!/usr/bin/env node
/**
 * Decide whether CI has to run the 🧭 Journeys job, which is the slowest check
 * and the one the deploy waits on. Two cases skip it:
 *
 * 1. No changed file can reach a journey: blog posts, their images, docs,
 *    tests, one-off generators. The other jobs still check those (the Lambda
 *    build compiles every post).
 * 2. A push to main whose tree is exactly what a pull request's journeys
 *    already passed on: the PR's head has the same tree as the pushed commit,
 *    and it already contained main as it stood before the push, so the merge
 *    ref CI tested on the PR was that same tree too.
 *
 * Anything it can't be sure of runs the journeys: a manual run, a new or
 * force-pushed branch, a GitHub API error, a file not on the list below.
 *
 * Writes `run=true|false` and space-separated `features` (or all) to $GITHUB_OUTPUT and the reason to the job summary.
 * Dependency-free. Needs the full history (checkout with fetch-depth: 0;
 * filter: blob:none is enough, since only trees are compared).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

/** The journeys job's `name:` in deploy.yml; its check run on a PR head is what case 2 trusts. */
export const JOURNEYS_CHECK = '🧭 Journeys';

/**
 * Paths no journey loads. Journey pages are app routes served by the dev
 * server. Only skip known unrelated paths. See affected() for partial runs.
 */
const UNREACHABLE = [
  // Posts are lazily imported chunks only blog routes load (app/utils/postModules.ts).
  /^posts\//,
  // Post images, share cards (meta tags only), the pizza map's data, Camel Up's models.
  /^public\/images\/(posts|og|pizza|models)\//,
  /^public\/images\/og-default\.png$/,
  /^docs\//,
  /^tests\//,
  /^infra\//,
  // Markdown outside the app: README, AGENT.md, DESIGN.md, the skills' notes.
  /^(?!app\/|server\/|public\/).*\.md$/,
  // Generators and checks that run outside the dev server.
  /^scripts\/og-assets\//,
  /^scripts\/(generate-og-image|generate-pizza-data|build-runescape-font)\.py$/,
  /^scripts\/(check-og-images|check-design|check-lint-disables|check-live-site|check-lambda-bundle|build-lambda|plan-release|prune-old-assets|mutation-check|bombadil|analyze-bundle|generate-cc-traces|generate-mcc-traces)\.mjs$/,
  /^scripts\/lib\/apiDocs\.ts$/,
  // Blog-only component and projects with no journey or imports from journey pages.
  /^app\/routes\/(projects|chess)\.tsx$/,
  /^app\/components\/(DirectoryPage|ProjectDirectory)\.tsx$/,
  /^app\/utils\/projects\.ts$/,
  /^app\/components\/GoalsSheet\.tsx$/,
  /^app\/components\/(CollaborativeCheckmate|MultipleChoiceChess|RunescapeRascals)\//,
  /^app\/contracts\/(camelUpCup|catTracker|collaborativeCheckmate|mediaProfile|multipleChoiceChess|pizzaRating|runescapeRascals|vampireSurvivors)\.ts$/,
  /^app\/(utils|routes\/api)\/(camelUpCup|collaborativeCheckmate|mediaProfile|multipleChoiceChess|runescapeRascals|vampireSurvivors)\//,
  /^app\/routes\/(camelUpCup|collaborativeCheckmate|multipleChoiceChess|runescapeRascals|vampireSurvivors|pizzaRating)\./,
  /^\.github\/workflows\/formal-checks\.yml$/,
  // Tooling config the dev server never reads.
  /^\.husky\//,
  /^(\.prettierignore|\.gitignore|\.git-blame-ignore-revs|commitlint\.config\.js|eslint\.config\.js|vitest\.config\.ts)$/,
];

// This integration test runs alongside Opening Blitz journeys.
const practiceTest = 'tests/integration/openingBlitzPractice.test.ts';
export const unreachable = (file) => file !== practiceTest && UNREACHABLE.some((re) => re.test(file));

// Only known owners can narrow a run. Keep shared imports above directory rules.
const owners = new Map([
  ['beyondTheBook', 'beyond-the-book'],
  ['blunderWatch', 'blunder-watch'],
  ['bookClub', 'book-club'],
  ['chesserGuesser', 'chesser-guesser'],
  ['maiaDrills', 'maia-drills'],
  ['openingBlitz', 'opening-blitz'],
]);

function affected(file) {
  if (file === 'app/utils/bookClub/types.ts') return ['all']; // isBookClubPath in root.tsx
  if (file === 'app/components/ChesserGuesser/UsernameModal.tsx') return ['blunder-watch', 'chesser-guesser'];
  if (file === 'app/components/MaiaDrills/RunProgress.tsx') return ['maia-drills', 'opening-blitz'];
  if (file === 'app/components/Chessboard.tsx' || file.startsWith('app/utils/chess/'))
    return ['beyond-the-book', 'blunder-watch', 'chesser-guesser', 'maia-drills', 'opening-blitz'];
  // Beyond the Book reads Opening Blitz's repertoires and reuses its move pickers.
  if (
    file === practiceTest ||
    file === 'scripts/test-practice-log.sh' ||
    file === 'app/hooks/usePracticeSync.ts' ||
    file === 'app/utils/beyondTheBook/game.ts' ||
    file === 'app/contracts/openingBlitz.ts' ||
    file === 'app/routes/api/openingBlitz/practice.ts' ||
    /^app\/features\/openingBlitz\/lib\/(practiceLog|leaderboard|deviation|pgnTree|reviews|scheduler|stats|storage|types)\.ts$/.test(
      file,
    ) ||
    /^app\/features\/openingBlitz\/server\/(practiceLog|leaderboard)\.server\.ts$/.test(file) ||
    /^app\/features\/openingBlitz\/components\/(Promotions|Segmented)\.tsx$/.test(file)
  )
    return ['beyond-the-book', 'opening-blitz'];
  if (file === 'app/hooks/usePlayback.ts') return ['blunder-watch'];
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

const run = (reason, features = 'all') => ({ run: true, reason, features });
const skip = (reason) => ({ run: false, reason, features: '' });

function byFiles(files) {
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

/**
 * The decision. `io` does the git and GitHub work so tests can fake it:
 *   changedFiles(from, to) → string[] | null (null: `from` isn't in the history)
 *   mergedPr(sha)          → { number, headSha } | null, the PR merged as `sha`
 *   sameTree(a, b), contains(descendant, ancestor) → boolean
 *   journeysConclusion(sha) → the latest Journeys check conclusion on `sha`, or null
 *
 * @param {{ eventName: string, before?: string, sha?: string }} context
 * @param {any} io
 */
export async function decide({ eventName, before, sha }, io) {
  if (eventName === 'pull_request') {
    // The checkout is the PR's merge ref: its first parent is the base branch.
    const files = await io.changedFiles('HEAD^1', 'HEAD');
    return files ? byFiles(files) : run('Could not diff the pull request against its base.');
  }
  if (eventName !== 'push') return run(`A ${eventName} run always runs the journeys.`);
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
  let conclusion = await io.journeysConclusion(pr.headSha);
  // A merge can beat the PR browser job. Only wait for an existing matching
  // check, for at most 90 seconds of sleep. Never treat a timeout as success.
  for (let attempt = 0; conclusion === 'unfinished' && attempt < 9; attempt++) {
    await io.wait(10_000);
    conclusion = await io.journeysConclusion(pr.headSha);
  }
  if (conclusion !== 'success')
    return verify(`#${pr.number}'s journeys ${conclusion ? `ended ${conclusion}` : 'have no result'}.`);
  return skip(`#${pr.number} passed the journeys on this exact tree (${pr.headSha.slice(0, 7)}).`);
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
    async journeysConclusion(sha) {
      const { check_runs: runs } = await get(
        `/commits/${sha}/check-runs?check_name=${encodeURIComponent(JOURNEYS_CHECK)}&filter=latest`,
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
  let decision;
  try {
    decision = await decide(context, githubIo());
  } catch (error) {
    decision = run(`Could not decide (${error.message}), so running them.`);
  }
  const line = `Journeys ${decision.run ? `run (${decision.features})` : 'skipped'}: ${decision.reason}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `run=${decision.run}\nfeatures=${decision.features}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
