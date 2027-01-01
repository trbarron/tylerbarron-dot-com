import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import semanticRelease from 'semantic-release';
import { latestVersion } from './lib/version.mjs';

export async function planRelease(currentVersion, release = semanticRelease) {
  const next = (await release({ dryRun: true }))?.nextRelease;
  return { version: next?.version ?? currentVersion, release: Boolean(next), notes: next?.notes };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_OUTPUT, RUNNER_TEMP } = process.env;
  if (!GITHUB_OUTPUT || !RUNNER_TEMP) throw new Error('GITHUB_OUTPUT and RUNNER_TEMP are required.');
  const plan = await planRelease(latestVersion());
  if (!plan.version) throw new Error('No release is due and no release tag was found.');
  appendFileSync(GITHUB_OUTPUT, `version=${plan.version}\nrelease=${plan.release}\n`);
  // The GitHub Release step reads this.
  if (plan.notes) writeFileSync(join(RUNNER_TEMP, 'release-notes.md'), plan.notes);
  console.log(`Build version: ${plan.version}${plan.release ? ' (release after deploy)' : ' (unchanged)'}`);
}
