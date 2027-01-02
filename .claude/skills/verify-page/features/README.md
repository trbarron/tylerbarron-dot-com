# Features with journeys

How to drive each interactive feature of the site and what proves it works. Every page route is in `docs/feature-map.md`; this directory goes deeper for the features worth driving end to end. Each feature here has a runnable journey file in `scripts/journeys/`.

## Baseline preconditions

- `npm run verify -- --doctor` shows no `✗`.
- Dependencies installed (`npm ci`) and Playwright's Chromium present (`npx playwright install chromium`).
- `redis-server` on PATH, or Docker running, for journeys marked **scratch Redis**. They never use `.env`'s database.
- Network access for the outside services a journey lists (the doctor checks them).

## Driving conventions

- Run journeys through `npm run verify -- --journey <feature>[/<journey>]`, not by hand: the runner gives each journey an empty database, a fresh browser profile and screenshots.
- One `step()` is one thing a user does plus what they then see. Name it in plain words ("Enter a username: the first puzzle loads").
- Find elements by role and visible text. Reach for CSS only where the page has no accessible name (chessground's `cg-board`), and say so in a comment.
- Data a journey writes is checked in Redis as well as on screen. Seed what makes results predictable (a known daily puzzle set) rather than asserting loosely.
- Default widths are 1280 and 390. A journey must pass at both.

## Proof and skip reporting

Report each journey as **passed**, **failed** (step name and the first lines of the error, plus the screenshot path), or **skipped** (with why: a doctor `✗`, an outside service down). "Passed" requires every step to pass and no page problems. A journey you did not run is skipped, not passed.

## Feature entry contract

Each `<feature>.md`: an H1, one paragraph saying what the feature is for, then exactly these sections:

- `## Sub-features`: the parts a user can use, each with the journey that covers it (or "not covered").
- `## How to get to it (user POV)`: the clicks from the site's front door.
- `## Driving it with npm run verify`: starts with `Preconditions:`; then one bullet per journey step, pairing the action, the exact command (or the step in the journey file) and the observable result.
- `## Gotchas`: timing, data and known open findings.

Change the journey file, its feature file and the table below in the same commit. `tests/unit/feature-map.test.ts` fails when a journey is missing from either, or when the page's section in `docs/feature-map.md` doesn't say how to run them.

## Journeys across features

Some features hand something to another: a username, a saved repertoire. A journey for that lives with the feature that receives it, and its journey file lists the other page in `visits`. The runner refuses to `open()` a page that isn't listed. Add the pair to `VISITED_BY` in `scripts/ci-gates.mjs` too, so a change to either feature runs the journey; `tests/scripts/ci-gates.test.ts` fails without it.

| From | To | Journey |
|---|---|---|
| Chesser Guesser's username | Blunder Watch | `blunder-watch/shared-username` |
| Opening Blitz's repertoires | Beyond the Book | `beyond-the-book/saved-repertoire` |

## Features

| Feature | Route | Journeys | Writes data |
|---|---|---|---|
| [Beyond the Book](beyond-the-book.md) | `/beyond-the-book` | `declined-game`, `saved-repertoire`, `unfinished-review` | scratch Redis (Opening Blitz's leaderboard, the practice log); games in browser storage |
| [Blunder Watch](blunder-watch.md) | `/blunder-watch` | `play-and-submit`, `over-midnight`, `failed-submit`, `shared-username`, `skip-username` | scratch Redis |
| [Book Club](book-club.md) | `/book-club` | `vote` | scratch Redis |
| [Camel Up Cup](camel-up-cup.md) | `/camel-up-cup` | `standings`, `enter-bot` | scratch Redis |
| [Chesser Guesser](chesser-guesser.md) | `/chesser-guesser` | `endless-guess`, `review`, `ranked-over-midnight`, `ranked-unavailable`, `ranked-day` | scratch Redis |
| [Collaborative Checkmate](collaborative-checkmate.md) | `/collaborative-checkmate` | `full-game`, `against-maia`, `lobby-rules` | scratch Redis |
| [Marginal Maia Mentor](marginal-maia-mentor.md) | `/marginal-maia-mentor` | `remembered-form` | scratch Redis |
| [Multiple Choice Chess](multiple-choice-chess.md) | `/multiple-choice-chess` | `join-from-lobby`, `play-and-resign`, `long-think`, `engine-download-drops`, `lost-refetch` | scratch Redis |
| [Opening Blitz](opening-blitz.md) | `/opening-blitz` | `starter-load`, `paste-and-drill`, `type-notation`, `lichess-replies`, `promotion`, `study`, `leaderboard-refresh`, `practice-sync`, `practice-backfill`, `upgrade-progress` | scratch Redis (leaderboard); repertoires in browser storage |
| [Pokémon fight](pokemon-fight.md) | `/pokemon-cup/fight` | `battle`, `custom-squad` | none |
| [Pizza Ratings](pizza-rating.md) | `/pizza-rating` | `check-your-town`, `map-layers` | none |
| [Runescape Rascals](runescape-rascals.md) | `/runescape-rascals` | `live`, `archive`, `offline` | scratch Redis |
| [Vampire Survivors](vampire-survivors.md) | `/vampire-survivors` | `high-scores`, `training` | scratch Redis |
