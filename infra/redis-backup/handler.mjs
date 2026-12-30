import { gzipSync } from 'node:zlib';
import Redis from 'ioredis';
import { takeSnapshot } from './snapshot.mjs';

/** Where a backup goes: every night, plus a copy kept for a year on the first of the month. */
export function backupKeys(takenAt) {
  const file = `${takenAt.replace(/[:.]/g, '-')}.json.gz`;
  return takenAt.slice(8, 10) === '01' ? [`daily/${file}`, `monthly/${file}`] : [`daily/${file}`];
}

/** The nightly Lambda. Any failure throws, so the run counts as an error and the alarm sees no backup. */
export async function handler() {
  const redis = new Redis(process.env.REDIS_TLS_URL, { maxRetriesPerRequest: 3, connectTimeout: 5_000 });
  redis.on('error', (error) => console.error('Redis client error:', error.message));
  let snapshot;
  try {
    snapshot = await takeSnapshot(redis);
  } finally {
    redis.disconnect();
  }
  if (snapshot.count === 0) throw new Error('Redis is empty; not saving a backup of nothing');

  const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
  const s3 = new S3Client({});
  const Body = gzipSync(JSON.stringify(snapshot));
  for (const Key of backupKeys(snapshot.takenAt))
    await s3.send(
      new PutObjectCommand({ Bucket: process.env.BACKUP_BUCKET, Key, Body, ContentType: 'application/gzip' }),
    );
  console.log('Backed up %d keys, %d bytes', snapshot.count, Body.length);
}
