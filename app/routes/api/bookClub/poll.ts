import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import type { z } from 'zod';
import { ClosePoll, CreatePoll, JoinPoll, VotePoll, act, read } from '~/contracts/bookClub';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { checkRateLimit } from '~/utils/rateLimit.server';
import { createPoll, mutatePoll, PollError, readPoll, validId, validToken } from '~/utils/bookClub/polls.server';

const HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

const UNAVAILABLE = { error: 'Could not reach book club right now. Please try again.' };
function failure(error: unknown) {
  if (error instanceof PollError) return reply(act, error.status, { error: error.message }, HEADERS);
  console.error('bookClub request failed', error);
  return reply(act, 503, UNAVAILABLE, HEADERS);
}
function credentials(request: Request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  if (token && !validToken(token)) throw new PollError('Invalid session.', 403);
  return token;
}
/** The body for one kind, or a 400 with the first problem. */
function fields<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  const parsed = parse(schema, body);
  if (!parsed.ok) throw new PollError(parsed.error);
  return parsed.data;
}

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!validId(id)) throw new PollError('Invalid invite link.', 404);
    return reply(read, 200, await readPoll(id, credentials(request)), HEADERS);
  } catch (error) {
    // Reading can only fail as a bad link or token, or a missing vote.
    if (error instanceof PollError && error.status !== 400 && error.status !== 409) {
      return reply(read, error.status, { error: error.message }, HEADERS);
    }
    console.error('bookClub request failed', error);
    return reply(read, 503, UNAVAILABLE, HEADERS);
  }
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed('Method not allowed.', { ...HEADERS, Allow: 'POST' });
  try {
    const raw = await request.text();
    if (raw.length > 16000) return reply(act, 413, { error: 'This list is too large.' }, HEADERS);
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
      body = parsed as Record<string, unknown>;
    } catch {
      throw new PollError('Please send valid JSON.');
    }
    const kind = body.kind;
    let mutation: Record<string, unknown> = {};
    let newPoll;
    if (kind === 'create') newPoll = fields(CreatePoll, body);
    else {
      if (typeof body.id !== 'string' || !validId(body.id)) throw new PollError('Invalid invite link.', 404);
      if (!validToken(credentials(request))) throw new PollError('A voter or host session is required.', 403);
      if (kind === 'join') {
        const { name } = fields(JoinPoll, body);
        mutation = { kind, name, nameKey: name.normalize('NFKC').toLowerCase() };
      } else if (kind === 'vote') {
        const vote = parse(VotePoll, body);
        if (!vote.ok) throw new PollError('Invalid ballot.');
        mutation = { kind, ballot: vote.data.ballot };
      } else if (kind === 'close') mutation = { kind: fields(ClosePoll, body).kind };
      else throw new PollError('Unknown action.');
    }
    const limit = await checkRateLimit(request, 'bookClub', String(kind), {
      max: kind === 'create' ? act.rateLimits[0].max : act.rateLimits[1].max,
      windowSeconds: 3600,
    });
    if (!limit.allowed)
      return reply(
        act,
        429,
        { error: 'Too many requests. Try again later.' },
        {
          ...HEADERS,
          'Retry-After': String(limit.retryAfter),
        },
      );
    if (newPoll) return reply(act, 201, await createPoll(newPoll), HEADERS);
    await mutatePoll(body.id as string, credentials(request), mutation);
    return reply(act, 200, await readPoll(body.id as string, credentials(request)), HEADERS);
  } catch (error) {
    return failure(error);
  }
}
