import type { Step } from './types';

// What the battle screen shows, built up one step at a time so a turn can be played back.

export interface Fighter {
  species: string;
  hp: number;
  status: string;
  boosts: Record<string, number>;
  substitute: boolean;
  /** Fainted, and not on the field any more. */
  gone: boolean;
}
/** What a Pokémon does right now. `id` is new for each one, so the same act can play twice. */
export interface Act {
  id: number;
  side: 0 | 1;
  kind: 'enter' | 'attack' | 'hit' | 'faint';
}
export interface LogLine {
  text: string;
  heading?: boolean;
}
export interface Field {
  turn: number;
  weather: string;
  message: string;
  /** New for each message, so the same words can be typed out twice. */
  messageId: number;
  active: [Fighter | null, Fighter | null];
  fainted: [string[], string[]];
  act: Act | null;
  /** Shown over the Pokémon that was hit, until the next move or until it faints. */
  callouts: { side: 0 | 1; text: string }[];
  log: LogLine[];
}

export const EMPTY_FIELD: Field = {
  turn: 0,
  weather: '',
  message: '',
  messageId: 0,
  active: [null, null],
  fainted: [[], []],
  act: null,
  callouts: [],
  log: [],
};

/** What happened to a hit. These show over the target while its HP drops, so they add no time. */
const CALLOUTS: Record<string, string> = {
  "It's super effective!": 'Super effective!',
  "It's not very effective.": 'Not very effective',
  'A critical hit!': 'Critical hit!',
};
export const calloutOf = (step: Step) => (step.k === 'say' && step.x ? CALLOUTS[step.x] : undefined);

/** How long each kind of step stays on screen, in ms. */
const STEP_MS: Record<Step['k'], number> = {
  turn: 0,
  in: 450,
  move: 400,
  hp: 400,
  status: 450,
  boost: 400,
  faint: 550,
  say: 450,
  weather: 450,
};
export const stepMs = (step: Step) => (calloutOf(step) ? 0 : STEP_MS[step.k]);

const WEATHER: Record<string, string> = {
  RainDance: 'Rain',
  SunnyDay: 'Sun',
  Sandstorm: 'Sandstorm',
  Hail: 'Hail',
};
const clamp = (n: number) => Math.max(-6, Math.min(6, n));

function nextFighter(fighter: Fighter | null, step: Step): Fighter | null {
  if (step.k === 'in')
    return { species: step.p!, hp: step.hp!, status: step.st ?? '', boosts: {}, substitute: false, gone: false };
  if (!fighter) return null;
  switch (step.k) {
    case 'hp':
      return { ...fighter, hp: step.hp!, status: step.hp ? (step.st ?? '') : fighter.status };
    case 'status':
      return { ...fighter, status: step.st ?? '' };
    case 'boost': {
      const boosts = { ...fighter.boosts };
      for (const [stat, n] of Object.entries(step.b ?? {})) boosts[stat] = clamp((boosts[stat] ?? 0) + n);
      return { ...fighter, boosts };
    }
    case 'faint':
      return { ...fighter, hp: 0, gone: true };
    default:
      return step.sub === undefined ? fighter : { ...fighter, substitute: step.sub === 1 };
  }
}

const setSide = <T>(pair: [T, T], side: 0 | 1, value: T): [T, T] => (side ? [pair[0], value] : [value, pair[1]]);

function actOf(before: Fighter | null, step: Step): Act['kind'] | null {
  if (step.k === 'in') return 'enter';
  if (step.k === 'move') return 'attack';
  if (step.k === 'faint') return 'faint';
  return step.k === 'hp' && before && step.hp! < before.hp ? 'hit' : null;
}

export function applyStep(field: Field, step: Step): Field {
  if (step.k === 'turn')
    return { ...field, callouts: [], turn: step.n!, log: [...field.log, { text: `Turn ${step.n}`, heading: true }] };
  const callout = calloutOf(step);
  if (callout)
    return {
      ...field,
      callouts: [...field.callouts, { side: step.s!, text: callout }],
      log: [...field.log, { text: step.x! }],
    };
  const next: Field = { ...field };
  if (step.x) Object.assign(next, { message: step.x, messageId: field.messageId + 1 });
  if (step.k === 'move' || step.k === 'in' || step.k === 'faint') next.callouts = [];
  if (step.k === 'weather') next.weather = WEATHER[step.w ?? ''] ?? '';
  let text = step.x;
  if (step.s !== undefined) {
    const before = field.active[step.s];
    const kind = actOf(before, step);
    if (kind) next.act = { id: (field.act?.id ?? 0) + 1, side: step.s, kind };
    next.active = setSide(field.active, step.s, nextFighter(before, step));
    if (step.k === 'faint' && before)
      next.fainted = setSide(field.fainted, step.s, [...field.fainted[step.s], before.species]);
    if (step.k === 'hp' && before) {
      const change = step.hp! - before.hp;
      const amount = change && `${before.species} ${change < 0 ? 'lost' : 'gained'} ${Math.abs(change)}% HP.`;
      text = [step.x, amount].filter(Boolean).join(' ');
    }
  }
  if (text) next.log = [...field.log, { text }];
  return next;
}
