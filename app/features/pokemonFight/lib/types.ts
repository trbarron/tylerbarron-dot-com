// What the cup's engine gives the page. The engine is lib/cupEngine.client.js, built from
// src/fight.js in the pokemon-cup-2k27 repository.

export type BotId = 'maxdamage' | 'heuristic' | 'search';

/** A Pokémon as its opponent sees it. */
export interface Mon {
  species: string;
  types: string[];
  fainted: boolean;
  status: string | null;
  active: boolean;
  hpPct: number;
}
export interface OwnMon extends Mon {
  hp: number;
  maxhp: number;
  item: string;
  ability: string;
}
export interface FoeMon extends Mon {
  /** The names of the moves it has used. */
  moves: string[];
  /** True once seen, false once all four picks are known, null while unknown. */
  brought: boolean | null;
}

export interface MoveChoice {
  type: 'move';
  index: number;
  id: string;
  name: string;
  element: string;
  power: number;
  /** Null for a move that cannot miss. */
  accuracy: number | null;
  about: string;
  pp: number | null;
  /** The type multiplier against the opposing Pokémon, for moves that do damage. */
  effect: number | null;
}
export interface SwitchChoice {
  type: 'switch';
  index: number;
  species: string;
}

/** One thing that happened, in order. `k` is the kind, `s` the side (0 is the person), `x` the text. */
export interface Step {
  k: 'turn' | 'in' | 'move' | 'hp' | 'status' | 'boost' | 'faint' | 'say' | 'weather';
  s?: 0 | 1;
  x?: string;
  /** turn */
  n?: number;
  /** in */
  p?: string;
  /** in, hp */
  hp?: number;
  /** in, hp, status */
  st?: string;
  /** boost */
  b?: Record<string, number>;
  /** weather */
  w?: string;
  /** say: a substitute appears (1) or fades (0) */
  sub?: 0 | 1;
}

export interface Question {
  phase: 'teampreview' | 'move' | 'switch';
  turn: number;
  mine: OwnMon[];
  foe: FoeMon[];
  choices: (MoveChoice | SwitchChoice)[];
  steps: Step[];
}
export interface FightResult {
  /** 0 is the person, 1 the bot, -1 a tie. */
  winner: -1 | 0 | 1;
  turns: number;
  capped: boolean;
  left: [number, number];
  steps: Step[];
}

/** An index from question.choices, or the four species picked at team preview, lead first. */
export type Answer = number | string[];

export interface CupEngine {
  SPECIES: string[];
  TEAMS: Record<string, string[]>;
  BOTS: Record<BotId, unknown>;
  fight(options: {
    squad: string[];
    bot: BotId;
    botSquad: string[];
    seed: string;
    ask: (question: Question) => Promise<Answer>;
  }): Promise<FightResult>;
}
