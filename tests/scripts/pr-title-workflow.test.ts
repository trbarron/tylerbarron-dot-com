import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

describe('PR title workflow', () => {
  const workflow = parse(readFileSync('.github/workflows/pr-title.yml', 'utf8'));
  const steps = workflow.jobs['pr-title'].steps as Array<{ run?: string; env?: Record<string, string> }>;
  const check = steps.find((step) => step.run?.includes('commitlint'));

  it('re-runs when a pull request title is edited', () => {
    expect(workflow.on.pull_request.types).toEqual(
      expect.arrayContaining(['opened', 'edited', 'reopened', 'synchronize']),
    );
  });

  it('passes the title through an environment variable rather than shell interpolation', () => {
    expect(check?.env?.PR_TITLE).toBe('${{ github.event.pull_request.title }}');
    expect(check?.run).not.toContain('${{');
  });

  const lintTitle = (title: string) =>
    spawnSync('bash', ['-eo', 'pipefail', '-c', check!.run!], {
      env: { PATH: process.env.PATH, PR_TITLE: title },
      encoding: 'utf8',
    });

  it.each([
    'fix(multiple-choice-chess): keep player IDs out of game URLs',
    'feat(pokemon-fight): show move effectiveness',
    'fix(media-profile): handle empty notes',
    'refactor(critical-d4): simplify roll replay',
    'chore(deps-dev): bump vitest from 5.1.1 to 5.1.2',
    'chore: tidy exports and naming docs',
  ])('accepts valid title: %s', (title) => {
    expect(lintTitle(title).status).toBe(0);
  });

  it.each(['Update README', 'fix(rr): bad scope alias', 'feat(unknown-scope): not in commitlint config'])(
    'rejects invalid title: %s',
    (title) => {
      expect(lintTitle(title).status).not.toBe(0);
    },
  );
});
