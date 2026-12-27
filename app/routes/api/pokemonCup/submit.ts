// POST /api/pokemonCup/submit — multipart form: botName, author, file (.py), squad, code
//
// Checks the entry, stores it in Redis and emails Tyler. Nothing here runs a bot.

import type { ActionFunctionArgs } from 'react-router';
import { MAX_BOT_BYTES, MAX_SQUAD_CHARS, submit } from '~/contracts/pokemonCup';
import { methodNotAllowed, parse, reply } from '~/utils/contract.server';
import { allowEntry, entriesOpen, saveEntry, sendEntryAlert } from '~/utils/pokemonCup/entries.server';
import { checkBot, checkSquad } from '~/utils/pokemonCup/validation.server';

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== 'POST') return methodNotAllowed();
  if (!entriesOpen()) return reply(submit, 403, { error: 'Entries are closed.' });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BOT_BYTES + MAX_SQUAD_CHARS * 4 + 4096) {
    return reply(submit, 413, { error: 'Bot file is too large (max 512 KB).' });
  }

  try {
    const form = await request.formData();
    const field = (name: string) => form.get(name) ?? undefined;
    const fields = parse(submit.body, {
      botName: field('botName'),
      author: field('author'),
      file: field('file'),
      squad: field('squad'),
      code: field('code'),
    });
    if (!fields.ok) return reply(submit, 400, { error: fields.error });
    const { botName: rawBotName, author, file, squad, code = '' } = fields.data;
    const botName = rawBotName.trim();

    const source = await file.text();
    const problems = [...checkBot(source), ...checkSquad(squad)];
    if (problems.length > 0) return reply(submit, 400, { error: problems.join(' ') });

    if (!(await allowEntry(request))) {
      return reply(submit, 429, { error: 'Too many tries from your address. Try again in an hour.' });
    }

    const saved = await saveEntry({ botName, author: author.trim(), source, squad: squad.trim(), code });
    if (!saved.ok) {
      if (saved.reason === 'taken') {
        return reply(submit, 409, {
          error: 'That bot name is taken. To replace your own entry, add its replacement code.',
        });
      }
      if (saved.reason === 'wrong-code') {
        return reply(submit, 403, { error: 'That replacement code does not match this bot name.' });
      }
      return reply(submit, 429, { error: 'There is no room for more entries right now.' });
    }

    await sendEntryAlert(saved.entry);
    return reply(submit, 200, { id: saved.entry.id, botName, code: saved.code, replaced: saved.entry.version > 1 });
  } catch (error) {
    console.error('Pokémon Cup submit error:', error);
    return reply(submit, 500, { error: 'Your entry was not saved. Try again.' });
  }
}
