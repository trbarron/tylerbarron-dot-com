import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { getRedisClient } from '~/utils/redis.server';
import { DeviceId, PracticeBatch } from '~/contracts/openingBlitz';
import { PAGE, type PracticeEvent, type PracticeRow } from '../lib/practiceLog';

/** The rows to store for a batch of events, by event id; null if the batch doesn't fit the contract. */
export function entries(device: unknown, raw: unknown) {
  const dev = DeviceId.safeParse(device);
  if (!dev.success || !PracticeBatch.safeParse(raw).success) return null;
  // Stored as sent: the contract checks the fields it names and lets the rest through.
  const events = raw as PracticeEvent[];
  const records = new Map<string, string>();
  for (const event of events) {
    const key =
      event.kind === 'answer'
        ? 'answer-' + event.data.eventId
        : event.kind === 'game'
          ? 'game-' + event.data.game.id
          : (event.data.endedAt === null ? 'start-' : 'end-') + event.data.id;
    records.set(key, JSON.stringify({ version: 1, device: dev.data, event } satisfies PracticeRow));
  }
  return records;
}

let client: DynamoDBClient | undefined;
async function dynamo() {
  const sdk = await import('@aws-sdk/client-dynamodb');
  client ??= new sdk.DynamoDBClient({});
  return { sdk, db: client };
}

export async function append(player: string, records: Map<string, string>) {
  const TableName = process.env.PRACTICE_LOG_TABLE;
  if (!TableName && import.meta.env.DEV) {
    for (const [key, value] of records) await getRedisClient().hsetnx('practice:' + player, key, value);
    return;
  }
  if (!TableName) throw new Error('Practice log table missing');
  const { sdk, db } = await dynamo();
  await Promise.all(
    [...records].map(async ([eventId, json]) => {
      try {
        await db.send(
          new sdk.PutItemCommand({
            TableName,
            Item: { player: { S: player }, eventId: { S: eventId }, payload: { S: json } },
            ConditionExpression: 'attribute_not_exists(eventId)',
          }),
        );
      } catch (error) {
        // A previous attempt may have committed even if its response was lost.
        if (!(error instanceof sdk.ConditionalCheckFailedException)) throw error;
      }
    }),
  );
}

export async function readPage(player: string, after?: string) {
  const TableName = process.env.PRACTICE_LOG_TABLE;
  if (!TableName && import.meta.env.DEV) {
    const data = await getRedisClient().hgetall('practice:' + player);
    const keys = Object.keys(data)
      .sort()
      .filter((key) => !after || key > after)
      .slice(0, PAGE);
    return { rows: keys.map((k) => JSON.parse(data[k])), next: keys.length === PAGE ? keys.at(-1) : undefined };
  }
  if (!TableName) throw new Error('Practice log table missing');
  const { sdk, db } = await dynamo();
  const page = await db.send(
    new sdk.QueryCommand({
      TableName,
      KeyConditionExpression: '#player = :player',
      ExpressionAttributeNames: { '#player': 'player' },
      ExpressionAttributeValues: { ':player': { S: player } },
      ExclusiveStartKey: after ? { player: { S: player }, eventId: { S: after } } : undefined,
      ConsistentRead: true,
      Limit: 50,
    }),
  );
  return {
    rows: (page.Items ?? []).map((item) => JSON.parse(item.payload.S!)),
    next: page.LastEvaluatedKey?.eventId.S,
  };
}
