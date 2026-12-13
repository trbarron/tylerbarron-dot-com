// Use the site's existing stack and role. No AWS resources for local journeys.
export const deploy = {
  start({ cloudformation, stage }) {
    if (stage !== 'production') return;
    const resources = cloudformation.Resources;
    resources.PracticeLog = {
      Type: 'AWS::DynamoDB::Table',
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
      Properties: {
        BillingMode: 'PROVISIONED',
        ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 10 },
        AttributeDefinitions: ['player', 'eventId'].map((AttributeName) => ({ AttributeName, AttributeType: 'S' })),
        KeySchema: [
          { AttributeName: 'player', KeyType: 'HASH' },
          { AttributeName: 'eventId', KeyType: 'RANGE' },
        ],
      },
    };
    resources.Role.Properties.Policies.push({
      PolicyName: 'PracticeLog',
      PolicyDocument: {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Action: ['dynamodb:PutItem', 'dynamodb:Query'],
            Resource: { 'Fn::GetAtt': ['PracticeLog', 'Arn'] },
          },
        ],
      },
    });
    const lambda = resources.AnyCatchallHTTPLambda;
    lambda.Properties.Environment.Variables.PRACTICE_LOG_TABLE = { Ref: 'PracticeLog' };
  },
};
