# 06 — Verify rate limits use the trusted viewer IP

PR #141 merged the viewer-IP changes. The CloudFront redirect sets `x-site-viewer-ip` and passed the AWS IPv4, IPv6, and redirect tests. The deployed API origin header matches the secret in Parameter Store and Lambda. On 28 December 2026 direct requests to the API origin returned 403 with `Cache-Control: no-store`, with and without a forged `x-origin-verify` header.

See `docs/deployment.md` for resource names, trust model, staging and rollback.

## Remaining

This creates games in production, so ask the owner first.

- Confirm CloudFront health, bot rendering, cached pages and live APIs still work.
  Run `node scripts/check-live-site.mjs` and the documented cache checks. Confirm
  the www redirect still preserves paths and repeated/encoded query values.
- Exercise the 20/hour Multiple Choice Chess create limit with changing forged
  `X-Forwarded-For`, `CloudFront-Viewer-Address` and `x-site-viewer-ip` headers.
  Confirm the limit returns 429 and Redis uses one real viewer-IP bucket, with no
  forged-address buckets. Keep generated games identifiable and remove only those
  test records afterwards; do not disrupt existing players or erase their quotas.
- Record the actual deployment and verification in `docs/deployment.md`, then
  remove this completed brief from the task folder and update the audit index.

Do not disable the execute-api endpoint: CloudFront uses it as its origin.
Never print or commit the origin secret, Redis credentials or full AWS snapshots.
