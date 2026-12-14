import { useId, useState } from 'react';
import Button from '~/components/Button';
import { TextField } from '~/components/Field';
import Panel from '~/components/Panel';
import Segmented from '~/features/openingBlitz/components/Segmented';
import { useBookRepertoires } from '~/hooks/useBookRepertoires';
import { useStoredValue } from '~/hooks/useStoredValue';
import { GAMES_KEY, MOVES, SCENARIOS, parseGames, resultText, type Scenario } from '~/utils/beyondTheBook/game';
import { buildIndex, pathTo } from '~/features/openingBlitz/lib/scheduler';
import { lineEnd } from '~/utils/beyondTheBook/game';
import { ELO_MAX, ELO_MIN, type Repertoire } from '~/features/openingBlitz/lib/types';

export interface StartOptions {
  scenario: Scenario;
  elo: number;
  plan: string;
  scripted: boolean;
}

const LABEL = 'font-neo mb-1 block text-xs font-bold tracking-wide uppercase';

/** A random place where one of the repertoire's lines ends. */
function randomLineEnd(rep: Repertoire): Scenario | null {
  const index = buildIndex(rep, null);
  const ends = [...index.allowed].filter((k) => !rep.nodes[k].edges.length);
  const key = ends[Math.floor(Math.random() * ends.length)];
  if (!key) return null;
  return lineEnd(
    `rep:${rep.id}`,
    rep.name,
    rep.side,
    rep.nodes[rep.rootKey].fen,
    pathTo(index, key).map((s) => s.san),
  );
}

export default function GameSetup({ onStart }: { onStart: (o: StartOptions) => void }) {
  const reps = useBookRepertoires();
  const games = parseGames(useStoredValue(GAMES_KEY));
  const [choice, setChoice] = useState(SCENARIOS[0].id);
  const [elo, setElo] = useState(1500);
  const [plan, setPlan] = useState('');
  const [scripted, setScripted] = useState(true);
  const eloId = useId();
  const name = useId();
  const scenario = SCENARIOS.find((s) => s.id === choice);
  const rep = reps?.find((r) => `rep:${r.id}` === choice);

  const start = () => {
    const s = scenario ?? (rep && randomLineEnd(rep));
    if (s) onStart({ scenario: s, elo, plan, scripted: scripted && !!s.firstReply });
  };

  const options = [
    ...SCENARIOS.map((s) => ({ id: s.id, title: s.title, source: s.source })),
    ...(reps ?? []).map((r) => ({
      id: `rep:${r.id}`,
      title: `Transition · ${r.name}`,
      source: `A random line end, as ${r.side === 'white' ? 'White' : 'Black'}`,
    })),
  ];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel padded title="New game" subtitle={`${MOVES} moves against Maia from where the book ends`}>
        <div className="font-neo space-y-5">
          <fieldset className="space-y-2">
            <legend className={LABEL}>Position</legend>
            {options.map((o) => (
              <label
                key={o.id}
                className={`grid cursor-pointer grid-cols-[auto_1fr] gap-x-3 border-2 border-black p-3 ${choice === o.id ? 'bg-black text-white' : ''}`}
              >
                <input
                  type="radio"
                  name={name}
                  className="row-span-2 mt-1"
                  checked={choice === o.id}
                  onChange={() => setChoice(o.id)}
                />
                <span className="text-sm font-bold">{o.title}</span>
                <span className="text-xs">{o.source}</span>
              </label>
            ))}
          </fieldset>

          {scenario?.firstReply && (
            <div>
              <span className={LABEL}>Maia’s first move</span>
              <Segmented
                label="Maia’s first move"
                options={[
                  { value: 'script', label: `Always ${scenario.firstReply}` },
                  { value: 'maia', label: 'Maia chooses' },
                ]}
                value={scripted ? 'script' : 'maia'}
                onChange={(v) => setScripted(v === 'script')}
              />
            </div>
          )}

          <div>
            <label htmlFor={eloId} className={LABEL}>
              Maia rating · <span className="font-mono">{elo}</span>
            </label>
            <input
              id={eloId}
              type="range"
              className="w-full"
              min={ELO_MIN}
              max={ELO_MAX}
              step={100}
              value={elo}
              onChange={(e) => setElo(Number(e.target.value))}
            />
          </div>

          <TextField
            label="Plan (optional)"
            value={plan}
            maxLength={140}
            placeholder="Castle, then attack the c3 pawn"
            onChange={(e) => setPlan(e.target.value)}
          />

          <Button variant="primary" size="lg" className="w-full" onClick={start}>
            Start
          </Button>
          <p className="text-xs text-gray-600">Downloads Maia (~44 MB) the first time.</p>
        </div>
      </Panel>

      {games.length > 0 && (
        <Panel title="Recent games">
          <ul className="font-neo divide-y divide-black">
            {games.slice(0, 8).map(({ game, grades }) => {
              const mine = grades?.filter((g) => g && g.by === 'player') ?? [];
              return (
                <li key={game.id} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm">
                  <span className="font-bold">{game.scenario.title}</span>
                  <span>
                    {grades ? `${mine.filter((g) => g!.ok).length} / ${mine.length}` : 'Not graded'} ·{' '}
                    {resultText(game.result, game.scenario.side)}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </div>
  );
}
