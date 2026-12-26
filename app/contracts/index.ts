/**
 * Every contract, in the order docs/api.md lists them. A new API route or shared data adds its
 * contract here; tests/unit/apiContract.test.ts fails until every `api/` route has one.
 */

import { blunderWatch } from './blunderWatch';
import { bookClub } from './bookClub';
import { camelUpCup } from './camelUpCup';
import { catTracker } from './catTracker';
import { chesserGuesser } from './chesserGuesser';
import { collaborativeCheckmate } from './collaborativeCheckmate';
import type { FeatureContract } from './define';
import { maiaDrills } from './maiaDrills';
import { mediaProfile } from './mediaProfile';
import { multipleChoiceChess } from './multipleChoiceChess';
import { openingBlitz } from './openingBlitz';
import { pizzaRating } from './pizzaRating';
import { pokemonCup } from './pokemonCup';
import { runescapeRascals } from './runescapeRascals';
import { vampireSurvivors } from './vampireSurvivors';

export const features: readonly FeatureContract[] = [
  chesserGuesser,
  openingBlitz,
  blunderWatch,
  multipleChoiceChess,
  collaborativeCheckmate,
  maiaDrills,
  bookClub,
  vampireSurvivors,
  camelUpCup,
  pokemonCup,
  mediaProfile,
  runescapeRascals,
  pizzaRating,
  catTracker,
];
