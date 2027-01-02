import { randomUUID } from 'node:crypto';
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { combinedLog, type PracticeRow } from '~/features/opening-blitz/lib/practice-log';
import { DEFAULT_CONFIG } from '~/features/opening-blitz/lib/types';
import { append, entries, readPage } from '~/features/opening-blitz/server/practice-log.server';

const endpoint = process.env.TEST_DYNAMODB_URL;
if (endpoint && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(endpoint)) {
  throw new Error('TEST_DYNAMODB_URL must point to DynamoDB Local');
}

describe.skipIf(!endpoint)('Opening Blitz practice logs (DynamoDB Local)', () => {
  const TableName = 'practice-' + randomUUID();
  let db: DynamoDBClient;
  beforeAll(async () => {
    vi.stubEnv('AWS_REGION', 'us-west-2');
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'local');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'local');
    vi.stubEnv('AWS_ENDPOINT_URL_DYNAMODB', endpoint);
    vi.stubEnv('PRACTICE_LOG_TABLE', TableName);
    db = new DynamoDBClient({ endpoint });
    await db.send(
      new CreateTableCommand({
        TableName,
        BillingMode: 'PAY_PER_REQUEST',
        AttributeDefinitions: [
          { AttributeName: 'player', AttributeType: 'S' },
          { AttributeName: 'eventId', AttributeType: 'S' },
        ],
        KeySchema: [
          { AttributeName: 'player', KeyType: 'HASH' },
          { AttributeName: 'eventId', KeyType: 'RANGE' },
        ],
      }),
    );
  }, 20000);

  afterAll(async () => {
    try {
      await db.send(new DeleteTableCommand({ TableName }));
    } finally {
      db.destroy();
      vi.unstubAllEnvs();
    }
  });

  const batch = (device: string, offset: number) =>
    entries(
      device,
      Array.from({ length: 10 }, (_, i) => ({
        kind: 'run',
        data: {
          id: 'run-' + (offset + i),
          repertoireId: 'book',
          startedAt: offset + i,
          endedAt: null,
          timed: true,
          config: DEFAULT_CONFIG,
          review: null,
          result: null,
          engines: 'off',
        },
      })),
    )!;

  it('retries a partially committed batch without replacing earlier events', async () => {
    const first = new Map([...batch('phone', 0)].slice(0, 3));
    await append('player', first);
    const retry = batch('laptop', 0);
    await Promise.all([append('player', retry), append('player', retry)]);
    const { rows } = await readPage('player');
    expect(rows).toHaveLength(10);
    expect(rows.filter((r: PracticeRow) => r.device === 'phone')).toHaveLength(3);
    expect((await readPage('other')).rows).toEqual([]);
  });

  it('exports both devices across the query page boundary', async () => {
    for (let i = 0; i < 60; i += 10) await append('export', batch(i < 30 ? 'phone' : 'laptop', i));
    const page = await readPage('export');
    expect(page.next).toBeTruthy();
    const rest = await readPage('export', page.next);
    expect(rest.next).toBeUndefined();
    const log = combinedLog('export', [...page.rows, ...rest.rows]);
    expect(log.runs.map((r) => r.startedAt)).toEqual(Array.from({ length: 60 }, (_, i) => i));
    expect(log.runs.filter((r) => r.device === 'phone')).toHaveLength(30);
  });
});
