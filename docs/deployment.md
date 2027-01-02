# Deployment architecture

Use this guide to check the Lambda package, manage CloudFront caches, and troubleshoot releases.

## Lambda ZIP: handler and split SSR bundle

The deployed Lambda contains `server/index.mjs` and `server/chunks/`. esbuild packages
the handler, the Vite SSR build, and the dependencies that SSR uses. Blog post bodies
remain separate chunks. Client assets, fonts, and blog images are **not** in the Lambda —
they're served **same-origin through CloudFront**: the asset bucket is an origin on the
`tylerbarron.com` distribution (E1TUWNZL0WZZ6J) with `/assets/*`, `/fonts/*`,
`/images/*` behaviors (CachingOptimized, `Compress: True`). `VITE_CDN_URL` is
`https://tylerbarron.com`, and CI syncs the bucket in the "Publish assets + images to
CDN bucket" step. The `/assets/*`, `/fonts/*`, `/images/*` static fallback in
`server.ts` only runs in the local `arc sandbox` (`ARC_ENV !== 'production'`), and
serves `build/client/`.

Architect's own static bucket (`tbwebsiteremixproduction-staticbucket-cwaylfyux1aj`,
reachable only through API Gateway's `GET /_static/{proxy+}` route) serves nothing:
it is not a CloudFront origin and the app never requests `/_static`. Until 24 November
2026 every deploy re-uploaded the whole client build and image tree to it, one file at
a time: 110 of the 135 seconds `arc deploy` took. The 33 zero-byte chunks React Router
emits for resource routes failed every time (`SignatureDoesNotMatch`: aws-lite signs
empty bodies wrongly), and Architect logs those failures without failing the step.
`app.arc` now points `@static folder` at a directory that does not exist, so `arc
deploy` skips the upload ("@static folder … not found"). The section stays because
removing `@static` makes CloudFormation try to delete the bucket, which fails while
it holds objects. The bucket keeps its last upload; nothing reads it.

`arc deploy` reads the Lambda's environment variables from SSM
(`/tb-website-remix/production/*`). Never run `npx arc env` in CI: it prints every
stored value, and this repository's Actions logs are public.

CloudFront compresses on a delay: a freshly synced file serves **uncompressed** for the
first several requests (even on `x-cache: Hit`) while the edge populates the brotli
variant out of band. Don't diagnose a compression problem from one cold `curl` — hit it
a dozen times over a couple of minutes first. Objects under 1,000 bytes are never
compressed at all.

## Blog posts are ordinary modules

`posts/*.mdx` are compiled by `@mdx-js/rollup` as part of the Vite build
(`scripts/lib/vite-posts.mjs`); there is no separate compile step, and dev and production
take the same path. Each post is its own chunk on the server and in the browser, loaded
through `app/utils/post-modules.ts`. The blog route's loader awaits the post before
rendering, so the post is in the server's HTML; in the browser the chunk is fetched
alongside the route's data on navigation.

Listings (homepage, feed, sitemap, prev/next) read `virtual:posts-index`, a build-time
map of slug to frontmatter served by the same Vite plugin. They never import a post body,
so the cost of a listing doesn't grow with the length of the posts.

Images in posts are referenced as `/images/...` and left that way: the CDN is the same
origin as the site.

## What happens to the previous build on deploy

The deploy uploads `build/client/assets/` **without** `--delete`. The previous build's
hashed files have to outlive the deploy: the Lambda still in production renders HTML that
points at them until `arc deploy` finishes, edge-cached pages point at them for as long as
they are cached, and so do tabs that are already open. After the deploy,
`scripts/prune-old-assets.mjs` deletes files under `assets/` that are both older than 30
days and absent from the build just shipped. (An S3 lifecycle rule would be wrong here: a
file whose content didn't change keeps its old upload date, so a quiet month would expire
the live site's assets.)

Runs on `main` are never cancelled by a newer push (`concurrency` in `deploy.yml`); a
deploy cancelled between publishing assets and updating the Lambda is the half-state this
avoids.

## Slow checks: journeys and formal checks

The Deploy workflow runs `scripts/ci-gates.mjs` first, to decide which of its two slow
checks a change needs. The job summary lists the selected features or explains a skip.
The deploy waits for both.

The repository rule **Require CI on main** blocks a merge until every check but 🚀 Deploy has
passed. A skipped slow check counts as passed. The rule lists the checks by name, so renaming a
job in `deploy.yml` means changing the rule too, or every pull request waits for a check that
never reports. Nothing may push straight to `main`, the release included: a repository owned by
a person can't exempt the GitHub Actions app, so releases push only a tag. An admin can override
the rule on a pull request.

**Formal checks** run every mutation in `tests/mutations/` that a Vitest check must catch.
They run unless every changed file is one those checks can't depend on (posts, images,
docs, components, pages).

