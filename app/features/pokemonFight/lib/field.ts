import type { Step } from './types';

// What the battle screen shows, built up one step at a time so a turn can be played back.

export interface Fighter {
  species: string;
  hp: number;
  status: string;
  boosts: Record<string, number>;
  substitute: boolean;
}
export interface LogLine {
  text: string;
  heading?: boolean;
}
export interface Field {
  turn: number;
  weather: string;
  message: string;
  active: [Fighter | null, Fighter | null];
  fainted: [string[], string[]];
  log: LogLine[];
}

export const EMPTY_FIELD: Field = {
  turn: 0,
  weather: '',
  message: '',
  active: [null, null],
  fainted: [[], []],
  log: [],
};

/** How long each kind of step stays on screen, in ms. */
export const STEP_MS: Record<Step['k'], number> = {
  turn: 0,
  in: 900,
  move: 800,
  hp: 650,
  status: 800,
  boost: 700,
  faint: 1000,
  say: 700,
  weather: 800,
};

const WEATHER: Record<string, string> = {
  RainDance: 'Rain',
  SunnyDay: 'Sun',
  Sandstorm: 'Sandstorm',
  Hail: 'Hail',
};
const clamp = (n: number) => Math.max(-6, Math.min(6, n));

function nextFighter(fighter: Fighter | null, step: Step): Fighter | null {
  if (step.k === 'in') return { species: step.p!, hp: step.hp!, status: step.st ?? '', boosts: {}, substitute: false };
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
      return { ...fighter, hp: 0 };
    default:
      return step.sub === undefined ? fighter : { ...fighter, substitute: step.sub === 1 };
  }
}

const setSide = <T>(pair: [T, T], side: 0 | 1, value: T): [T, T] => (side ? [pair[0], value] : [value, pair[1]]);

export function applyStep(field: Field, step: Step): Field {
  if (step.k === 'turn')
    return { ...field, turn: step.n!, log: [...field.log, { text: `Turn ${step.n}`, heading: true }] };
  const next: Field = { ...field, message: step.x ?? field.message };
  if (step.k === 'weather') next.weather = WEATHER[step.w ?? ''] ?? '';
  let text = step.x;
  if (step.s !== undefined) {
    const before = field.active[step.s];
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
