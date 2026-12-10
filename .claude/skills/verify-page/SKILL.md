---
name: verify-page
description: Run a page of this site in a real browser after changing it, and report errors, failed requests, phone-width overflow and the server-rendered HTML, with screenshots. Use before saying a UI change works.
---

# Verify a page

Look up the page in `docs/feature-map.md` first. It names each part of the page (use those names in your report) and says what data the page needs.

```bash
npm run verify -- --route /pizza-rating
npm run verify -- --route / --route /writing           # several pages
npm run verify -- --route /chesser-guesser --click "text=Start" --wait ".cg-wrap"
npm run verify -- --route /blunder-watch --env-file <path-to-.env>   # Redis pages
npm run verify -- --route /set --json                   # machine-readable report
```

It starts the dev server (or use `--reuse-server` if one already serves this checkout), then for each route:

- fetches the page as Googlebot and checks for a complete server render (status 200, `<footer>`, `<title>`);
- opens it at 1280 px and 390 px, waits for fonts, images and network requests to settle, runs any `--click` steps, and fails on uncaught errors, `console.error`, same-origin 4xx/5xx or failed requests, and sideways scrolling;
- saves a full-page screenshot per width and prints its path.

Exit code 1 means a check failed. Fix the cause, not the check.

**Read the screenshots.** A page can pass every check and still be wrong: a panel stuck on skeletons, an empty board, overlapping text. Open the phone and desktop images for the part you changed before reporting success.

What this does not cover:

- Pages that need a game or poll id: create one first (from the lobby page, or the API), then verify the resulting URL.
- The production Lambda: run `npm run test:deploy` (the `verify-lambda-deps` skill) after changing SSR dependencies.
- Before/after comparison for the PR: `npm run pr-screenshots` (AGENTS.md).

When a page needs a new kind of check more than once, add it to `scripts/verify-page.mjs` rather than repeating the steps by hand.