**Journeys** drive features in a browser.
Known feature paths select the union of their journeys. Shared or unknown code
defaults to all features unless the gate lists its consumers. Vitest checks
the ownership rules against runtime imports from the root, pages and API routes.
Keep the rules current for dependencies outside that graph, including assets.

On main, the gate can reuse a PR's check only if the PR contained the previous
main and its tree matches the push. For a pending check it waits up to nine
10-second intervals. Only success counts. Otherwise main runs its own checks.

`scripts/ci-journeys.sh` runs desktop and phone on one runner with separate
servers, Vite caches and scratch Redis instances. The journeys artifact includes
a report per scenario and screenshots of failures. Reproduce locally with
`npm run verify -- --journey book-club --journey opening-blitz` (substitute
the selected features), or `--journey all` for the full suite.

The Nightly workflow runs at 09:23 UTC: the full suite with screenshots of every step,
and `npm run verify -- --route all`, which opens every page and post at both widths. It also follows every link on the live
site (`npm run check:links`) and checks third-party APIs, CDN files and public endpoints
against their contracts (`npm run check:live`).
The Weekly exploration workflow runs Bombadil and its mutations on Mondays, and fails when
Blunder Watch has less than two weeks of games left. Both can be
dispatched manually, and neither deploys. A failure of either emails the owner.

## Pages cached at the edge

Routes that render the same HTML for everyone export `headers` from `~/utils/cache`
(`s-maxage=300, stale-while-revalidate=86400`, `max-age=0` for browsers):
the homepage, blog posts, and the static project pages. `tests/unit/page-cache.test.ts`
lists them and fails if one starts reading the request or Redis. Don't add it to a route
whose loader reads live data or whose server render depends on the query string (Pizza
Rating's `?town=`, Maia's `?deck=`). The deploy ends with a `/*` invalidation
(non-blocking).

On 12 November 2026 the default behavior was changed from managed `CachingDisabled`
to `site-honour-origin` (`85e06858-fe24-40d4-b9e8-ae426f6156a9`), defined in
`infra/cloudfront/honour-origin.json`. Minimum and default TTL are zero; maximum TTL
is one year. All query strings participate in the key; cookies and viewer headers do
not. The existing `AllViewerExceptHostHeader` origin request policy is unchanged,
as are the three asset behaviors, the response headers policy and the `www` redirect.

Live requests confirmed hits for `/`, `/blog/2026-goals` and the Rascals snapshot;
Chesser Guesser, Maia, available games and the `no-store` healthcheck stayed misses.
Two different query strings caused separate misses. To recheck caching, request a URL
twice with `curl -sS -D - -o /dev/null https://tylerbarron.com/` and inspect `x-cache`,
`age` and `cache-control`. Repeat for `/blog/2026-goals` and the snapshot (expect a hit),
and `/chesser-guesser`, `/marginal-maia-mentor`, `/api/multiple-choice-chess/available`
and `/healthcheck` (expect misses). Run `node scripts/check-live-site.mjs` for bot
rendering and Redis health. A POST created a game and its
state was readable by query string. The `www` redirect still preserves path and query.
Missing blog pages returned 404 (`Error from cloudfront`); their second response had
an `Age` header, showing CloudFront's separate short error cache still applies. The
policy does not promise zero caching of error responses; review error TTL separately
if immediate recovery of a missing URL is needed.

The snapshot taken before this change was in `/private/tmp`, which macOS clears, and no
longer exists (checked 28 December 2026). Save the current configuration somewhere durable
before the next change.

## Whose address a rate limit sees

The existing `www-to-apex-redirect` viewer-request function overwrites
`x-site-viewer-ip` with `event.viewer.ip` before preserving its existing www-to-apex
redirect. Source: `infra/cloudfront/viewer-request.js`. `clientIp()` prefers that
header, preserving native IPv6, then keeps the legacy address headers as fallbacks.
The default behavior retains `AllViewerExceptHostHeader`: the function's header is
forwarded, but the viewer's Host must never reach API Gateway.

