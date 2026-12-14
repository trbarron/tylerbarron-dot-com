import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { getRedisClient } from '~/utils/redis.server';
import { PAGE, type PracticeEvent, type PracticeRow } from '../lib/practiceLog';

const id = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
const time = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const strings = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === 'string');

function validEvent(value: unknown): value is PracticeEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as PracticeEvent;
  if (!event.data || typeof event.data !== 'object') return false;
  switch (event.kind) {
    case 'answer': {
      const a = event.data;
      return (
        id(a.runId) &&
        id(a.eventId) &&
        a.eventId.startsWith(a.runId + '-') &&
        id(a.repertoireId) &&
        time(a.at) &&
        ['book', 'offBook', 'recognition'].includes(a.kind) &&
        ['right', 'wrong', 'time', 'unchecked'].includes(a.outcome) &&
        typeof a.key === 'string' &&
        typeof a.played === 'string' &&
        strings(a.moves) &&
        strings(a.book) &&
        (a.ms === null || Number.isFinite(a.ms))
      );
    }
    case 'run': {
      const r = event.data;
      return (
        id(r.id) &&
        id(r.repertoireId) &&
        time(r.startedAt) &&
        (r.endedAt === null || time(r.endedAt)) &&
        typeof r.timed === 'boolean' &&
        !!r.config &&
        typeof r.config === 'object'
      );
    }
    case 'game': {
      const g = event.data.game;
      return !!g && id(g.id) && time(g.startedAt) && time(g.endedAt) && Array.isArray(g.moves) && !!g.scenario;
    }
    default:
      return false;
  }
}

export function entries(device: unknown, events: unknown) {
  if (!id(device) || !Array.isArray(events) || !events.length || events.length > PAGE || !events.every(validEvent))
    return null;
  const records = new Map<string, string>();
  for (const event of events) {
    const key =
      event.kind === 'answer'
        ? 'answer-' + event.data.eventId
        : event.kind === 'game'
          ? 'game-' + event.data.game.id
          : (event.data.endedAt === null ? 'start-' : 'end-') + event.data.id;
    records.set(key, JSON.stringify({ version: 1, device, event } satisfies PracticeRow));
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
