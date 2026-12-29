// Pokémon Cup entries: kept in Redis, announced to Tyler by email through SES.
// The site never runs a bot. `npm run pokemon:queue -- pull` turns the entries
// into a cup folder for the pokemon-cup-2k27 repository.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { getRedisClient } from '../redis.server';
import { checkRateLimit } from '../rateLimit.server';
import { readStored } from '../contract.server';
import { ENTRIES_CLOSE, Entry } from '~/contracts/pokemonCup';
import { RULES } from './rules';

export const ENTRIES_KEY = 'pokemoncup:entries';
export const BOTS_KEY = 'pokemoncup:bots';
export const MAX_ENTRIES = 40;
/** All the bots together, as stored. Redis is shared with the games on this site. */
export const MAX_STORED_BYTES = 8 * 1024 * 1024;
const SUBMIT_LIMIT = { max: 10, windowSeconds: 3600 };

export type PublicEntry = Pick<Entry, 'botName' | 'author' | 'submitted'>;

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

export const entriesOpen = (now = Date.now()) => now < Date.parse(ENTRIES_CLOSE);

/** Fails open if Redis is down; the write then reports the problem. */
export async function allowEntry(request: Request): Promise<boolean> {
  return (await checkRateLimit(request, 'pokemonCup', 'submit', SUBMIT_LIMIT)).allowed;
}

// One script, so two people can't take a name at once and an entry never lacks its bot.
const SAVE = `
local current = redis.call('HGET', KEYS[1], ARGV[1])
local entry = cjson.decode(ARGV[2])
if current then
  local old = cjson.decode(current)
  if ARGV[4] == '' then return 'taken' end
  if old.codeHash ~= ARGV[4] then return 'wrong-code' end
  entry.version = old.version + 1
elseif ARGV[4] ~= '' then
  return 'wrong-code'
elseif redis.call('HLEN', KEYS[1]) >= tonumber(ARGV[5]) then
  return 'full'
end
local total = entry.stored
local all = redis.call('HGETALL', KEYS[1])
for i = 1, #all, 2 do
  if all[i] ~= ARGV[1] then total = total + cjson.decode(all[i + 1]).stored end
end
if total > tonumber(ARGV[6]) then return 'full' end
redis.call('HSET', KEYS[1], ARGV[1], cjson.encode(entry))
redis.call('HSET', KEYS[2], ARGV[1], ARGV[3])
return 'saved:' .. entry.version
`;

export interface NewEntry {
  botName: string;
  author: string;
  source: string;
  squad: string;
  /** The replacement code, or '' for a new entry. */
  code: string;
}
export type SaveResult =
  { ok: true; entry: Entry; code: string } | { ok: false; reason: 'taken' | 'wrong-code' | 'full' };

/** Propagates Redis errors so an unstored entry is never reported as entered. */
export async function saveEntry({ botName, author, source, squad, code }: NewEntry): Promise<SaveResult> {
  const packed = gzipSync(source, { level: 9 }).toString('base64');
  const kept = code || randomBytes(16).toString('hex');
  const entry: Entry = {
    id: `entry-${randomUUID()}`,
    botName,
    author,
    squad,
    submitted: new Date().toISOString(),
    version: 1,
    rules: RULES.version,
    sha256: sha256(source),
    size: Buffer.byteLength(source),
    stored: packed.length,
    codeHash: sha256(kept),
  };
  const args = [
    botName.toLowerCase(),
    JSON.stringify(entry),
    packed,
    code && sha256(code),
    MAX_ENTRIES,
    MAX_STORED_BYTES,
  ];
  const result = String(await getRedisClient().eval(SAVE, 2, ENTRIES_KEY, BOTS_KEY, ...args));
  if (result === 'taken' || result === 'wrong-code' || result === 'full') return { ok: false, reason: result };
  return { ok: true, entry: { ...entry, version: Number(result.split(':')[1]) }, code: kept };
}

/** Who has entered, oldest first. Empty if Redis is unavailable, so the page still renders. */
export async function fetchEntries(): Promise<PublicEntry[]> {
  try {
    const hash = await getRedisClient().hgetall(ENTRIES_KEY);
    return Object.entries(hash)
      .map(([key, raw]) => readStored(Entry, raw, `${ENTRIES_KEY}[${key}]`))
      .filter((entry) => entry !== null)
      .map(({ botName, author, submitted }) => ({ botName, author, submitted }))
      .sort((a, b) => a.submitted.localeCompare(b.submitted));
  } catch (error) {
    if (process.env.REDIS_URL || process.env.REDIS_TLS_URL)
      console.error('Pokémon Cup: failed to load entries:', error);
    return [];
  }
}

// ── The email ──────────────────────────────────────────────────────────────

/** One line, whatever the entrant typed. */
export function alertSubject({ botName, author, version }: Pick<Entry, 'botName' | 'author' | 'version'>): string {
  const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').trim();
  return `Pokémon Cup: ${clean(botName)} by ${clean(author)}${version > 1 ? ` (version ${version})` : ''}`;
}

/** Leaves out the squad and the bot: whoever runs the cup also competes, and must not see other entries early. */
export function alertBody(entry: Entry): string {
  return [
    `${entry.botName} by ${entry.author} ${entry.version > 1 ? 'replaced an entry' : 'entered'}.`,
    '',
    `Bot:     ${(entry.size / 1024).toFixed(1)} KB, SHA-256 ${entry.sha256}`,
    `Sent:    ${entry.submitted}`,
    `Version: ${entry.version}`,
    `Rules:   version ${entry.rules}`,
    '',
    'To get every entry as a cup folder, in the site repo:',
    '  npm run pokemon:queue -- pull ./pokemon-cup',
    '',
    'The site did not run this bot. Run it only in the cup’s containers.',
  ].join('\n');
}

/**
 * Emails Tyler through SES, from and to the verified address in
 * POKEMON_CUP_EMAIL. Returns whether it was sent; never throws, because the
 * entry is already stored and the email is only the nudge.
 */
export async function sendEntryAlert(entry: Entry): Promise<boolean> {
  const address = process.env.POKEMON_CUP_EMAIL;
  if (!address) {
    console.warn(`Pokémon Cup: ${entry.id} stored, but POKEMON_CUP_EMAIL is not set, so no email.`);
    return false;
  }
  try {
    // Provided by the Lambda runtime, not bundled: see docs/deployment.md.
    const { SESv2Client, SendEmailCommand } = await import('@aws-sdk/client-sesv2');
    const client = new SESv2Client({ region: 'us-west-2', maxAttempts: 2, requestHandler: { requestTimeout: 5000 } });
    await client.send(
      new SendEmailCommand({
        FromEmailAddress: address,
        Destination: { ToAddresses: [address] },
        Content: {
          Simple: {
            Subject: { Data: alertSubject(entry), Charset: 'UTF-8' },
            Body: { Text: { Data: alertBody(entry), Charset: 'UTF-8' } },
          },
        },
      }),
    );
    return true;
  } catch (error) {
    console.error(`Pokémon Cup: ${entry.id} stored, but the email failed:`, error);
    return false;
  }
}
