import { useState } from 'react';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import Segmented from '~/features/openingBlitz/components/Segmented';
import { POOL } from '~/utils/pokemonCup/pool';
import type { FightSettings } from '../hooks/useFight';
import { BOTS, SQUAD_SIZE, SQUADS, toggle } from '../lib/setup';
import type { BotId } from '../lib/types';
import Sprite from './Sprite';

const CUSTOM = 'Custom';
const SQUAD_NAMES = [...Object.keys(SQUADS), CUSTOM];

export default function SetupScreen({ onStart }: { onStart: (settings: FightSettings) => void }) {
  const [bot, setBot] = useState<BotId>('heuristic');
  const [name, setName] = useState('Kanto');
  const [custom, setCustom] = useState<string[]>([]);
  const squad = name === CUSTOM ? custom : SQUADS[name];

  return (
    <>
      <Panel
        title="Opponent"
        aside={<span className="font-mono text-xs font-bold">{BOTS.find((b) => b.value === bot)!.name}</span>}
        padded
      >
        <Segmented label="Opponent" options={BOTS} value={bot} onChange={setBot} />
      </Panel>
      <Panel
        title="Your squad"
        aside={
          <span className="font-mono text-xs font-bold">
            {squad.length} / {SQUAD_SIZE}
          </span>
        }
        padded
      >
        {/* Not <Segmented>: five names do not fit across a phone, so they take two rows there. */}
        <div
          role="radiogroup"
          aria-label="Your squad"
          className="grid grid-cols-6 gap-0.5 border-4 border-black bg-black sm:grid-cols-5"
        >
          {SQUAD_NAMES.map((option, i) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={option === name}
              onClick={() => setName(option)}
              className={`font-neo min-h-11 border-0 px-1 py-2 text-sm font-bold tracking-wide uppercase sm:col-span-1 ${
                i < 3 ? 'col-span-2' : 'col-span-3'
              } ${option === name ? 'bg-black text-white' : 'bg-white text-black hover:bg-neutral-200'}`}
            >
              {option}
            </button>
          ))}
        </div>
        {name === CUSTOM ? (
          <ul className="mt-4 grid list-none grid-cols-4 gap-1.5 p-0 sm:grid-cols-8">
            {POOL.map((species) => {
              const chosen = custom.includes(species);
              return (
                <li key={species}>
                  <button
                    type="button"
                    aria-pressed={chosen}
                    disabled={!chosen && custom.length === SQUAD_SIZE}
                    onClick={() => setCustom((list) => toggle(list, species, SQUAD_SIZE))}
                    className={`font-neo flex w-full flex-col items-center border-2 p-1 text-[0.6875rem] font-bold tracking-normal text-black normal-case disabled:opacity-40 ${
                      chosen
                        ? 'border-black bg-neutral-200'
                        : 'border-neutral-200 bg-white hover:border-black hover:bg-neutral-100'
                    }`}
                  >
                    <Sprite species={species} />
                    <span className="w-full truncate text-center">{species}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="mt-4 grid list-none grid-cols-3 gap-0.5 border-2 border-black bg-black p-0 sm:grid-cols-6">
            {squad.map((species) => (
              <li
                key={species}
                className="flex flex-col items-center bg-white px-1 py-2.5 text-center text-xs font-bold"
              >
                <Sprite species={species} className="w-16" />
                <span className="mt-1">{species}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        disabled={squad.length !== SQUAD_SIZE}
        onClick={() => onStart({ bot, squad })}
      >
        Start
      </Button>
    </>
  );
}
