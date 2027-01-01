import { execFileSync } from 'node:child_process';

/** The newest release tag in HEAD's history, or undefined where tags weren't fetched (most CI jobs). */
export function latestVersion(cwd = process.cwd()) {
  try {
    return execFileSync('git', ['tag', '--merged', 'HEAD', '--sort=-version:refname'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .find((tag) => /^\d+\.\d+\.\d+$/.test(tag));
  } catch {
    return undefined;
  }
}
