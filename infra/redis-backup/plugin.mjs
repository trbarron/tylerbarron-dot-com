// The nightly Redis backup's bucket, permissions and alarm. Its schedule and
// function come from @scheduled in app.arc.
const ALERTS = 'arn:aws:sns:us-west-2:027237787789:site-runtime-alerts';
const DAY = 86_400;

export const deploy = {
  start({ cloudformation, stage }) {
    if (stage !== 'production') return;
    const resources = cloudformation.Resources;
    resources.RedisBackups = {
      Type: 'AWS::S3::Bucket',
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
      Properties: {
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
        LifecycleConfiguration: {
          Rules: [
            { Id: 'daily', Status: 'Enabled', Prefix: 'daily/', ExpirationInDays: 35 },
            { Id: 'monthly', Status: 'Enabled', Prefix: 'monthly/', ExpirationInDays: 400 },
          ],
        },
      },
    };

    const lambda = resources.RedisBackupScheduleLambda;
    lambda.Properties.Environment.Variables.BACKUP_BUCKET = { Ref: 'RedisBackups' };
    // A role of its own, so the public site can't reach the backups, and this
    // can only add them: not read, list or delete.
    delete lambda.Properties.Role;
    lambda.Properties.Policies = [
      {
        Version: '2012-10-17',
        Statement: [{ Effect: 'Allow', Action: 's3:PutObject', Resource: { 'Fn::Sub': '${RedisBackups.Arn}/*' } }],
      },
    ];

    // Two days without a successful run, whether it failed or never started.
    const metric = (Id, MetricName) => ({
      Id,
      ReturnData: false,
      MetricStat: {
        Metric: {
          Namespace: 'AWS/Lambda',
          MetricName,
          Dimensions: [{ Name: 'FunctionName', Value: { Ref: 'RedisBackupScheduleLambda' } }],
        },
        Period: DAY,
        Stat: 'Sum',
      },
    });
    resources.RedisBackupAlarm = {
      Type: 'AWS::CloudWatch::Alarm',
      Properties: {
        AlarmName: 'redis-backup-missing',
        AlarmDescription: 'No successful Redis backup for two days. See docs/deployment.md, Redis backups.',
        AlarmActions: [ALERTS],
        Metrics: [
          metric('runs', 'Invocations'),
          metric('errors', 'Errors'),
          { Id: 'backups', Expression: 'runs - FILL(errors, 0)', Label: 'Successful backups', ReturnData: true },
        ],
        ComparisonOperator: 'LessThanThreshold',
        Threshold: 1,
        EvaluationPeriods: 2,
        DatapointsToAlarm: 2,
        TreatMissingData: 'breaching',
      },
    };
  },
};
