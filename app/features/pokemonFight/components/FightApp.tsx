import { useState } from 'react';
import { Link } from 'react-router';
import Button, { buttonClass } from '~/components/Button';
import Notice from '~/components/Notice';
import Panel from '~/components/Panel';
import { useFight, type FightSettings } from '../hooks/useFight';
import { BOTS } from '../lib/setup';
import type { FightResult, FoeMon } from '../lib/types';
import BattleField from './BattleField';
import Controls from './Controls';
import PickScreen from './PickScreen';
import SetupScreen from './SetupScreen';

const outcome = ({ winner, left, capped }: FightResult, foeName: string) => {
  if (winner < 0) return 'Tie';
  const score = `${Math.max(...left)}–${Math.min(...left)}`;
  return `${winner === 0 ? 'You win' : `${foeName} wins`} ${score}${capped ? ' at the turn limit' : ''}`;
};

/** Brings the battle into view when it starts: on a phone the header would push the moves off the screen. */
const showTop = (element: HTMLElement | null) => element?.scrollIntoView();

/** What the battle has shown of the other squad. */
function Seen({ foe, fainted }: { foe: FoeMon[]; fainted: string[] }) {
  return (
    <ul className="m-0 list-none space-y-1 p-3 text-sm">
      {foe.map((mon) => (
        <li
          key={mon.species}
          className={fainted.includes(mon.species) || mon.brought === false ? 'text-neutral-500' : ''}
        >
          <strong>{mon.species}</strong>{' '}
          {mon.brought === false
            ? 'Not picked'
            : fainted.includes(mon.species)
              ? 'Fainted'
              : mon.brought
                ? `${mon.hpPct}%${mon.moves.length ? ` · ${mon.moves.join(', ')}` : ''}`
                : 'Not seen'}
        </li>
      ))}
    </ul>
  );
}

export default function FightApp() {
  const { stage, question, field, result, start, choose, skip, leave } = useFight();
  const [settings, setSettings] = useState<FightSettings | null>(null);
  const foeName = BOTS.find((b) => b.value === settings?.bot)?.name ?? '';

  const begin = (next: FightSettings) => {
    setSettings(next);
    start(next);
  };

  if (stage === 'setup' || !settings) return <SetupScreen onStart={begin} />;
  if (stage === 'failed')
    return (
      <Notice
        title="The battle did not load"
        action={
          <Button size="sm" onClick={() => begin(settings)}>
            Try again
          </Button>
        }
      >
        Check your connection.
      </Notice>
    );
  if (!question) return <Notice tone="info">Loading…</Notice>;
  if (stage === 'pick') return <PickScreen question={question} foeName={foeName} onPick={choose} />;

  return (
    <>
      <div ref={showTop} className="scroll-mt-4">
        <BattleField field={field} mine={question.mine} foe={question.foe} />
      </div>
      {stage === 'over' && result ? (
        <div className="space-y-3 border-4 border-black bg-white p-4 text-center text-black">
          <h2 className="font-neo m-0 mb-3 p-0 text-2xl font-extrabold uppercase">{outcome(result, foeName)}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="primary" onClick={() => begin(settings)}>
              Rematch
            </Button>
            <Button onClick={leave}>Change squad</Button>
          </div>
          <Link to="/pokemon-cup" className={buttonClass({ size: 'sm', className: 'w-full' })}>
            Write a bot for the cup
          </Link>
        </div>
      ) : (
        <>
          {question.phase !== 'teampreview' && (
            <Controls question={question} disabled={stage !== 'choose'} onChoose={choose} />
          )}
          <div className="flex justify-between gap-2">
            <Button size="sm" variant="danger" onClick={leave}>
              Leave
            </Button>
            <Button size="sm" disabled={stage !== 'playing'} onClick={skip}>
              Skip
            </Button>
          </div>
        </>
      )}
      <Panel title={`${foeName}’s squad`}>
        <Seen foe={question.foe} fainted={field.fainted[1]} />
      </Panel>
      <Panel title="Battle log">
        <ol className="m-0 max-h-72 list-none space-y-0.5 overflow-y-auto p-3 text-sm">
          {[...field.log].reverse().map((line, i) => (
            <li key={field.log.length - i} className={line.heading ? 'font-extrabold uppercase' : ''}>
              {line.text}
            </li>
          ))}
        </ol>
      </Panel>
    </>
  );
}
