# Repository improvements

Work in order within each section. Keep the current deployment model and asset retention policy. Check off an item when its tests pass.

## Correctness

- [x] Fail deployment when a present asset directory cannot be uploaded. Test missing directories and failed uploads without AWS.
- [x] Keep the active RL run in the dashboard when the registry exceeds 12 entries. Keep the displayed title and selected run together.
- [x] Cancel obsolete leaderboard polls in all three chess leaderboards. Test two responses arriving in reverse order.
- [x] Read the route configuration directly in the feature map and CloudFront tests. Include legacy aliases in the latter.
- [x] Exercise the production practice log adapter against DynamoDB Local in CI. Cover concurrent duplicates, partial retries, pagination and exports across devices.

## Project organization

- [x] Move Opening Blitz UI, hooks, logic and persistence into one feature directory. Preserve routes, shared chess code, cross-project imports, generated assets and journey selection.
- [ ] Separate the RL dashboard's charts, controls and page composition. Separate Redis reads from parsing and aggregation, then remove unused comparison code.
- [ ] Migrate other active projects when editing them, starting with Chesser Guesser. Keep shared UI, polling, Redis and chess utilities outside individual features.
- [ ] Consolidate project identifiers, visibility, URLs and card metadata where they overlap. Test hidden projects, external links and aliases.

## CI and maintenance

- [x] Require a failed Vitest test before counting a mutation as caught. Run Opening Blitz mutations on relevant changes.
- [ ] Schedule the slower Blunder Watch mutation checks.
- [ ] Add local check commands and document Redis, browser and journey setup in the README.
- [ ] Validate PR titles against release conventions when using squash merges.
- [ ] Measure CI duration and runner usage before grouping static checks. Keep expensive independent checks parallel.
- [ ] Establish bundle budgets for shared assets, major routes and the Lambda from a measured baseline.
- [ ] Run a small deterministic visual suite with a pinned browser and fonts.
- [ ] Separate current operating guides from completed audits and implementation notes.
