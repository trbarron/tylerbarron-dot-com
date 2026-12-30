# Camel Up Cup

A tournament of Python bots: the standings, who beats whom, and a form to enter one. Entries wait in Redis; the site never runs them. Journeys: `scripts/journeys/camel-up-cup.mjs`.

## Sub-features

- **Champion**, **Standings** with sortable columns, **Head to head**. `standings`.
- **Enter your bot**: the name rule, the confirmation, the waiting entry. `enter-bot`.
- **Refused files** (a banned import, too large) and the full waiting list: not covered here; `tests/` covers the API.

## How to get to it (user POV)

`/projects` → **Camel Up Cup** (or `/camel-up-cup`).

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); `redis-server` installed. Run `npm run verify -- --journey camel-up-cup`, or one journey with `/standings` or `/enter-bot`.

`standings`, on a made-up board of four bots:

- **Open** → TopCamel leads on Elo and holds the trophy.
- **Win %** → BetEarly first, but the medals stay with Elo.
- **Win %** again → worst first.
- **Uploaded** → the one bot with a date first.
- **Head to head** → 62 one way, 38 the other.

`enter-bot`:

- **2fast** as the name → the browser refuses it; nothing is stored.
- **FastCamel** → "FastCamel is entered.", a **pending calculation** row, an empty form.
- **Queue** → `camelup:pending` holds the code as uploaded.
- **Reload** → still waiting, in the last row.

## Gotchas

- The real board is uploaded to the CDN by another repository. The journey's `files` stand in for it on the dev server. Never put a sample under `public/images/camel-up/`: a deploy would overwrite the live board.
- The runner removes the notification settings, so a test entry never sends an email.
