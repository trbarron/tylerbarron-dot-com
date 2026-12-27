import type { Field, Fighter } from '../lib/field';
import { PICKS } from '../lib/setup';
import type { Mon } from '../lib/types';
import Sprite from './Sprite';

const STATUS: Record<string, string> = {
  slp: 'Asleep',
  par: 'Paralyzed',
  brn: 'Burned',
  psn: 'Poisoned',
  tox: 'Poisoned',
  frz: 'Frozen',
};
const STAT: Record<string, string> = {
  atk: 'Atk',
  def: 'Def',
  spa: 'SpA',
  spd: 'SpD',
  spe: 'Spe',
  accuracy: 'Acc',
  evasion: 'Eva',
};

function Plate({ fighter, types, left }: { fighter: Fighter | null; types: string[]; left: number }) {
  if (!fighter) return <div className="min-h-20" />;
  const tags = [
    ...(fighter.status ? [STATUS[fighter.status] ?? fighter.status] : []),
    ...(fighter.substitute ? ['Substitute'] : []),
    ...Object.entries(fighter.boosts)
      .filter(([, n]) => n)
      .map(([stat, n]) => `${STAT[stat]} ${n > 0 ? '+' : '−'}${Math.abs(n)}`),
  ];
  return (
    <div className="min-h-20 min-w-0 border-2 border-black bg-white p-2">
      <div className="flex items-baseline justify-between gap-2 text-sm font-bold">
        <span className="truncate">{fighter.species}</span>
        <span>{fighter.hp}%</span>
      </div>
      <svg
        viewBox="0 0 100 1"
        preserveAspectRatio="none"
        aria-hidden
        className="mt-1 h-3 w-full border-2 border-black bg-white"
      >
        <rect width={fighter.hp} height={1} className="fill-black" />
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-1 text-[0.6875rem] font-bold">
        <span className="font-medium text-neutral-600">{types.join(' / ')}</span>
        {tags.map((tag) => (
          <span key={tag} className="bg-black px-1 text-white">
            {tag}
          </span>
        ))}
      </div>
      <div className="mt-1 text-[0.6875rem] text-neutral-600">{left} left</div>
    </div>
  );
}

interface BattleFieldProps {
  field: Field;
  mine: Mon[];
  foe: Mon[];
}

export default function BattleField({ field, mine, foe }: BattleFieldProps) {
  const [me, them] = field.active;
  const typesOf = (list: Mon[], fighter: Fighter | null) =>
    list.find((mon) => mon.species === fighter?.species)?.types ?? [];
  const picture = (fighter: Fighter | null, flip: boolean) => (
    <div className="flex h-28 items-end justify-center sm:h-36">
      {fighter && fighter.hp > 0 && (
        <Sprite
          key={fighter.species}
          species={fighter.species}
          flip={flip}
          className={`h-full w-auto ${fighter.substitute ? 'opacity-50' : ''}`}
        />
      )}
    </div>
  );
  return (
    <div className="border-4 border-black bg-neutral-100 text-black">
      <div className="flex justify-between border-b-2 border-black bg-white px-3 py-1 text-xs font-bold uppercase">
        <span>{field.turn > 0 && `Turn ${field.turn}`}</span>
        <span>{field.weather}</span>
      </div>
      <div className="grid grid-cols-2 items-center gap-2 p-3">
        <Plate fighter={them} types={typesOf(foe, them)} left={PICKS - field.fainted[1].length} />
        {picture(them, false)}
        {picture(me, true)}
        <Plate fighter={me} types={typesOf(mine, me)} left={PICKS - field.fainted[0].length} />
      </div>
      <p
        aria-live="polite"
        className="m-0 flex min-h-14 items-center border-t-2 border-black bg-white px-3 py-2 text-base font-bold"
      >
        {field.message}
      </p>
    </div>
  );
}
