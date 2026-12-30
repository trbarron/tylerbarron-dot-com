# Vampire Survivors Bot Lab

High scores of bots and humans in the browser demo, and the results of the finished training run. Journeys: `scripts/journeys/vampire-survivors.mjs`.

## Sub-features

- **High scores**: the chart, its readout and the **Runs** table; recorded runs. `high-scores`.
- **RL training** (`/vampire-survivors/rl`): the **Checkpoint** slider and the **Versions** table. `training`.
- **Bot run** video: not covered (YouTube).

## How to get to it (user POV)

`/projects` → **Experiments** → **Vampire Survivors Bot Lab** (or `/vampire-survivors`). **RL training** is in its header.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); `redis-server` installed. Run `npm run verify -- --journey vampire-survivors`, or one journey with `/high-scores` or `/training`.

`high-scores`:

- **Runs** → the curated runs, longest first.
- **A recorded run of 29:59** (posted as the recorder does) → first in the table, and read out under the chart.
- **A worse run** by the same player → nothing changes.
- **Tap planner-route's point** → its run is read out.

`training`:

- **RL training** → the slider starts on the checkpoint with the highest mean.
- **Home**, **End** → the first and last checkpoints.
- **Versions** → one row each.

## Gotchas

- Expected values for `training` are read from `training.json`.
- Points on the chart overlap. planner-route's stands alone, so a tap can only mean that one.
