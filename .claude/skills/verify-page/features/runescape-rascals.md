# Runescape Rascals

A live dashboard of four AI characters playing together. The party's orchestrator, on another machine, publishes to Redis; the page asks for news every 15 seconds and shows the saved archive when nobody is publishing. Journeys: `scripts/journeys/runescape-rascals.mjs`.

## Sub-features

- **Live** badge, the four characters, **Mission**. `live`.
- **Character viewer** (turns with the arrow keys or a drag) and **View screen**. `live` (dragging not covered).
- **Decision log** filters and **Show more**; **Message board** **Show all**. `live`.
- **Updates without a reload**. `live`.
- **Archive**: **Last seen**, the date, **Last known locations**. `archive`.
- **Offline** notice. `offline`.
- **Total level over time**, **Achievements**, the map and the stats at the bottom: drawn in the screenshots, not checked.

## How to get to it (user POV)

`/projects` → **Experiments** → **Runescape Rascals** (or `/runescape-rascals`).

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); `redis-server` installed. Run `npm run verify -- --journey runescape-rascals`, or one journey with `/live`, `/archive` or `/offline`.

`live` publishes a small party the way the orchestrator does (a fast lane and gzipped sections):

- **Open** → **Live**, four characters fishing, the mission with its open milestone; the finished one is folded away.
- **View Wren's character**, → and ← → view 2 of 8, then back past 1 to view 8.
- **Close**, **View Mike's screen** → his picture.
- **Decision log** → ten of twelve, newest first; **Show more (2)** → twelve; **Trish** → her three.
- **Show all 6** → the sixth post.
- **Wren starts mining** in Redis → the page says so within 40 seconds; the others are unchanged.

`archive` saves only the archive key → last seen, its date, last known locations. `offline` saves nothing → **The party is offline**.

## Gotchas

- The server keeps each slow section for 30 to 150 seconds, so a journey can only change the fast lane (positions, actions) and see it on the page.
- The snapshot API answers with a 10-second browser cache, on top of the 15-second poll.
- Pictures come from the live bucket. The journey answers those requests with a bundled portrait.
