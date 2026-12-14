import { Suspense, useMemo, useState } from 'react';
import { DEFAULT_POSITION } from 'chess.js';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import { uciArrow } from '~/utils/chess/moves';
import { formatEval } from '~/utils/chess/evaluation';
import { MAX_LOSS, replay, resultText, toPgn, type Game, type Grade } from '~/utils/beyondTheBook/game';
import { formatLine } from '~/features/openingBlitz/lib/pgnTree';
import type { Analysis } from './BeyondTheBookApp';
import { Chessboard } from './board';

interface Props {
  game: Game;
  analysis: Analysis | null;
  onRetry: () => void;
  onAnother: () => void;
  onAnalyse: () => void;
  onNew: () => void;
}

const points = (loss: number) => `${Math.round(loss)} ${Math.round(loss) === 1 ? 'point' : 'points'}`;

function download(game: Game) {
  const blob = new Blob([toPgn(game)], { type: 'application/x-chess-pgn' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `beyond-the-book-${game.id}.pgn`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function GameReview({ game, analysis, onRetry, onAnother, onAnalyse, onNew }: Props) {
  const r = analysis?.review ?? null;
  const largest = r?.largest && r.largest.loss > 0 ? r.largest : null;
  // The ply on the board: 0 is the starting board, i is after game.moves[i - 1].
  const [ply, setPly] = useState(largest ? largest.index : game.moves.length);
  const board = useMemo(() => replay(game, ply), [game, ply]);
  const shown = game.moves[ply];
  const grade: Grade | null = (shown && r?.grades[ply]) || null;
  const arrows = useMemo(
    () => (grade && shown && !grade.ok ? [uciArrow(shown.uci, 'red'), uciArrow(grade.best, 'green')] : []),
    [grade, shown],
  );
  const before = game.moves[ply - 1];
  const side = game.scenario.side;
  const rootFen = game.scenario.fen ?? DEFAULT_POSITION;
  const analysing = analysis && !analysis.review && !analysis.failed;
  const sanAt = (i: number) => `${game.moves[i].by === 'player' ? 'You' : 'Maia'} · ${game.moves[i].san}`;

  return (
    <div className="font-neo grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-3">
        <div className="mx-auto w-full max-w-[calc(100dvh-12rem)] border-4 border-black bg-white p-1 sm:p-2">
          <Suspense fallback={<div className="aspect-square" />}>
            <Chessboard
              initialFen={board.fen()}
              orientation={side}
              movable={false}
              lastMove={before ? [before.uci.slice(0, 2), before.uci.slice(2, 4)] : undefined}
              autoShapes={arrows}
            />
          </Suspense>
        </div>
        <p className="text-sm" aria-live="polite">
          {shown ? (
            <>
              Played here: <strong>{sanAt(ply)}</strong>
              {grade && (grade.ok ? ' · Acceptable' : ` · Best ${grade.bestSan} · lost ${points(grade.loss)}`)}
            </>
          ) : (
            'Final position'
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={ply === 0} onClick={() => setPly(ply - 1)}>
            Previous
          </Button>
          <Button size="sm" disabled={ply === game.moves.length} onClick={() => setPly(ply + 1)}>
            Next
          </Button>
          {largest && (
            <Button size="sm" onClick={() => setPly(largest.index)}>
              Largest loss
            </Button>
          )}
        </div>
      </div>

      <Panel dark title="Review" subtitle={game.scenario.title}>
        <div className="space-y-3 p-4 text-sm">
          <p className="text-lg font-extrabold">{resultText(game.result, side)}</p>
          {game.plan && (
            <p>
              Your plan: <em>{game.plan}</em>
            </p>
          )}
          <p>{game.scenario.question}</p>

          <div aria-live="polite" className="space-y-2 border-t-2 border-black pt-3">
            {analysing && (
              <p>
                Analysing · {analysis.done} of {analysis.total}
              </p>
            )}
            {analysis?.failed && (
              <>
                <p>Analysis failed. The moves are kept.</p>
                <Button size="sm" onClick={onAnalyse}>
                  Try again
                </Button>
              </>
            )}
            {r && (
              <>
                <p className="text-base font-bold">
                  Acceptable moves · {r.acceptable} / {r.graded}
                </p>
                <p className="text-xs">Within {MAX_LOSS} points of win chance of Stockfish’s best move.</p>
                <p>
                  Start {r.startEval === null ? '—' : formatEval(r.startEval)} · End{' '}
                  {r.endEval === null ? '—' : formatEval(r.endEval)} (White’s view)
                </p>
                {largest && (
                  <p>
                    Largest loss: <strong>{game.moves[largest.index].san}</strong> lost {points(largest.loss)}. Better:{' '}
                    <strong>{largest.bestSan}</strong>
                    {/[+x#]/.test(largest.bestSan) && largest.loss >= 10 ? ' · a forcing move' : ''}
                  </p>
                )}
                {r.gifts.map((g) => (
                  <p key={g.index}>
                    Maia’s gift: <strong>{game.moves[g.index].san}</strong> gave back {points(g.loss)}.
                  </p>
                ))}
                <ol className="divide-y divide-black border-2 border-black">
                  {game.moves.map((m, i) =>
                    m.by === 'player' ? (
                      <li key={i}>
                        <button
                          type="button"
                          className={`flex w-full justify-between px-3 py-1 text-left ${ply === i ? 'bg-black text-white' : ''}`}
                          onClick={() => setPly(i)}
                        >
                          <span className="font-mono">{m.san}</span>
                          <span>
                            {r.grades[i]
                              ? r.grades[i]!.ok
                                ? 'Acceptable'
                                : `−${Math.round(r.grades[i]!.loss)}`
                              : 'Not graded'}
                          </span>
                        </button>
                      </li>
                    ) : null,
                  )}
                </ol>
              </>
            )}
          </div>

          {game.scenario.note && <p className="border-t-2 border-black pt-3">{game.scenario.note}</p>}
          <p aria-label="Moves" className="font-mono text-xs break-words">
            {formatLine(rootFen, [...game.scenario.moves, ...game.moves.map((m) => m.san)])}
          </p>

          <div className="flex flex-wrap gap-2 border-t-2 border-black pt-3">
            <Button size="sm" variant="primary" onClick={onRetry}>
              Retry position
            </Button>
            <Button size="sm" onClick={onAnother}>
              Play another defense
            </Button>
            <Button size="sm" onClick={() => download(game)}>
              Export PGN
            </Button>
            <Button size="sm" onClick={onNew}>
              New game
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
