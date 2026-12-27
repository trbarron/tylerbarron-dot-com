import { useState } from 'react';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import Segmented from '~/features/openingBlitz/components/Segmented';
import { POOL } from '~/utils/pokemonCup/pool';
import type { FightSettings } from '../hooks/useFight';
import {
  BOTS,
  CUSTOM_SQUAD,
  filterSpecies,
  sampleSpecies,
  SQUAD_SIZE,
  SQUADS,
  toggle,
  type SetupDraft,
} from '../lib/setup';
import Sprite from './Sprite';

const SQUAD_NAMES = [...Object.keys(SQUADS), CUSTOM_SQUAD];
const SLOTS = Array.from({ length: SQUAD_SIZE }, (_, i) => i);

interface SetupScreenProps {
  draft: SetupDraft;
  onChange: (draft: SetupDraft) => void;
  onStart: (settings: FightSettings) => void;
}

export default function SetupScreen({ draft, onChange, onStart }: SetupScreenProps) {
  const [query, setQuery] = useState('');
  const { bot, squadName, custom } = draft;
  const squad = squadName === CUSTOM_SQUAD ? custom : SQUADS[squadName];
  const visible = squadName === CUSTOM_SQUAD ? filterSpecies(POOL, query) : [];

  const update = (patch: Partial<SetupDraft>) => onChange({ ...draft, ...patch });

  return (
    <>
      <Panel
        title="Opponent"
        aside={<span className="font-mono text-xs font-bold">{BOTS.find((b) => b.value === bot)!.name}</span>}
        padded
      >
        <Segmented label="Opponent" options={BOTS} value={bot} onChange={(next) => update({ bot: next })} />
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
              aria-checked={option === squadName}
              onClick={() => update({ squadName: option })}
              className={`font-neo min-h-11 border-0 px-1 py-2 text-sm font-bold tracking-wide uppercase sm:col-span-1 ${
                i < 3 ? 'col-span-2' : 'col-span-3'
              } ${option === squadName ? 'bg-black text-white' : 'bg-white text-black hover:bg-neutral-200'}`}
            >
              {option}
            </button>
          ))}
        </div>
        {squadName === CUSTOM_SQUAD ? (
          <div className="mt-4 flex flex-col gap-4">
            <ul className="m-0 grid list-none grid-cols-3 gap-0.5 border-2 border-black bg-black p-0 sm:grid-cols-6">
              {SLOTS.map((slot) => {
                const species = custom[slot];
                return (
                  <li key={slot} className="bg-white">
                    {species ? (
                      <button
                        type="button"
                        aria-label={`Remove ${species}`}
                        onClick={() => update({ custom: toggle(custom, species, SQUAD_SIZE) })}
                        className="font-neo flex h-full w-full flex-col items-center border-0 bg-white px-1 py-2 text-center text-xs font-bold tracking-normal text-black normal-case hover:bg-neutral-200"
                      >
                        <Sprite species={species} className="w-12" />
                        <span className="mt-0.5 w-full truncate">{species}</span>
                      </button>
                    ) : (
                      <div className="flex h-full min-h-[80px] items-center justify-center bg-neutral-100 font-mono text-xs text-neutral-500">
                        {slot + 1}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap items-stretch gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                aria-label="Filter species"
                className="min-w-0 flex-1 text-sm"
              />
              <Button size="sm" onClick={() => update({ custom: sampleSpecies(POOL, SQUAD_SIZE) })}>
                Random
              </Button>
              <Button size="sm" disabled={custom.length === 0} onClick={() => update({ custom: [] })}>
                Clear
              </Button>
            </div>

            {visible.length === 0 ? (
              <p className="m-0 py-4 text-center text-sm text-neutral-600">No matching Pokémon.</p>
            ) : (
              <ul className="m-0 grid list-none grid-cols-4 gap-1.5 p-0 sm:grid-cols-8">
                {visible.map((species) => {
                  const chosen = custom.includes(species);
                  return (
                    <li key={species}>
                      <button
                        type="button"
                        aria-pressed={chosen}
                        disabled={!chosen && custom.length === SQUAD_SIZE}
                        onClick={() => update({ custom: toggle(custom, species, SQUAD_SIZE) })}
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
            )}
          </div>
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
