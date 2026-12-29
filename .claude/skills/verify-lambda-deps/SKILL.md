---
name: verify-lambda-deps
description: Verify Node dependencies resolve from the packaged Lambda after a change to the SSR dependency graph.
---

# Verify Lambda dependencies

Run the production build and invoke the packaged handler:

```bash
npm run test:deploy
```

esbuild checks for unexpected external imports. The smoke test copies the Lambda outside the repository and requests pages as Googlebot. This reveals server-rendering errors that browsers can recover from. To include the health check and chess lobby, set `TEST_REDIS_URL` to a disposable local Redis instance.

For a route outside the smoke test, use a Googlebot request against the Architect
sandbox or a staged deployment. Confirm both the HTTP status and the rendered
content. Only dynamic imports of browser-only packages and of the AWS SDK clients (SNS,
SES, DynamoDB), which the Lambda runtime provides, are exempt from bundling.
