import { Loading } from '~/components/spinner';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import Button, { buttonClass } from '~/components/button';
import Dialog from '~/components/dialog';
import Notice from '~/components/notice';
import Panel from '~/components/panel';
import { useWindowEvent } from '~/hooks/use-window-event';
import { useFight, type FightSettings } from '../hooks/use-fight';
import { BOTS, INITIAL_DRAFT, type SetupDraft } from '../lib/setup';
import type { FightResult, MoveChoice, Question } from '../lib/types';
import BattleField from './battle-field';
import Controls from './controls';
import PickScreen from './pick-screen';
import SetupScreen from './setup-screen';

const outcome = ({ winner, capped }: FightResult, foeName: string) => {
  if (winner < 0) return 'Tie';
  return `${winner === 0 ? 'You win' : `${foeName} wins`}${capped ? ' at the turn limit' : ''}`;
};

/**
 * Brings the battle to the top of the screen when it starts, so the moves fit below it on a phone. It is at least
 * as tall as the screen, or the page would be too short to scroll that far before the moves appear.
 */
const showTop = (element: HTMLElement | null) => element?.scrollIntoView({ behavior: 'instant' });

const promptFor = ({ phase, mine }: Question) =>
  phase === 'switch' ? 'Choose the next Pokémon.' : `What will ${mine.find((mon) => mon.active)?.species} do?`;

function FightHeader({ subtitle }: { subtitle?: string }) {
  return (
    <header className="flex items-center justify-between gap-3 border-4 border-black bg-white px-4 py-3 sm:px-5 sm:py-4">
      <div className="min-w-0">
        <p className="m-0 truncate font-mono text-xs font-bold tracking-wider text-neutral-600 uppercase">
          {subtitle ?? 'Pokémon Cup 2k27'}
        </p>
        <h1 className="m-0 text-2xl leading-tight font-extrabold tracking-tight uppercase sm:text-3xl">Fight a bot</h1>
      </div>
      <Link to="/pokemon-cup" className={buttonClass({ size: 'sm', className: 'shrink-0' })}>
        ← Cup
      </Link>
    </header>
  );
}

function Narrow({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">{children}</div>;
}

export default function FightApp() {
  const { stage, question, field, result, fast, toggleFast, start, choose, skip, leave } = useFight();
  const [draft, setDraft] = useState<SetupDraft>(INITIAL_DRAFT);
  const [settings, setSettings] = useState<FightSettings | null>(null);
  const [leaving, setLeaving] = useState(false);
  const foeName = BOTS.find((b) => b.value === settings?.bot)?.name ?? '';

  const begin = (next: FightSettings) => {
    setLeaving(false);
    setSettings(next);
    start(next);
  };

  useWindowEvent(
    'keydown',
    (e) => {
      if (leaving || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === ' ' && stage === 'playing') {
        e.preventDefault();
        skip();
        return;
      }
      if (stage === 'choose' && question?.phase === 'move' && /^[1-4]$/.test(e.key)) {
        const moves = question.choices.filter((c): c is MoveChoice => c.type === 'move');
        const move = moves[Number(e.key) - 1];
        if (move) {
          e.preventDefault();
          choose(move.index);
        }
      }
    },
    { enabled: stage === 'choose' || stage === 'playing' },
  );

  if (stage === 'setup' || !settings)
    return (
      <Narrow>
        <FightHeader />
        <SetupScreen draft={draft} onChange={setDraft} onStart={begin} />
      </Narrow>
    );
  if (stage === 'failed')
    return (
      <Narrow>
        <FightHeader />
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
      </Narrow>
    );
  if (!question)
    return (
      <Narrow>
        <FightHeader />
        <Loading className="p-8" />
      </Narrow>
    );
  if (stage === 'pick')
    return (
      <Narrow>
        <FightHeader subtitle={`Pokémon Cup 2k27 · vs ${foeName}`} />
        <PickScreen question={question} foeName={foeName} onPick={choose} />
      </Narrow>
    );

  return (
    <div className="flex flex-col gap-4">
      <FightHeader subtitle={`Pokémon Cup 2k27 · vs ${foeName}`} />
      <div
        ref={showTop}
        className="grid min-h-dvh scroll-mt-4 content-start items-start gap-4 lg:grid-cols-[26rem_1fr]"
      >
        <div className="mx-auto w-full max-w-[26rem] space-y-3">
          <div className="pf-screen">
            <BattleField
              field={field}
              mine={question.mine}
              prompt={stage === 'choose' ? promptFor(question) : null}
              instant={stage === 'over'}
              onAdvance={stage === 'playing' ? skip : undefined}
            />
            {stage !== 'over' && question.phase !== 'teampreview' && (
              <Controls
                question={question}
                weather={field.weather}
                fainted={field.fainted[1]}
                activeSpecies={field.active[0]?.species ?? null}
                disabled={stage !== 'choose'}
                onChoose={choose}
              />
            )}
          </div>
          {stage === 'over' && result ? (
            <section className="border-4 border-black bg-white text-black">
              <div className="border-b-4 border-black bg-black px-4 py-2 text-center font-mono text-xs font-bold tracking-widest text-white uppercase">
                Result
              </div>
              <div className="p-4 text-center">
                <h2 className="font-neo m-0 mb-4 p-0 text-2xl font-extrabold tracking-tight uppercase">
                  {outcome(result, foeName)}
                </h2>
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
            </section>
          ) : (
            <div className="flex justify-between gap-2">
              <Button size="sm" variant="danger" onClick={() => setLeaving(true)}>
                Leave
              </Button>
              <div className="flex gap-2">
                <Button size="sm" variant={fast ? 'primary' : 'secondary'} aria-pressed={fast} onClick={toggleFast}>
                  Fast
                </Button>
                <Button size="sm" disabled={stage !== 'playing'} onClick={skip}>
                  Skip
                </Button>
              </div>
            </div>
          )}
        </div>
        <Panel title="Battle log" dark className="flex min-w-0 flex-col lg:self-stretch">
          <ol className="m-0 max-h-72 flex-1 list-none space-y-1 overflow-y-auto p-3 text-sm leading-snug lg:max-h-[34rem]">
            {[...field.log].reverse().map((line, i) => (
              <li
                key={field.log.length - i}
                className={
                  line.heading
                    ? 'mt-2.5 border-t-2 border-neutral-200 pt-2 text-xs font-extrabold tracking-wider text-black uppercase first:mt-0 first:border-t-0 first:pt-0'
                    : 'text-neutral-800'
                }
              >
                {line.text}
              </li>
            ))}
          </ol>
        </Panel>
      </div>
      <Dialog open={leaving} onClose={() => setLeaving(false)} title="Leave this battle?" size="sm">
        <div className="grid grid-cols-2 gap-3 p-4">
          <Button onClick={() => setLeaving(false)}>Cancel</Button>
          <Button
            variant="danger"
            onClick={() => {
              setLeaving(false);
              leave();
            }}
          >
            Leave
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