The production Lambda guard requires `x-origin-verify` before routing any request,
including `/healthcheck`. Its value must exactly match `ORIGIN_VERIFY`; production
fails closed if the setting is absent. Local sandbox and staging bypass this guard.
CloudFront adds the header on the API origin and overwrites any viewer-supplied
value ([AWS origin-header documentation](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/add-origin-custom-headers.html)).
This guard is what makes the stamped IP trustworthy: direct callers can otherwise
forge any header. It rejects direct requests inside Lambda; it does not eliminate
the invocation cost of those requests.

Rollout preparation completed on 13 November 2026: AWS function tests passed for
IPv4, IPv6, forged-header overwrite and redirect query preservation, then the function
was published. The distribution reached `Deployed` with only the API origin custom
header changed. Its secret matches both the SecureString parameter
`/tb-website-remix/production/ORIGIN_VERIFY` and the live Lambda setting. The current
handler was updated with a revision guard while preserving all other variables;
`app.arc` declares the parameter for later deployments. Enforcement is live: on
28 December 2026 a direct request to the API origin returned 403 with
`Cache-Control: no-store`, with and without a forged `x-origin-verify` header. The live
rate-limit check is still open in [audit task 06](audit/tasks/06-trustworthy-client-ip.md).
The pre-change snapshots were in `/private/tmp` and no longer exist.

To rotate, use the comma-separated list `isTrustedOrigin` accepts:

1. Put `new,old` in the SSM parameter `/tb-website-remix/production/ORIGIN_VERIFY`
   (`aws ssm put-parameter --overwrite --type SecureString`, not `npx arc env`, which
   prints every value) and run a deploy.
2. Change the API origin's `x-origin-verify` custom header on the distribution to the
   new value (see "Changing CloudFront safely") and wait for `Deployed`.
3. Put just the new value in SSM and deploy again.

