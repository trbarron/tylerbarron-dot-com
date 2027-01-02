# Pizza Ratings

A map of where local pizza is strong, read from Domino's ratings, with a town search. Everything is static data. Journeys: `scripts/journeys/pizza-rating.mjs`.

## Sub-features

- **Check your town**: search by place or ZIP, mouse or keyboard, the score panel, the pin, a shareable link. `check-your-town` (Copy link not covered).
- **Visualization Mode** and **Minimum Pizza Score**; pointing at the map. `map-layers`.

## How to get to it (user POV)

`/projects` → **Pizza Ratings** (or `/pizza-rating`).

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); jsDelivr reachable for the state outlines (`--doctor` checks it). Run `npm run verify -- --journey pizza-rating`, or one journey with `/check-your-town` or `/map-layers`.

`check-your-town`:

- **new haven** → Connecticut's first, with its score from the data file.
- **↓ ↑ Enter** → the score, how many Domino's it rests on, a pin on the map, `?town=new-haven-ct`.
- **Open that link** → the same town.
- **06511** → "06511 · New Haven, CT" and its own link.
- **sitka** → "not enough data", and why.
- **0651**, **00000**, **zzzzz** → what is wrong with each.

`map-layers`:

- **Open** → nearly every scored area is drawn.
- **Minimum score 4** → only areas at 4 or more.
- **Point at one** → its score, shops and reviews.
- **Raw Reviews** → Domino's locations and the star scale; the filter is gone.
- **Pizza Scores** → the filter still reads 4.

## Gotchas

- Expected numbers are read from `public/images/pizza-rating/*.json`, so regenerating the data does not break the journeys unless New Haven leaves it.
- The map's marks have no names (there are thousands), so the journey counts circles. A few fall outside the projection and are not drawn.
