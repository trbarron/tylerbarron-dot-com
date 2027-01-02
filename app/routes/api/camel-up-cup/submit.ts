// Submitted bots are never executed by the site; they wait in Redis for manual tournament runs.

import { randomUUID } from 'node:crypto';
import type { ActionFunctionArgs } from 'react-router';
import { submit } from '~/contracts/camel-up-cup';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { validateBotCode, MAX_BOT_FILE_BYTES } from '~/features/camel-up-cup/server/validation.server';
import { allowSubmission, enqueueSubmission, notifySubmission } from '~/features/camel-up-cup/server/tournament.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BOT_FILE_BYTES + 4096) {
    return reply(submit, 413, { error: 'Bot file is too large (max 64 KB).' });
  }

  try {
    const form = await request.formData();
    const fields = parse(submit.body, {
      botName: form.get('botName') ?? undefined,
      author: form.get('author') ?? undefined,
      file: form.get('file') ?? undefined,
    });
    if (!fields.ok) return reply(submit, 400, { error: fields.error });
    const { botName, author, file } = fields.data;

    const code = await file.text();
    const codeErrors = validateBotCode(code);
    if (codeErrors.length > 0) {
      return reply(submit, 400, { error: codeErrors.join(' ') });
    }

    if (!(await allowSubmission(request))) {
      return reply(submit, 429, { error: 'Too many submissions from your address — try again in an hour.' });
    }

    const submission = {
      id: `sub-${randomUUID()}`,
      botName,
      author: author.trim(),
      code,
      submitted: new Date().toISOString(),
    };

    const waiting = await enqueueSubmission(submission);
    if (waiting === null) {
      return reply(submit, 429, {
        error: 'The waiting list is full right now. Try again after the next tournament.',
      });
    }

    // The bot is safely queued either way; the email is only the nudge.
    await notifySubmission(submission, waiting);

    return reply(submit, 200, { id: submission.id, botName: submission.botName, waiting });
  } catch (error) {
    console.error('Camel Up Cup submit error:', error);
    return reply(submit, 500, { error: 'Failed to submit bot.' });
  }
}
