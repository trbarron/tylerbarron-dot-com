import type { ActionFunctionArgs } from 'react-router';
import { scores, submitScore } from '~/contracts/vampire-survivors';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { checkRateLimit } from '~/utils/rate-limit.server';
import { readLeaderboard, saveRecorderScore } from '~/features/vampire-survivors/server/leaderboard.server';

const headers = { 'Cache-Control': 'no-store' };

export async function loader() {
  return reply(scores, 200, await readLeaderboard(), headers);
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed('Use POST.', { ...headers, Allow: 'GET, HEAD, POST' });
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') {
    return reply(submitScore, 415, { error: 'Use JSON.' }, headers);
  }

  const body = await request.text();
  if (body.length > 1024) return reply(submitScore, 413, { error: 'Score is too large.' }, headers);

  let raw: unknown = null;
  try {
    raw = JSON.parse(body);
  } catch {
    // Not JSON: the parse below refuses it.
  }
  const score = parse(submitScore.body, raw);
  if (!score.ok) return reply(submitScore, 400, { error: 'Invalid score.' }, headers);

  const limit = await checkRateLimit(request, 'vampire-survivors', 'scores', submitScore.rateLimits[0]);
  if (!limit.allowed) {
    return reply(
      submitScore,
      429,
      { error: 'Too many score submissions.' },
      { ...headers, 'Retry-After': String(limit.retryAfter) },
    );
  }

  try {
    return reply(submitScore, 200, { improved: await saveRecorderScore(score.data) }, headers);
  } catch (error) {
    console.error('Vampire Survivors leaderboard write failed:', error);
    return reply(submitScore, 503, { error: 'Leaderboard unavailable.' }, headers);
  }
}