Never print the values in CI: the Actions logs are public. Until 24 November 2026
every deploy ran `arc env`, which printed `ORIGIN_VERIFY` and `ARC_APP_SECRET`. Both
were replaced on 24 November 2026 using the steps above (`ORIGIN_VERIFY` is SSM version
3; distribution E1TUWNZL0WZZ6J's API origin header carries the same value). Afterwards
a direct execute-api request with the old value returned 403, the new value 200, and
the bot check, Route 53 health check and all four alarms stayed healthy. The old values
in past Actions logs no longer grant anything. `ARC_APP_SECRET` is generated by
Architect for `@architect/functions` sessions, which this app doesn't use.

To undo enforcement, deploy the prior handler before removing
the CloudFront header or Lambda parameter. Never remove the secret first: production
fails closed. The execute-api endpoint must stay enabled because it is CloudFront's
origin; disabling it would also break the public site.

## The viewer-request function: scanner probes answered at the edge

`www-to-apex-redirect` (source `infra/cloudfront/viewer-request.js`) runs on the
default behavior only. Besides stamping the viewer IP and the www redirect, it answers
requests for software this site doesn't run with a plain 404 before they reach the
Lambda: PHP, ASP.NET, JSP and ColdFusion file types, `.env`/`.sql`/`.bak`, `wp-*`,
`cgi-bin`, `vendor`, `_next`, and any dotfile except `/.well-known/`. Vulnerability
scanners sent roughly 1,000 of these a day, and each one cost a Lambda invocation to
render the site's 404 page. A real route never matches: `tests/unit/cloudfront-viewer.test.ts`
checks every route in `app/routes.ts`, every blog post, and their `.data` URLs. Any
other miss still gets the site's own 404 page (and its `page_not_found` GA event).
Adding a route with a file extension means checking it against the pattern.

CI does not publish the function. Save the live code first, then load the new code
into the DEVELOPMENT stage, test it there, and publish:

```bash
aws cloudfront get-function --name www-to-apex-redirect --stage LIVE <private-dir>/live.js
ETAG=$(aws cloudfront describe-function --name www-to-apex-redirect --stage DEVELOPMENT --query ETag --output text)
aws cloudfront update-function --name www-to-apex-redirect --if-match "$ETAG" \
  --function-config '{"Comment":"Viewer IP, scanner 404s, www to apex","Runtime":"cloudfront-js-2.0"}' \
  --function-code fileb://infra/cloudfront/viewer-request.js
# test-function --stage DEVELOPMENT with a page, a probe and a www request, then:
aws cloudfront publish-function --name www-to-apex-redirect --if-match <etag-from-update>
```

Publishing takes effect at the edge within a few minutes. To roll back, run
`update-function` with the saved `live.js` and publish again. The effect shows in the
HTTP API's daily `4xx` count (`ApiId=4qklz67ic3`), which counts only what still
reaches the Lambda.

## Camel Up Cup: queued and emailed, never run here

A submitted bot is stored in the Redis hash `camelup:pending` (at most 25 waiting) and
announced by email through the SNS topic named in `CAMEL_NOTIFY_TOPIC_ARN`; the email
includes the bot's code. Nothing on the site executes it. `npm run camel:queue` lists the
waiting bots, `-- pull [dir]` writes them out as `.py` files, and `-- done <id>` removes
them after the tournament, which is run by hand and publishes `leaderboard.json` under
`images/camel-up/` as before. The Lambda's role needs `sns:Publish` on that topic; without
it, or without the variable, submissions are still queued and the failure is logged.

Submission email was verified end to end on 13 November 2026: the owner confirmed
receipt of both the direct SNS test and the live `NotificationCheck` bot email.
The test entry was verified in Redis and only that entry was removed; the queue
was empty afterwards. No submitted code was executed.

- SNS topic: `camel-up-cup-submissions`, ARN
  `arn:aws:sns:us-west-2:027237787789:camel-up-cup-submissions`.
- Site role inline policy: `camel-notify`, defined in `infra/iam/camel-notify.json`;
  it grants only `sns:Publish` to that topic.
- Architect production parameter:
  `/tb-website-remix/production/CAMEL_NOTIFY_TOPIC_ARN` (SecureString), activated by
  production deploy `43294486638`. The confirmed email address lives only in SNS.
- The old execution infrastructure, dedicated role/policy, site invocation grant
  and obsolete environment setting were removed with owner approval on 13 November.
  The live site configuration retains the notification setting. Email permission,
  the leaderboard object and all five live bot health checks passed afterwards.
- The configuration and policy backups and the code archive were in `/private/tmp` and no
  longer exist (checked 28 December 2026), so the old infrastructure can't be restored
  from them.

## Pokémon Cup: stored and emailed, never run here

An entry is a bot (up to 512 KB) and a squad. The details go in the Redis hash
`pokemoncup:entries` and the gzipped bot in `pokemoncup:bots`, both keyed by lowercase bot
name and written by one script. The limits are 40 entries and 8 MB of stored bots. Entries
close at the end of 14 February 2027 in Denver (`ENTRIES_CLOSE` in `app/contracts/pokemon-cup.ts`).

Each entry or replacement sends an alert through SES (`us-west-2`) from and to the verified
address in `POKEMON_CUP_EMAIL`. The alert has the names and hash, not the squad or the bot,
because the organizer also competes. If it fails, the entry is still stored and the failure
is logged. The account is in the SES sandbox, which is enough: alerts only go to an address
that is already verified.

Run `scripts/setup-pokemon-cup-mail.sh <address>` once from an admin session, before the
first deploy. It stores the address as
`/tb-website-remix/production/POKEMON_CUP_EMAIL`, adds the inline policy
`pokemon-cup-mail` to the site role (send only from that address, only to itself), and
sends a test message. The address is kept only in AWS.

When the cup repository makes a new rules version, change `app/features/pokemon-cup/lib/rules.ts` and build
`cup-engine.client.js` again (a test compares them). Each entry keeps the version it was sent under.

`npm run pokemon:queue` lists the entries, `-- pull [dir]` writes a cup folder for the
[pokemon-cup-2k27](https://github.com/trbarron/pokemon-cup-2k27) repository, and
`-- remove <bot name>` removes one.

## Content-Security-Policy: eval on the Maia pages only

`app/utils/csp.server.ts` builds the policy per document. Every page gets
`'wasm-unsafe-eval'`; only the pages that run Maia (`EVAL_PAGES`: `/beyond-the-book`,
`/marginal-maia-mentor` and `/opening-blitz`) get `'unsafe-eval'`, because
onnxruntime-web's WebGPU build uses `new Function`. A policy is fixed when a document
loads, so these pages must never be entered by client-side navigation: each route's
`clientLoader` turns any such navigation into a full page load, its empty `loader` keeps
that from running on first load (which would loop), and `shouldRevalidate` keeps `?deck=`
changes from reloading. A new page that needs eval goes in `EVAL_PAGES` and needs the same
three exports.

## Redis

`app/utils/redis.server.ts` verifies the server's TLS certificate. A provider with a
certificate no public CA signed needs `REDIS_TLS_REJECT_UNAUTHORIZED=0` in `@env`
(`arc env --add --env production REDIS_TLS_REJECT_UNAUTHORIZED 0`); prefer fixing the
certificate. Commands time out after 5 seconds.

## Redis backups

A second Lambda, `redis-backup` in `app.arc`, copies every Redis key to a private S3 bucket at
3:15 each morning, Denver time. `infra/redis-backup/` holds its code and the plugin that adds
the bucket, a role of its own that can only add files, and the alarm. The site's Lambda can't
reach the bucket. Backups are gzipped JSON under `daily/` (deleted after 35 days), with a copy
under `monthly/` on the first of the month (deleted after 400). Rate-limit counters are left out:
their names contain visitors' IP addresses. Deleting the stack leaves the bucket.

The `redis-backup-missing` alarm emails the site alerts topic after two days without a successful
backup. The topic only accepts alarms named in its policy
(`infra/monitoring/topic-policies.json`), which is applied by hand.

Opening Blitz practice logs are in DynamoDB and aren't covered.

To restore, from an admin session:

```bash
BUCKET=$(aws cloudformation describe-stack-resource --region us-west-2 \
  --stack-name TbWebsiteRemixProduction --logical-resource-id RedisBackups \
  --query StackResourceDetail.PhysicalResourceId --output text)
aws s3 ls "s3://$BUCKET/daily/"
aws s3 cp "s3://$BUCKET/daily/<file>" ~/redis-backups/
npm run redis:backup -- restore ~/redis-backups/<file>            # lists what it would write
npm run redis:backup -- restore ~/redis-backups/<file> --write    # writes only the missing keys
```

Add `--only <prefix>` to restore part of it and `--replace` to overwrite keys that exist. It
writes to the `REDIS_URL` in `.env`; set `REDIS_URL` to use another database. Keys that have
expired since the backup are left out. `npm run redis:backup -- save` makes a copy by hand.
Files in `~/redis-backups/` from before 29 December 2026 use an older format it won't read.

## Opening Blitz practice logs

The Architect deploy plugin in `infra/practice-log.mjs` adds a retained DynamoDB
Standard table to the production stack in us-west-2. CloudFormation assigns its
physical name and passes it to the Lambda as `PRACTICE_LOG_TABLE`. The role gets
`PutItem` and `Query` on this table only. The deploy identity needs permission to
create that table and update the role. Fixed provisioned capacity is 5 reads and
10 writes per second. There are no indexes, autoscaling, replicas or TTL.
A rollback that removes the resource retains the data. Reattach the retained table
before re-enabling sync on a replacement stack.

Run `bash scripts/test-practice-log.sh` with Docker running to check conditional
writes, concurrent retries, pagination and exports against DynamoDB Local. The
Opening Blitz and nightly journey jobs run this check alongside the browser tests.
The script starts a disposable container on a random loopback port.

The practice API uses the runtime's `@aws-sdk/client-dynamodb` through a dynamic
import. With no table configured, the dev server uses scratch Redis for journeys.
Production fails closed and browsers keep pending changes. To exercise the SDK
locally, point `AWS_ENDPOINT_URL_DYNAMODB` at a local emulator with dummy
credentials and set `PRACTICE_LOG_TABLE` to its table name. The string partition
and sort keys are `player` and `eventId`. Run the `opening-blitz/practice-sync`
and `opening-blitz/practice-backfill` journeys.

## Lambda response size cap is 6 MB (effectively ~4.5 MB raw)

API Gateway rejects Lambda responses larger than 6 MB. Because the handler
base64-encodes binary assets (~1.33× expansion), the practical raw-file limit is
~4.5 MB. Symptom of going over: HTTP 500 with body `{"message":"Internal Server Error"}`
and an `apigw-requestid` header. The Stockfish WASM (7.3 MB) hit this — now offloaded to
unpkg CDN; see `app/utils/chess/stockfish.ts`.

## Lambda dependency resolution

`npm run build:arc:server` bundles from the root install, so the deployed dependencies
come from the same lockfile as the client build and tests. The Vite SSR build can emit
bare npm imports. esbuild resolves those imports when it packages the Lambda and
checks its output for unexpected external modules. The Lambda has no separate npm
install. `arc deploy --no-hydrate` preserves the checked artifact.

`@aws-sdk/client-sns`, `@aws-sdk/client-sesv2`, `@aws-sdk/client-dynamodb` and
`@aws-sdk/client-s3` are provided by Lambda’s Node runtime. Camel Up Cup and Pokémon Cup
import the first two only when announcing a submission, the practice log imports the third
and the nightly Redis backup the last. The 3D viewer also remains external, with a dynamic
import that only runs in the browser.

`npm run test:deploy` builds the Lambda and invokes the packaged handler with
Googlebot requests. It copies the artifact outside the repository so runtime imports
cannot fall back to the root install. Set `TEST_REDIS_URL` to a disposable local
Redis server to also check the Redis health check and chess lobby.

## Stockfish and Maia in the Lambda: downloaded on first use, not shipped

Collaborative Checkmate decides disagreements with Stockfish on the server
(`app/utils/chess/stockfish.server.ts`), but the engine isn't in the Lambda zip. The first
search in a container downloads the two files it needs (18 lite single-threaded, ~7 MB)
from unpkg, the same pinned version the browser games load, checks each against a
pinned SHA-256, and keeps them in `/tmp` for the container's life. That costs about half
a second on a cold container's first disagreement and nothing after. A failed or
mismatched download is refused, and that turn falls back to the first player's move.
Bumping the version means new hashes (the command is in the file). In dev and tests the
files come from the `stockfish` devDependency, which never ships (it's 251 MB).

Maia, the opponent in its two-player games, works the same way (`app/utils/chess/maia/maia.server.ts`): onnxruntime-web
from jsDelivr and the model from Hugging Face, ~60 MB together, pinned by version or commit and
by SHA-256. A session needs ~750 MB of memory, which is why the function can't shrink much below
its 2,048 MB. If Maia can't load, the game plays a random legal move and logs the error. In dev and
tests it downloads to the system temp folder the first time it's used.

## Versioning (automated semver in the footer)

Releases are **fully automated by semantic-release** (`release` in `package.json`), driven by
[Conventional Commits](https://www.conventionalcommits.org): `fix:` and `perf:` → patch,
`feat:` → minor, `feat!:`/`BREAKING CHANGE:` → major (commit-analyzer's default rules). The optional scope names the project (`feat(runescape-rascals): …`); the allowed list is `commitlint.config.js`.
Other types (`chore:`, `ci:`, `docs:`, `refactor:`, `test:`) don't release.

Each push to `main` starts this sequence.

1. **Plan the version.** `scripts/plan-release.mjs` calls the semantic-release JavaScript API with `dryRun: true`. The build uses the planned version as `APP_VERSION`. If the commits do not require a release, the build uses the newest release tag. The step also saves the release notes for step 4.
2. **Deploy the site.** The workflow builds the site, publishes the assets, and deploys the Lambda.
3. **Check the live site.** `scripts/check-live-site.mjs` requests the homepage, a blog post, the chess lobby, the pizza map, and the Redis healthcheck as Googlebot. Each request has a timeout and a retry limit. A deployment query parameter gives the check its own CloudFront cache key. Keep the query string in the HTML cache policy. The page footers must show the planned version and source commit.
4. **Publish the version.** After the live checks pass, `npx semantic-release` tags the deployed commit, for example `5.62.1` (`tagFormat: "${version}"`), if a release is due. It commits nothing: `package.json` has no version, and the tags are the only record of it. The GitHub Release contains the release notes.

If the build, upload, deployment, or live check fails, the workflow stops before tagging. If publication fails after deployment, check the workflow run to see whether it created a tag.

The first deployment using this order was verified in [run 43265605861](https://github.com/trbarron/tylerbarron-dot-com/actions/runs/43265605861):
bot checks finished at 17:07:41 UTC, then tag `5.62.1` was created at 17:07:49.
The live footer showed `v5.62.1 · 1f2e2be`, matching the deployed merge commit;
independent live checks passed. Workflow-dispatch run
`43294486638` subsequently verified the no-release path: it built and deployed
`5.62.1` unchanged, passed bot checks, and semantic-release reported no relevant
changes in both planning and publication steps.

Releases up to `5.126.3` also pushed a `chore(release)` commit that bumped `package.json`, so
those tags point at that commit instead of the deployed one.

The GitHub Release object is created by a separate **non-blocking** `gh release create`
step in `deploy.yml` (not `@semantic-release/github`), after deployment and tagging.
A transient GitHub API failure in this step once aborted a deploy and left a
tagged-but-undeployed state (2026-06-10 outage); it remains non-blocking. If that step gets skipped by an outage, the Release for that tag stays missing
(tags are the source of truth; semantic-release doesn't read Releases) — recreate it
with:

```bash
gh release create <tag> --title <tag> --verify-tag --generate-notes
```

`vite.config.ts` injects `APP_VERSION` (falling back to the newest release tag) as
`__APP_VERSION__` (and the short commit hash as `__GIT_COMMIT__`); `footer.tsx` renders
`v<version> · <hash>`. The deploy checkout uses `fetch-depth: 0` so semantic-release can
see all tags/history. To cut a release you just push conventional commits — no manual
version step. Validate locally with:

```bash
GITHUB_TOKEN=$(gh auth token) npx semantic-release --dry-run --no-ci
```

Commit messages are enforced locally: a **Husky** `commit-msg` hook (`.husky/commit-msg`)
runs **commitlint** (`commitlint.config.js`, extends `@commitlint/config-conventional`) and
rejects non-conventional messages. The hook installs via the `prepare` script on
`npm install`; CI sets `HUSKY=0`. Because pull requests are squash-merged,
`.github/workflows/pr-title.yml` runs the same `commitlint` check against every PR title
(re-running when the title is edited).

## Running the live check manually

`node scripts/check-live-site.mjs` checks production; pass an origin URL as its first
argument to check another deployment. Set `APP_VERSION` and `GITHUB_SHA` together to
require an exact build in the footer. Without `APP_VERSION`, it checks server-rendered
HTML and Redis health without requiring a particular release. This is read-only.

On 12 November 2026, the live healthcheck returned `200 OK`, the Multiple Choice Chess
available-games endpoint returned `200`, and all five bot smoke checks passed. No Redis
TLS opt-out was added. The provider certificate and production environment variables
were not inspected, so this confirms operational health rather than independently
proving certificate verification is enabled.

## Deploy invalidation permission

The 12 November deploy run `43255646885` failed its non-blocking invalidation step:
IAM user `remix-deployer` lacked `cloudfront:CreateInvalidation`. Asset pruning
succeeded (`236 objects under assets/, 117 in this build, 0 to prune`). The user now
has inline policy `invalidate-site`, defined in `infra/iam/site-invalidation.json`,
scoped to distribution `E1TUWNZL0WZZ6J`. IAM simulation returned `allowed`; production deploy run `43265605861` then
successfully created invalidation `I27Q2BUPLQL5CX4V92HZXA4QWO` and pruned assets
(`259 objects under assets/, 117 in this build, 0 to prune`). There was no previous inline policy
of this name. The user policy list was saved alongside the distribution rollback.

## Infrastructure findings still awaiting decisions

- The production API `4qklz67ic3` (`TbWebsiteRemixProduction`), `$default` stage,
  already has rate 50 requests/second and burst 100. The site Lambda is
  `TbWebsiteRemixProduction-AnyCatchallHTTPLambda-W9sc2MIDWGc5`, role
  `TbWebsiteRemixProduction-Role-ug891mYULLZo`. It has no reserved concurrency;
  observed maximum concurrency from 29 October through 12 November was 56, so
  the audit's suggested cap of 20 would cut below observed traffic. No concurrency
  cap was added. Account quota: 1000 concurrent executions, 999 unreserved at inspection.
- Budget `Monthly Budge` already has a USD 5 monthly limit, actual-spend thresholds
  at 80% and 100%, and a forecast threshold at 100%. Subscriber addresses and delivery
  were not inspected; no budget or notification was changed.
- The default behavior already uses response headers policy `RemixAPIPolicy`
  (`c57b2c88-4e22-4839-8e17-2001d835bfca`), with CORS configuration and empty security
  header sections. Task 15's instruction to stop when a policy exists applies:
  preserve the CORS configuration when preparing a later security-header change.

## Changing CloudFront safely

Before any distribution change, save `aws cloudfront get-distribution-config --id
E1TUWNZL0WZZ6J` to a private local file. It contains the ETag and full
`DistributionConfig`; it may also contain origin secrets, so never commit it. Make a
separate JSON file containing only `DistributionConfig`, edit the intended fields,
and compare it with the original before applying. Use `aws cloudfront
update-distribution --id E1TUWNZL0WZZ6J --if-match <saved-etag>
--distribution-config file://<edited-config>`; an ETag mismatch means inspect again,
not retry blindly. Wait for distribution status `Deployed`, then run the cache and
live-site checks above. To roll back, fetch a fresh ETag and apply the saved original
`DistributionConfig`, then invalidate `/*`. Preserve unrelated origins, behaviors,
edge functions and response-header policies on every change.

## Runtime monitoring

Configured and verified end to end on 13 November 2026. Both regional SNS email
subscriptions are confirmed. All four alarms were exercised once using labeled
notification tests; CloudWatch action history recorded successful SNS publication
for each, and the owner confirmed receipt of all four named emails. Normal metric
evaluation returned every alarm to `OK`; no outage was induced and no state was
forced back to healthy. Live bot/Redis checks passed. Camel Up Cup uses its own
separate notification topic.

| Alarm | Region | Condition |
| --- | --- | --- |
| `site-lambda-errors` | `us-west-2` | Lambda `Errors`, Sum ≥ 5 in 300 seconds |
| `site-5xx` | `us-west-2` | HTTP API `5xx`, Sum ≥ 10 in 300 seconds |
| `site-lambda-throttles` | `us-west-2` | Lambda `Throttles`, Sum ≥ 1 in 300 seconds |
| `site-healthcheck` | `us-east-1` | Route 53 `HealthCheckStatus` < 1 in two consecutive 60-second periods |

The Lambda alarms use function dimension
`TbWebsiteRemixProduction-AnyCatchallHTTPLambda-W9sc2MIDWGc5`; the HTTP API alarm uses
`ApiId=4qklz67ic3`. Both API metric dimension sets were inspected; the alarm uses the
API-level series. Runtime count metrics treat missing data as `notBreaching` so a
quiet site does not alert. The continuously sampled health metric treats missing
data as `breaching`; two missing/unhealthy periods alert after startup.

Route 53 health check `95a221d8-c0af-5102-0952-30f168a1b8c2` sends HTTPS requests to
`https://tylerbarron.com/healthcheck`, accepts HTTP 2xx and 3xx responses, enables SNI, and uses
30-second checks with failure threshold 3 in `us-west-2`, `us-east-1` and `eu-west-1`.
Probes in all three regions returned HTTP 200. This check monitors uptime independently of DNS routing.

Regional SNS topics are named `site-runtime-alerts` in account `027237787789`, in
`us-west-2` for runtime metrics and `us-east-1` for Route 53 health metrics. Their
policies preserve the owner policy and allow `cloudwatch.amazonaws.com` to publish
only for the four exact alarm ARNs with the expected source account. Route 53 metrics
are published in `us-east-1`, so its notification topic is regional too. Recipient
addresses belong only in SNS, never in this repository.

Definitions and resource IDs are in `infra/monitoring/`. Before editing existing
alarms or topic policies, save their current configurations. Before setup there
were no site alarms and the topics had their default policies.

## Project images deploy automatically

All repository images live under `public/images/`, including the former
`app/images/<Project>/` files. Project components keep using `getImageUrl()`;
they are served at `/images/<project>/<file>`. The normal CI image
sync publishes them, so there is no separate `deploy:images` command.

Before the move on 13 November 2026, all 47 project files were found in the CDN
bucket at matching keys and sizes. Three extra objects (`Global/email.svg`,
`Global/git.svg`, `Global/in.svg`) were retained; image sync does not use `--delete`.
Ordinary images now upload with `public,max-age=86400`. Models, pizza data and
project share cards retain `public,max-age=3600`; hashed build assets remain immutable.

Existing unchanged bucket objects retain their previous cache metadata because
`aws s3 sync` skips them. No metadata rewrite was performed. Existing browser
copies cached as immutable can persist until their old TTL expires; use a new
filename when an image replacement must be visible immediately.
