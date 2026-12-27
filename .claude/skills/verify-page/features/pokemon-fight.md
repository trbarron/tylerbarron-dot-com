# Pokémon fight

A person plays one Gen 3 battle against a house bot of the Pokémon Cup: bring six, pick four. It is practice for people who write bots, and never counts in the cup. The battle runs in the browser. Journeys: `scripts/journeys/pokemon-fight.mjs`.

## Sub-features

- **Setup**: **Opponent** (Easy, Medium, Hard), a starter squad. `battle`.
- **Custom squad**: any six species, with their default sets. `custom-squad`.
- **Pick four**: both squads are shown; the first pick leads. `battle`.
- **Battle**: the **Moves**, **Switch** and **Info** tabs, **Skip**, the result and **Rematch**. `battle`.
- **Leave**: back to setup. `custom-squad`.
- **Battle log**: not covered by a journey; `tests/unit/pokemonFight.test.ts` covers the log.

## How to get to it (user POV)

`/pokemon-cup` → **Fight a bot** (or `/pokemon-cup/fight`). The cup page is not linked from the home page yet.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`). Run `npm run verify -- --journey pokemon-fight`, or one journey with `/battle` or `/custom-squad`.

`battle`:

- **Setup**: Easy, Power, **Start** → **Pick four**.
- **Pick**: Lapras, Arcanine, Scyther, Hypno → Lapras is marked Lead and a fifth is disabled. **Battle**.
- **Turn 1** → "Lapras, go!", four moves, "What will Lapras do?".
- **Info** → four unknown moves, five Pokémon not seen.
- **Switch** → three Pokémon; Scyther comes in.
- **Play out** the first choice each time → a result heading and **Rematch**.
- **Rematch** → **Pick four** again.

`custom-squad`:

- **Custom**, six species → a seventh is disabled. **Start** → the six are offered.
- **Battle**, then **Leave** → setup.

## Gotchas

- Battles are random. Check what is true of every battle, not one result.
- A move that must continue, such as a recharge, has no choice, so the engine plays it without asking.
