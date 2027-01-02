---
name: verify-page
description: Run this site in a real browser after changing it — check a page (errors, failed requests, phone-width overflow, server render) or drive a feature's user journeys with screenshot evidence. Use before saying a UI change works.
---

# Verify a page or a feature

Two levels, one command (`npm run verify`, `scripts/verify-page.mjs`):

- **Page check** (`--route`): does the page load cleanly at desktop and phone width? Every route is listed in `docs/feature-map.md`, which names each page's parts (use those names in your report).
- **Journey** (`--journey`): does a feature work when someone uses it? Clicks through the real path, checks what the user sees after each step and the data written, and screenshots every step. Features with journeys: `features/README.md` in this directory. CI runs affected journeys at both widths on PRs and main. The deploy waits for a pass or explicit skip. CI uploads step reports and failure screenshots. The nightly run covers all features with every screenshot, and opens every page and post. CI has no `.env`, so a journey must not depend on one.

Changed a page with a journey? Run its journeys. A page check alone passes on a page whose buttons do nothing.

## Doctor

```bash
npm run verify -- --doctor
```

Read-only; starts and stops nothing. Reports Playwright's Chromium, `redis-server`, the checkout and branch, whether something already answers on the dev port and **whether that process is this checkout**, each journey file, and the outside services journeys need. A `✗` blocks the run and says what to do. Run it first when a run fails before reaching the page, or before using `--reuse-server`.

## Launch

The command launches what it needs and is ready only when the page answers:

- **Page checks** start `npm run dev` on `http://localhost:5173`, or reuse a running one with `--reuse-server` (only after the doctor says it is this checkout). Pages that read Redis need `--env-file <path>` with a `REDIS_URL`; without it they show their empty or error state.
- **Journeys that write data** (scores, games) start a **scratch Redis** (`redis-server` on a free port, in memory) and their own dev server on `http://localhost:5199` with `REDIS_URL` pointed at it and `REDIS_TLS_URL` removed. They never touch the database in `.env`, and refuse `--reuse-server`. Each journey starts with an emptied scratch database and a fresh browser profile (empty localStorage).

## Drive

```bash
npm run verify -- --route /pizza-rating
npm run verify -- --route / --route /writing                 # several pages
npm run verify -- --route all                                # every page and post, on a scratch Redis (nightly)
npm run verify -- --route /chesser-guesser --click "text=Start" --wait ".cg-wrap"
npm run verify -- --journey chesser-guesser                   # every journey for a feature
npm run verify -- --journey chesser-guesser/ranked-day        # one journey
npm run verify -- --journey all                               # every feature's journeys (the nightly suite)
npm run verify -- --journey chesser-guesser --widths 390      # phone only
npm run verify -- --journey chesser-guesser --json            # machine-readable report
```

Both levels run at 1280 px and 390 px unless `--widths` says otherwise, and fail on uncaught errors, `console.error`, same-origin 4xx/5xx or failed requests, and `alert()` dialogs. Page checks also fetch the page as Googlebot (status 200, `<footer>`, `<title>`) and fail on sideways scrolling.

Journeys live in `scripts/journeys/<feature>.mjs`; each step names one thing a user does and asserts what they then see. Selectors prefer roles and visible text (`getByRole('button', { name: 'Ranked' })`), the way a user finds things. A journey that crosses into another feature's page lists that page in `visits` (`features/README.md`, Journeys across features).

## Evidence

- Page checks: one full-page screenshot per route and width, paths printed.
- Journeys: `$TMPDIR/verify-page/<branch>/journeys/<feature>-<journey>-<width>/` holds `NN-<step>.png` taken after every step (a failed step is shot in the state it failed in) and `report.json` (steps, errors, page problems).

**Read the screenshots.** A step can pass while the page is still wrong: overlapping text, a stale panel, a board from the wrong side. Look at the steps for the part you changed before reporting success. In the report, name the journey and step, and quote the failure.

A failing journey is a finding. Decide which it is:

- **Product bug**: the page does the wrong thing. Report it; fix it if that is the task.
- **Journey drift**: the page changed on purpose. Update the journey and its feature file together.
- **Harness gap**: the runner can't do something (a new kind of wait, a dependency). Fix `scripts/lib/`.

Never loosen an assertion or delete a step to get a pass. If a finding stays unfixed, say so in its feature file's **Gotchas**.

## Cleanup

The command stops what it started (the dev server's process group, the scratch Redis) on exit, failure or Ctrl-C, and leaves a server it reused running. Evidence stays in `$TMPDIR` until the OS clears it. After a crash, `--doctor` shows a leftover server and its directory; stop it only if it is this checkout's.

## Helpers

| File | What it does |
|---|---|
| `scripts/verify-page.mjs` | The command: flags, page checks, runs journeys, prints the report |
| `scripts/lib/journeys.mjs` | Loads `scripts/journeys/*.mjs`; `step()`, `open()`, per-step screenshots, `report.json` |
| `scripts/lib/page-watch.mjs` | What counts as a broken page (errors, failed requests, dialogs) |
| `scripts/lib/chessboard.mjs` | `movePiece()` for journeys with a board |
| `scripts/lib/vite-journey-files.mjs` | Answers a journey's `files` in place of the CDN |
| `scripts/lib/pages.mjs` | The pages and posts `--route all` opens |
| `scripts/lib/scratch-redis.mjs` | Starts and stops the in-memory Redis (installed, or in Docker) |
| `scripts/lib/doctor.mjs` | The `--doctor` checks |
| `scripts/lib/dev-server.mjs` | Starts, reuses and stops the dev server (shared with `pr-screenshots`) |

What this does not cover:

- The production Lambda: `npm run test:deploy` (the `verify-lambda-deps` skill) after changing SSR dependencies.
- Before/after images on the PR: `npm run pr-screenshots` (AGENTS.md).

When a check or a journey is needed more than once, add it to the scripts rather than repeating steps by hand. A new feature journey: add `scripts/journeys/<feature>.mjs` and `features/<feature>.md` (contract in `features/README.md`), then run it once at both widths.
