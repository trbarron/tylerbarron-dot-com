import { useState } from 'react';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import { PICKS, toggle } from '../lib/setup';
import type { Question } from '../lib/types';
import Sprite from './Sprite';

interface PickScreenProps {
  question: Question;
  foeName: string;
  onPick: (species: string[]) => void;
}

/** Team preview: both squads are known, and the person picks four in order. */
export default function PickScreen({ question, foeName, onPick }: PickScreenProps) {
  const [picks, setPicks] = useState<string[]>([]);
  return (
    <>
      <Panel title={`${foeName}’s squad`} dark padded>
        <ul className="m-0 grid list-none grid-cols-3 gap-0.5 border-2 border-black bg-black p-0 sm:grid-cols-6">
          {question.foe.map((mon) => (
            <li
              key={mon.species}
              className="flex flex-col items-center bg-white px-1 py-2 text-center text-xs font-bold"
            >
              <Sprite species={mon.species} className="w-16" />
              <span className="mt-1">{mon.species}</span>
              <span className="font-medium text-neutral-600">{mon.types.join(' / ')}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel
        title="Pick four"
        subtitle="The first one leads"
        aside={
          <span className="font-mono text-xs font-bold">
            {picks.length} / {PICKS}
          </span>
        }
        padded
      >
        <ul className="m-0 grid list-none grid-cols-2 gap-2.5 p-0 sm:grid-cols-3">
          {question.mine.map((mon) => {
            const place = picks.indexOf(mon.species);
            const chosen = place >= 0;
            return (
              <li key={mon.species}>
                <button
                  type="button"
                  aria-pressed={chosen}
                  disabled={!chosen && picks.length === PICKS}
                  onClick={() => setPicks((list) => toggle(list, mon.species, PICKS))}
                  className={`font-neo relative flex h-full w-full flex-col items-center border-2 border-black px-2 pt-7 pb-2.5 text-center tracking-normal text-black normal-case disabled:opacity-40 ${
                    chosen ? 'bg-neutral-200' : 'bg-white hover:bg-neutral-100'
                  }`}
                >
                  {chosen && (
                    <span className="absolute inset-x-0 top-0 bg-black py-0.5 text-center font-mono text-xs font-bold tracking-wider text-white uppercase">
                      {place === 0 ? 'Lead' : place + 1}
                    </span>
                  )}
                  <Sprite species={mon.species} className="w-16" />
                  <span className="mt-1 text-sm font-bold">{mon.species}</span>
                  <span className="text-xs font-medium text-neutral-600">{mon.types.join(' / ')}</span>
                  <span className="mt-1 text-xs font-medium text-neutral-600">
                    {mon.ability} · {mon.item}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        disabled={picks.length !== PICKS}
        onClick={() => onPick(picks)}
      >
        Battle
      </Button>
    </>
  );
}
