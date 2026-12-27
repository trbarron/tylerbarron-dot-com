import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import Button, { buttonClass } from '~/components/Button';
import Notice from '~/components/Notice';
import Panel from '~/components/Panel';
import { useFight, type FightSettings } from '../hooks/useFight';
import { BOTS } from '../lib/setup';
import type { FightResult, Question } from '../lib/types';
import BattleField from './BattleField';
import Controls from './Controls';
import PickScreen from './PickScreen';
import SetupScreen from './SetupScreen';

function Outcome({ result: { winner, left, capped }, foeName }: { result: FightResult; foeName: string }) {
  return (
    <h2 className="font-neo m-0 mb-3 p-0 text-xl font-extrabold uppercase">
      {winner < 0 ? 'Tie' : winner === 0 ? 'You win ' : `${foeName} wins `}
      {winner >= 0 && (
        <span className="whitespace-nowrap">
          {Math.max(...left)}–{Math.min(...left)}
        </span>
      )}
      {capped && ' at the turn limit'}
    </h2>
  );
}

/**
 * Brings the battle to the top of the screen when it starts, so the moves fit below it on a phone. It is at least
 * as tall as the screen, or the page would be too short to scroll that far before the moves appear.
 */
const showTop = (element: HTMLElement | null) => element?.scrollIntoView({ behavior: 'instant' });

const promptFor = ({ phase, mine }: Question) =>
  phase === 'switch' ? 'Choose the next Pokémon.' : `What will ${mine.find((mon) => mon.active)?.species} do?`;

function Narrow({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">{children}</div>;
}

export default function FightApp() {
  const { stage, question, field, result, start, choose, skip, leave } = useFight();
  const [settings, setSettings] = useState<FightSettings | null>(null);
  const foeName = BOTS.find((b) => b.value === settings?.bot)?.name ?? '';

  const begin = (next: FightSettings) => {
    setSettings(next);
    start(next);
  };

  if (stage === 'setup' || !settings)
    return (
      <Narrow>
        <SetupScreen onStart={begin} />
      </Narrow>
    );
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
  if (stage === 'pick')
    return (
      <Narrow>
        <PickScreen question={question} foeName={foeName} onPick={choose} />
      </Narrow>
    );

  return (
    <div ref={showTop} className="grid min-h-dvh scroll-mt-4 content-start items-start gap-4 lg:grid-cols-[26rem_1fr]">
      <div className="mx-auto w-full max-w-[26rem] space-y-3">
        <div className="pf-screen">
          <BattleField field={field} mine={question.mine} prompt={stage === 'choose' ? promptFor(question) : null} />
          {stage !== 'over' && question.phase !== 'teampreview' && (
            <Controls
              question={question}
              weather={field.weather}
              fainted={field.fainted[1]}
              disabled={stage !== 'choose'}
              onChoose={choose}
            />
          )}
        </div>
        {stage === 'over' && result ? (
          <div className="border-4 border-black bg-white p-4 text-center text-black">
            <Outcome result={result} foeName={foeName} />
            <div className="grid gap-2">
              <Button variant="primary" onClick={() => begin(settings)}>
                Rematch
              </Button>
              <Button onClick={leave}>Change squad</Button>
              <Link to="/pokemon-cup" className={buttonClass({ size: 'sm' })}>
                Write a bot for the cup
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex justify-between gap-2">
            <Button size="sm" variant="danger" onClick={leave}>
              Leave
            </Button>
            <Button size="sm" disabled={stage !== 'playing'} onClick={skip}>
              Skip
            </Button>
          </div>
        )}
      </div>
      <Panel title="Battle log" className="min-w-0">
        <ol className="m-0 max-h-72 list-none space-y-0.5 overflow-y-auto p-3 text-sm lg:max-h-[34rem]">
          {[...field.log].reverse().map((line, i) => (
            <li key={field.log.length - i} className={line.heading ? 'font-extrabold uppercase' : ''}>
              {line.text}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
