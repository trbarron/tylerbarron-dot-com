#!/usr/bin/env node
/**
 * Fail when Blunder Watch is about to run out of games: they are loaded by hand.
 *
 *   node scripts/check-blunder-watch-games.mjs
 *   node scripts/check-blunder-watch-games.mjs http://localhost:5173
 *
 * Asks the public API for each of the next two weeks' games. A game counts only
 * if Redis keeps it until its day ends: a batch's expiry runs from the day it
 * was loaded, so games can be scheduled and still vanish first.
 */

import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DAYS = 14;

/** Resolves to the problem with a day's game, or null if it will be there all day. */
async function problemOn(start, { baseUrl, fetchImpl, attempts, delay }) {
  const date = new Date(start).toISOString().slice(0, 10);
  const url = new URL(`/api/blunderWatch/game?date=${date}`, baseUrl);
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
      if (response.status === 404) return `${date} has no game`;
      if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
      const { expiresAt } = await response.json();
      if (expiresAt === undefined) throw new Error('The answer has no expiresAt');
      if (expiresAt === null || expiresAt >= start + DAY_MS) return null;
      return `${date}’s game expires before the day ends, at ${new Date(expiresAt).toISOString()}`;
    } catch (error) {
      if (attempt >= attempts) throw new Error(`Couldn’t check ${date}: ${error.message}`, { cause: error });
      await delay();
    }
  }
}

/** Throws unless today and the days after it, `days` in all, each have a game. */
export async function checkGames({
  baseUrl = 'https://tylerbarron.com',
  days = DAYS,
  now = Date.now(),
  fetchImpl = fetch,
  attempts = 3,
  delay = () => setTimeout(3000),
} = {}) {
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  const problems = await Promise.all(
    Array.from({ length: days }, (_, i) => problemOn(today + i * DAY_MS, { baseUrl, fetchImpl, attempts, delay })),
  );
  const left = problems.findIndex(Boolean);
  if (left !== -1)
    throw new Error(
      `Blunder Watch has ${left} ${left === 1 ? 'day' : 'days'} of games left, counting today: ${problems[left]}. ` +
        'Load more with load_games.py in the blunder-tagger repository.',
    );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await checkGames({ baseUrl: process.argv[2] });
    console.log(`✓ Blunder Watch has a game for each of the next ${DAYS} days`);
  } catch (error) {
    console.error(process.env.GITHUB_ACTIONS ? `::error::${error.message}` : error.message);
    process.exitCode = 1;
  }
}
