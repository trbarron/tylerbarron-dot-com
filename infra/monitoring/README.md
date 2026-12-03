# Site runtime monitoring

These files record the AWS monitoring settings applied on 13 November 2026. Apply changes through AWS. Editing the JSON alone has no effect. The files omit the recipient address.

- `runtime-alarms.json`: per-region CloudWatch `put-metric-alarm` configurations.
  Each `Configuration` is a CLI input object; `Region` selects the AWS endpoint.
- `site-healthcheck.json`: Route 53 `HealthCheckConfig` for the existing external
  HTTPS/string-match monitor. Do not run `create-health-check` again to edit it.
- `topic-policies.json`: regional operational SNS topic policies, preserving owner
  access and granting publication only to the exact site alarm ARNs/source account.
- `resources.json`: created health check ID and topic ARNs.

`docs/deployment.md` describes the thresholds, current verification state and
private backup location. Save fresh AWS configurations before changing anything.
Task 26 can later import these resources into managed infrastructure.
