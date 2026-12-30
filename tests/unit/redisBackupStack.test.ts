import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { backupKeys } from '../../infra/redis-backup/handler.mjs';

const require = createRequire(import.meta.url);

/** The CloudFormation that `arc deploy --production` would send, without AWS. */
async function productionTemplate() {
  const inventory = await require('@architect/inventory')({ deployStage: 'production' });
  // Normally read from AWS; the packager only needs the names.
  inventory.inv._project.env.aws = { production: null, staging: null, testing: null };
  const cloudformation = require('@architect/package')(inventory);
  for (const plugin of inventory.inv.plugins._methods.deploy.start) plugin({ cloudformation, stage: 'production' });
  return cloudformation;
}

describe('nightly Redis backup', () => {
  it('runs under its own role, which can only add backups', async () => {
    const { Resources } = await productionTemplate();
    const { Properties } = Resources.RedisBackupScheduleLambda;

    expect(Resources.RedisBackupScheduleEvent.Properties).toMatchObject({
      ScheduleExpression: 'cron(15 3 * * ? *)',
      ScheduleExpressionTimezone: 'America/Denver',
    });
    expect(Properties.CodeUri).toMatch(/build\/redis-backup$/);
    expect(Properties.Role).toBeUndefined();
    expect(Properties.Policies.flatMap((p: { Statement: { Action: string }[] }) => p.Statement)).toEqual([
      expect.objectContaining({ Action: 's3:PutObject' }),
    ]);
    // Nothing the public site runs as may mention the bucket.
    expect(JSON.stringify([Resources.Role, Resources.AnyCatchallHTTPLambda])).not.toContain('RedisBackups');
    expect(Resources.RedisBackups.DeletionPolicy).toBe('Retain');
  });

  it('keeps an extra copy on the first of the month', () => {
    expect(backupKeys('2026-12-31T10:15:01.234Z')).toEqual(['daily/2026-12-31T10-15-01-234Z.json.gz']);
    expect(backupKeys('2027-01-01T10:15:01.234Z')).toEqual([
      'daily/2027-01-01T10-15-01-234Z.json.gz',
      'monthly/2027-01-01T10-15-01-234Z.json.gz',
    ]);
  });
});
