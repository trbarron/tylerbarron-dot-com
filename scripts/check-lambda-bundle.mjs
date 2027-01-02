import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mock } from 'node:test';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import Redis from 'ioredis';

const server = path.resolve(import.meta.dirname, '../server');
const files = await readdir(server);
assert.deepEqual(files.sort(), ['chunks', 'index.mjs', 'package.json'], 'Unexpected files in the Lambda package');

// Run outside the repo so missing imports cannot resolve from the root node_modules.
const temp = await mkdtemp(path.join(tmpdir(), 'site-lambda-smoke-'));
try {
  await cp(server, temp, { recursive: true });
  process.env.NODE_ENV = 'production';
  process.env.ARC_ENV = 'production';
  process.env.ORIGIN_VERIFY = 'local-smoke-test';
  const redis = process.env.TEST_REDIS_URL;
  if (redis) {
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(redis).hostname), 'Use disposable local Redis');
    process.env.REDIS_URL = redis;
  }

  const { handler } = await import(pathToFileURL(path.join(temp, 'index.mjs')).href);
  const request = (rawPath, headers, method = 'GET') =>
    handler(
      {
        version: '2.0',
        rawPath,
        rawQueryString: '',
        headers: { host: 'tylerbarron.com', 'user-agent': 'Googlebot/2.1', ...headers },
        requestContext: { http: { method } },
      },
      {},
    );
  const origin = { 'x-origin-verify': process.env.ORIGIN_VERIFY };
  assert.equal((await request('/')).statusCode, 403);
  const errors = mock.method(console, 'error', () => {});
  try {
    const missingAction = await request(
      '/missing-route',
      {
        ...origin,
        origin: 'https://tylerbarron.com',
        'x-forwarded-host': 'invalid host',
      },
      'POST',
    );
    assert.equal(missingAction.statusCode, 405);
    assert.equal(errors.mock.callCount(), 0, 'Expected routing errors should not be logged as server failures');
  } finally {
    errors.mock.restore();
  }
  console.log('✓ Canonical request origin and quiet 405');
  const pages = ['/', '/blog/fastball-mph-difference', '/blog/triple-bypass', '/pizza-rating', '/camel-up-cup'];
  if (redis) pages.push('/multiple-choice-chess');
  for (const page of pages) {
    const response = await request(page, origin);
    assert.equal(response.statusCode, 200, page);
    assert.match(response.body, /<html\b[\s\S]*<footer\b/i, page);
    console.log('✓ %s', page);
  }
  if (redis) {
    const response = await request('/healthcheck', origin);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.trim(), 'OK');
    console.log('✓ Redis healthcheck');
  }

  // The nightly backup, with a stand-in for the runtime's own S3 client.
  const backup = path.join(temp, 'backup');
  await cp(path.resolve(import.meta.dirname, '../build/redis-backup'), backup, { recursive: true });
  const s3 = path.join(backup, 'node_modules/@aws-sdk/client-s3');
  await mkdir(s3, { recursive: true });
  await writeFile(path.join(s3, 'package.json'), '{"type":"module","main":"index.js"}');
  await writeFile(
    path.join(s3, 'index.js'),
    `export class PutObjectCommand { constructor(input) { this.input = input; } }
     export class S3Client { async send({ input }) { (globalThis.savedBackups ??= []).push(input); } }`,
  );
  const { handler: runBackup } = await import(pathToFileURL(path.join(backup, 'index.mjs')).href);
  if (redis) {
    process.env.REDIS_TLS_URL = redis;
    process.env.BACKUP_BUCKET = 'backups';
    const client = new Redis(redis);
    await client.set('smoke-test:backup', 'kept');
    await runBackup();
    await client.del('smoke-test:backup');
    client.disconnect();
    const [saved] = globalThis.savedBackups;
    assert.equal(saved.Bucket, 'backups');
    assert.match(saved.Key, /^daily\/.+\.json\.gz$/);
    assert.deepEqual(JSON.parse(gunzipSync(saved.Body)).entries['smoke-test:backup'].value, ['kept']);
    console.log('✓ Redis backup');
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
// The Lambda intentionally keeps its Redis connection open across requests.
process.exit(0);
