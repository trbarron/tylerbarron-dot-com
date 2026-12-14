import { Suspense } from 'react';
import { DEFAULT_POSITION } from 'chess.js';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import Promotions from '~/features/openingBlitz/components/Promotions';
import type { DownloadProgress } from '~/utils/chess/maia/maiaEngine';
import { MOVES, next, playerMoves, replay, type Game } from '~/utils/beyondTheBook/game';
import { formatLine } from '~/features/openingBlitz/lib/pgnTree';
import { Chessboard } from './board';

const scrollToBoard = (el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'start' });

interface Props {
  game: Game;
  thinking: boolean;
  download: DownloadProgress | null;
  maiaFailed: boolean;
  onMove: (uci: string) => void;
  onRetryMaia: () => void;
  onResign: () => void;
}

export default function GamePlay({ game, thinking, download, maiaFailed, onMove, onRetryMaia, onResign }: Props) {
  const chess = replay(game);
  const fen = chess.fen();
  const last = game.moves.at(-1);
  const yours = next(game) === 'player' && !thinking;
  const side = game.scenario.side;
  const rootFen = game.scenario.fen ?? DEFAULT_POSITION;
  const loading = thinking && download && download.total > 0 && download.received < download.total;

  return (
    <div ref={scrollToBoard} className="font-neo grid scroll-mt-2 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-4 border-black px-4 py-3">
          <div>
            <h2 className="text-sm font-extrabold tracking-wide uppercase">{game.scenario.title}</h2>
            <p className="text-sm">
              Move {Math.min(playerMoves(game) + 1, MOVES)} of {MOVES} · {side === 'white' ? 'White' : 'Black'} · Maia{' '}
              {game.elo}
            </p>
          </div>
          <Button size="sm" onClick={onResign}>
            Resign
          </Button>
        </div>
        <div className="mx-auto w-full max-w-[calc(100dvh-12rem)] border-4 border-black bg-white p-1 sm:p-2">
          <Suspense fallback={<div className="aspect-square" />}>
            <Chessboard
              initialFen={fen}
              orientation={side}
              playableColor={side}
              movable={yours}
              lastMove={last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined}
              onMove={(from, to) => {
                const m = replay(game).move({ from, to, promotion: 'q' });
                onMove(from + to + (m.promotion ?? ''));
              }}
            />
          </Suspense>
        </div>
        {yours && <Promotions fen={fen} play={(uci) => onMove(uci)} />}
      </div>
      <Panel dark title="Beyond the book">
        <div aria-live="polite" className="space-y-3 p-4 text-sm">
          {game.plan && (
            <p>
              Plan: <em>{game.plan}</em>
            </p>
          )}
          <p aria-label="Moves" className="max-h-40 overflow-auto font-mono break-words">
            {formatLine(rootFen, [...game.scenario.moves, ...game.moves.map((m) => m.san)])}
          </p>
          <p className="border-t-2 border-black pt-3 text-lg font-extrabold">
            {maiaFailed ? 'Maia couldn’t move' : yours ? 'Your move' : 'Maia is thinking…'}
          </p>
          {loading && <p>Downloading Maia · {Math.round((100 * download.received) / download.total)}%</p>}
          {maiaFailed && (
            <Button size="sm" onClick={onRetryMaia}>
              Try again
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}
