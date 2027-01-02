/** The site never runs submitted bots; the Redis storage script is tested against real Redis in tests/integration/pokemon-cup-entries.test.ts. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createActionArgs } from '../setup';

const redis = {
  eval: vi.fn(),
  hgetall: vi.fn(async () => ({})),
  incr: vi.fn(async () => 1),
  expire: vi.fn(async () => 1),
};
vi.mock('~/utils/redis.server', () => ({ getRedisClient: () => redis }));

const ses = vi.hoisted(() => ({ send: vi.fn(), config: [] as { region: string }[] }));
vi.mock('@aws-sdk/client-sesv2', () => ({
  SESv2Client: class {
    constructor(config: { region: string }) {
      ses.config.push(config);
    }
    send = ses.send;
  },
  SendEmailCommand: class {
    constructor(public input: unknown) {}
  },
}));

import { action } from '~/routes/api/pokemon-cup/submit';
import { alertSubject } from '~/features/pokemon-cup/server/entries.server';
import { RULES } from '~/features/pokemon-cup/lib/rules';

const BOT = 'import pokemoncup as cup\n\nclass MyBot:\n    def move(player, g):\n        return g.legal_actions[0]\n';
const SQUAD = [
  'Raichu @ Magnet',
  'Slowpoke (Lapras) @ Leftovers',
  'Mr. Mime (M) @ Twisted Spoon',
  'Pinsir',
  'Gligar @ Soft Sand',
  'Scyther @ Lum Berry',
]
  .map((head) => `${head}\nTimid Nature\n- Toxic\n- Protect`)
  .join('\n\n');
const CODE = 'a'.repeat(32);

function send(fields: Record<string, string> = {}, bot = BOT) {
  const form = new FormData();
  const all = { botName: 'MyBot', author: 'Fred', squad: SQUAD, code: '', ...fields };
  for (const [name, value] of Object.entries(all)) form.set(name, value);
  form.set('file', new File([bot], 'bot.py'));
  return action(createActionArgs('/api/pokemon-cup/submit', { method: 'POST', body: form }));
}

beforeEach(() => {
  vi.clearAllMocks();
  ses.config.length = 0;
  ses.send.mockResolvedValue({});
  redis.eval.mockResolvedValue('saved:1');
  redis.incr.mockResolvedValue(1);
  process.env.POKEMON_CUP_EMAIL = 'cup@example.com';
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.POKEMON_CUP_EMAIL;
});

describe('POST /api/pokemon-cup/submit', () => {
  it('stores the entry, returns its code and emails an alert without the squad or the bot', async () => {
    const res = await send();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ botName: 'MyBot', replaced: false });
    expect(body.code).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(redis.eval.mock.calls)).not.toContain(body.code); // only its hash is stored

    expect(ses.config[0].region).toBe('us-west-2');
    const { input } = ses.send.mock.calls[0][0];
    expect(input).toMatchObject({
      FromEmailAddress: 'cup@example.com',
      Destination: { ToAddresses: ['cup@example.com'] },
      Content: { Simple: { Subject: { Data: 'Pokémon Cup: MyBot by Fred' } } },
    });
    const text = input.Content.Simple.Body.Text.Data;
    expect(text).toContain('MyBot by Fred entered.');
    expect(text).not.toMatch(/Raichu|Lapras|Mime|Pinsir|Gligar|Scyther|Magnet|Toxic/); // the organizer competes too
    expect(text).not.toContain('legal_actions');
    expect(text).not.toContain(body.code);
  });

  it('says so when an entry is replaced', async () => {
    redis.eval.mockResolvedValue('saved:3');
    expect(await (await send({ code: CODE })).json()).toMatchObject({ replaced: true, code: CODE });
    expect(ses.send.mock.calls[0][0].input.Content.Simple.Subject.Data).toBe('Pokémon Cup: MyBot by Fred (version 3)');
  });

  it('still accepts the entry when the email fails or is not configured', async () => {
    ses.send.mockRejectedValue(new Error('MessageRejected'));
    expect((await send()).status).toBe(200);
    delete process.env.POKEMON_CUP_EMAIL;
    expect((await send()).status).toBe(200);
    expect(ses.send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['taken', 409],
    ['wrong-code', 403],
    ['full', 429],
  ])('answers a refused save (%s) with %i and no email', async (result, status) => {
    redis.eval.mockResolvedValue(result);
    expect((await send()).status).toBe(status);
    expect(ses.send).not.toHaveBeenCalled();
  });

  it('does not report an entry that could not be stored', async () => {
    redis.eval.mockRejectedValue(new Error('connection lost'));
    expect((await send()).status).toBe(500);
    expect(ses.send).not.toHaveBeenCalled();
  });

  it('closes at midnight in Denver at the end of February 14', async () => {
    vi.setSystemTime(new Date('2027-02-15T06:59:59.999Z'));
    expect((await send()).status).toBe(200);
    vi.setSystemTime(new Date('2027-02-15T07:00:00.000Z'));
    expect((await send()).status).toBe(403);
  });

  it('limits tries per address', async () => {
    redis.incr.mockResolvedValue(11);
    expect((await send()).status).toBe(429);
    expect(redis.eval).not.toHaveBeenCalled();
  });

  it.each([
    ['a banned import', {}, BOT.replace('import pokemoncup', 'import os, pokemoncup'), "'os'"],
    ['time, which Camel Up allows', {}, `import time\n${BOT}`, "'time'"],
    [
      'a bot for old rules',
      {},
      `RULES_VERSION = 1\n${BOT}`,
      `for rules version 1. The current version is ${RULES.version}.`,
    ],
    ['a bot that uses re', {}, `import re\n${BOT}`, "'re'"],
    ['a large bot', {}, BOT + '#'.repeat(512 * 1024), '512 KB'],
    ['five Pokémon', { squad: SQUAD.split('\n\n').slice(1).join('\n\n') }, BOT, 'This one has 5'],
    ['a species outside the pool', { squad: SQUAD.replace('Pinsir', 'Mewtwo') }, BOT, 'Mewtwo is not in the pool'],
    ['a repeated species', { squad: SQUAD.replace('Pinsir', 'Gligar') }, BOT, 'twice'],
    ['a repeated item', { squad: SQUAD.replace('Soft Sand', 'Magnet') }, BOT, 'Two Pokémon hold Magnet'],
    ['no moves', { squad: SQUAD.replaceAll('- ', '') }, BOT, 'needs 1 to 4 moves'],
    ['a bad name', { botName: '../etc' }, BOT, 'Bot name'],
    ['a malformed code', { code: 'nope' }, BOT, 'replacement code'],
  ])('rejects %s before storing anything', async (_what, fields, bot, message) => {
    const res = await send(fields as Record<string, string>, bot);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain(message);
    expect(redis.eval).not.toHaveBeenCalled();
  });

  it('accepts relaxed bot names with spaces, digits, and punctuation', async () => {
    for (const botName of ['A', '2k27 Bot!', "Zoë's #1 Bot"]) {
      const res = await send({ botName });
      expect(res.status).toBe(200);
      expect((await res.json()).botName).toBe(botName);
    }
  });

  it('accepts numpy, json and the current rules version', async () => {
    expect(
      (
        await send(
          {},
          `import json, base64, zlib, struct\nimport numpy as np\nfrom numpy.linalg import solve\n${BOT}\nRULES_VERSION = ${RULES.version}\n`,
        )
      ).status,
    ).toBe(200);
    expect(JSON.parse(redis.eval.mock.calls[0][5])).toMatchObject({ rules: RULES.version });
  });

  it('accepts a bot just under 512 KB', async () => {
    expect((await send({}, BOT + '#'.repeat(512 * 1024 - BOT.length))).status).toBe(200);
  });
});

it('keeps the subject on one line, whatever the author typed', () => {
  expect(alertSubject({ botName: 'MyBot', author: 'Zoë\r\nBcc: x@y.z', version: 1 })).toBe(
    'Pokémon Cup: MyBot by Zoë Bcc: x@y.z',
  );
});
