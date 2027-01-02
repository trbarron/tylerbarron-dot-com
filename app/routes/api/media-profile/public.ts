import type { LoaderFunctionArgs } from 'react-router';
import { DEFAULT_PAGE, list } from '~/contracts/media-profile';
import { listPublicResults } from '~/features/media-profile/server/share.server';
import { checkRateLimit } from '~/utils/rate-limit.server';
import { parseQuery, reply } from '~/utils/contract.server';

export async function loader({ request }: LoaderFunctionArgs) {
  const limit = await checkRateLimit(request, 'mediaProfile', 'list', list.rateLimits[0]);
  if (!limit.allowed) {
    return reply(list, 429, { error: 'Too many requests.' }, { 'Retry-After': String(limit.retryAfter) });
  }

  // Every field falls back rather than failing, so the parse always succeeds.
  const query = parseQuery(list.query, request);
  const count = (query.ok && query.data.limit) || DEFAULT_PAGE;

  try {
    const cards = await listPublicResults(count);
    // Short and shared: the list is the same for everyone, and a card added a
    // minute ago showing up a minute late is nobody's problem. Somebody
    // watching for their own edit is a different matter, so the post asks for
    // that refresh under a one-off `t`, which misses this cache by design.
    return reply(list, 200, { cards }, { 'Cache-Control': 'public, max-age=60' });
  } catch (error) {
    console.error('mediaProfile: failed to list public results', error);
    return reply(list, 503, { error: 'Could not load the responses right now.' });
  }
}
