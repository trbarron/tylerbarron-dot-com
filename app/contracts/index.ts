/**
 * Every contract, in the order docs/api.md lists them. A new API route or shared data adds its
 * contract here; tests/unit/api-contract.test.ts fails until every `api/` route has one.
 */

import { blunderWatch } from './blunder-watch';
import { bookClub } from './book-club';
import { camelUpCup } from './camel-up-cup';
import { catTracker } from './cat-tracker';
import { chesserGuesser } from './chesser-guesser';
import { collaborativeCheckmate } from './collaborative-checkmate';
import type { FeatureContract } from './define';
import { marginalMaiaMentor } from './marginal-maia-mentor';
import { mediaProfile } from './media-profile';
import { multipleChoiceChess } from './multiple-choice-chess';
import { openingBlitz } from './opening-blitz';
import { pizzaRating } from './pizza-rating';
import { pokemonCup } from './pokemon-cup';
import { runescapeRascals } from './runescape-rascals';
import { vampireSurvivors } from './vampire-survivors';

export const features: readonly FeatureContract[] = [
  chesserGuesser,
  openingBlitz,
  blunderWatch,
  multipleChoiceChess,
  collaborativeCheckmate,
  marginalMaiaMentor,
  bookClub,
  vampireSurvivors,
  camelUpCup,
  pokemonCup,
  mediaProfile,
  runescapeRascals,
  pizzaRating,
  catTracker,
];
