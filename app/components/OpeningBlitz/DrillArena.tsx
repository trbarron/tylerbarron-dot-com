import { Suspense, lazy, useCallback, useMemo } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import Button from '~/components/Button';
import Notice from '~/components/Notice';
import Panel from '~/components/Panel';
import MoveInput from './MoveInput';
import { ProgressBar } from '~/components/MaiaDrills/RunProgress';
import { useFlash } from '~/hooks/useFlash';
import { useNow } from '~/hooks/useNow';
import { useOpeningBlitz } from '~/hooks/useOpeningBlitz';
import { useOpeningNames } from '~/hooks/useOpeningNames';
import { useWindowEvent } from '~/hooks/useWindowEvent';
import { uciArrow } from '~/utils/chess/moves';
import { multiplier } from '~/utils/openingBlitz/scoring';
import { accuracy, median, type Feedback, type PlayedMove, type RunState } from '~/utils/openingBlitz/run';
import { openingOf } from '~/utils/openingBlitz/openingNames';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import {
  OPPONENT_ANIMATION_MS,
  RESET_ANIMATION_MS,
  STRIKES,
  type DrillConfig,
  type PositionKey,
  type Repertoire,
  type RunResult,
} from '~/utils/openingBlitz/types';

const Chessboard = lazy(() => import('~/components/Chessboard'));

interface DrillArenaProps {
  rep: Repertoire;
  config: DrillConfig;
  store: RepertoireStore;
  /** Practice misses: these positions, untimed. */
  review?: PositionKey[];
  onFinish: (result: RunResult) => void;
}

// Stable references: Chessboard re-applies these whenever their identity changes.
const NO_EVENTS = {};
const NO_SELECTABLE = {};
const NO_DRAWABLE = {};
const NO_SHAPES: DrawShape[] = [];
const MOVABLE = new Set<RunState['status']>(['player', 'revealed', 'deviation']);

/** On starting, bring the clock and board to the top of the screen. Stable, so it runs once. */
const scrollIntoView = (el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'start' });

/** How each move is shown: the line's lead-in grey, the player's moves bold. */
const moveClass = (m: PlayedMove) => (m.by === 'prefix' ? 'text-gray-500' : m.by === 'player' ? 'font-bold' : '');

/** Keep a scrolled move list on its latest move. */
const stickToBottom = (el: HTMLElement | null) => {
  if (el) el.scrollTop = el.scrollHeight;
};

/** Desktop: the moves as a numbered two-column list, as Lichess and Chess.com show them. */
function MoveList({ startFen, moves }: { startFen: string; moves: PlayedMove[] }) {
  const [, turn, , , , full] = startFen.split(' ');
  const offset = turn === 'b' ? 1 : 0;
  const start = Number(full) || 1;
  const rows: { number: number; plies: (number | undefined)[] }[] = [];
  moves.forEach((_, i) => {
    const ply = i + offset;
    const row = Math.floor(ply / 2);
    rows[row] ??= { number: start + row, plies: [undefined, undefined] };
    rows[row].plies[ply % 2] = i;
  });
  const cell = (i: number | undefined) => {
    // Only White's half of the first row can be missing: the line starts with Black to move.
    if (i === undefined) return <span className="px-3 py-1 text-gray-500">…</span>;
    const m = moves[i];
    return (
      <span className={`px-3 py-1 ${i === moves.length - 1 ? 'bg-black text-white' : moveClass(m)}`}>{m.san}</span>
    );
  };
  return (
    <div
      aria-label="Moves"
      ref={stickToBottom}
      className="hidden max-h-72 min-h-9 overflow-y-auto border-2 border-black font-mono text-sm lg:block"
    >
      {rows.map((r) => (
        <div key={r.number} className="grid grid-cols-[2.5rem_1fr_1fr] border-black not-last:border-b">
          <span className="border-r border-black bg-gray-100 py-1 pr-2 text-right text-gray-600">{r.number}</span>
          {cell(r.plies[0])}
          {r.plies[1] === undefined ? <span /> : cell(r.plies[1])}
        </div>
      ))}
    </div>
  );
}

/** Phones: "1. e4 c5 2. Nf3" under the board, with the moves drilled in this line in bold. */
function MoveStrip({ startFen, moves }: { startFen: string; moves: PlayedMove[] }) {
  const [, turn, , , , full] = startFen.split(' ');
  const firstWhite = turn !== 'b';
  const start = Number(full) || 1;
  return (
    <p className="min-h-6 font-mono text-sm leading-relaxed break-words lg:hidden" aria-label="Moves">
      {moves.map((m, i) => {
        const ply = i + (firstWhite ? 0 : 1);
        const number = Math.floor(ply / 2) + start;
        const label = ply % 2 === 0 ? `${number}. ` : i === 0 ? `${number}... ` : '';
        return (
          <span key={i} className={moveClass(m)}>
            {label}
            {m.san}{' '}
          </span>
        );
      })}
    </p>
  );
}

/**
 * The shot clock's bar. The browser drains it from the clock's start to its
 * deadline, so it moves every frame rather than at the 10 Hz the readout ticks.
 * Full while the clock isn't running. Keyed by the deadline: a fresh bar per clock.
 */
function ClockBar({ clockStart, deadline }: { clockStart: number | null; deadline: number | null }) {
  const drain = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el || clockStart === null || deadline === null) return;
      // A positive delay holds it full until the clock starts; a negative one joins it part-way.
      el.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
        duration: deadline - clockStart,
        delay: clockStart - Date.now(),
        easing: 'linear',
        fill: 'both',
      });
    },
    [clockStart, deadline],
  );
  return (
    <div className="h-2 border-t-2 border-black bg-white">
      <div ref={drain} className="h-full origin-left bg-black" />
    </div>
  );
}

function StrikeDots({ strikes }: { strikes: number }) {
  const left = STRIKES - strikes;
  return (
    <span aria-label={`${left} of ${STRIKES} strikes left`} className="font-mono text-lg tracking-widest">
      {'●'.repeat(left)}
      {'○'.repeat(strikes)}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs font-bold tracking-wide text-gray-600 uppercase">{label}</div>
      <div className="font-mono text-lg">{value}</div>
    </div>
  );
}

function FeedbackText({ feedback }: { feedback: Feedback }) {
  return (
    <div>
      <p className={`text-lg ${feedback.tone === 'info' ? 'font-bold' : 'font-extrabold'}`}>{feedback.text}</p>
      {feedback.comment && <p className="mt-1 text-sm text-gray-700">{feedback.comment}</p>}
    </div>
  );
}

// The shared board auto-queens. Offer every legal promotion separately,
// without revealing which piece the book expects.
function Promotions({ fen, play }: { fen: string; play: (uci: string, san: string) => void }) {
  const moves = useMemo(() => {
    const [board, turn] = fen.split(' ');
    const ranks = board.split('/');
    if (!(turn === 'w' ? ranks[1].includes('P') : ranks[6].includes('p'))) return [];
    return new Chess(fen).moves({ verbose: true }).filter((m) => m.promotion);
  }, [fen]);
  if (!moves.length) return null;
  return (
    <div role="group" aria-label="Promotion" className="flex flex-wrap gap-2">
      {moves.map((m) => (
        <Button key={m.san} size="sm" onClick={() => play(m.from + m.to + m.promotion, m.san)}>
          {m.san}
        </Button>
      ))}
    </div>
  );
}

export default function DrillArena({ rep, config, store, review, onFinish }: DrillArenaProps) {
  const { state, opts, engineStatus, download, move, playMove, callOutOfBook, stop, outOfBookEnabled } =
    useOpeningBlitz({
      rep,
      config,
      store,
      review,
      onFinish,
    });
  const ticking = state?.deadline != null;
  const now = useNow(ticking ? 100 : null);
  const canCall = outOfBookEnabled && (state?.status === 'player' || state?.status === 'deviation');
  // A miss flashes the board's frame.
  const flash = useFlash(state?.misses.length || null, 600);

  const typing = config.inputMode === 'type';
  // Space calls "Out of book". While typing a move it's just a space, unless the box is empty.
  useWindowEvent(
    'keydown',
    (e) => {
      if (e.code !== 'Space' || e.repeat) return;
      const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement ? e.target : null;
      if (field?.value) return;
      e.preventDefault();
      callOutOfBook();
    },
    { enabled: canCall },
  );

  const names = useOpeningNames(rep);

  const hint = state?.hint;
  const shapes = useMemo(() => (hint?.length ? hint.map((u) => uciArrow(u, 'green')) : NO_SHAPES), [hint]);

  if (!state) {
    return (
      <div key="loading" ref={scrollIntoView}>
        <Panel padded title="Loading">
          {engineStatus === 'loading' && download?.total ? (
            <ProgressBar
              label="Maia model (one-time download, MB)"
              value={Math.round(download.received / 1e6)}
              max={Math.round(download.total / 1e6)}
            />
          ) : (
            <p className="font-neo text-sm text-gray-700">
              {engineStatus === 'loading' ? 'Starting Maia…' : 'Loading…'}
            </p>
          )}
        </Panel>
      </div>
    );
  }

  const clockSec = opts.clockMs / 1000;
  const remaining = ticking ? Math.min(clockSec, Math.max(0, (state.deadline! - now) / 1000)) : clockSec;
  const acc = accuracy(state.correct, state.attempts);
  const opening = names && openingOf(names, state.line.visited);
  const mult = multiplier(state.streak);
  const med = median(state.moveTimes);
  // A line finished without a miss (after one, the answer stays readable on the board).
  const lineDone = state.status === 'between' && state.feedback?.tone !== 'bad';
  const prompt =
    state.status === 'player' || state.status === 'deviation'
      ? 'Your move'
      : state.status === 'grading'
        ? 'Checking with Stockfish…'
        : lineDone && !state.struckOut
          ? 'Line complete'
          : null;

  return (
    <div
      key="arena"
      ref={scrollIntoView}
      className="grid scroll-mt-2 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start"
    >
      <div className="space-y-3">
        {engineStatus === 'failed' && <Notice tone="info">Maia didn’t load. Drilling without it.</Notice>}
        <div className="font-neo border-4 border-black bg-white text-black">
          {/* Two groups, so a phone wraps them into two tidy rows. */}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
            <div className="flex items-center gap-4">
              <span className="font-mono text-3xl tabular-nums" aria-label="Shot clock">
                {opts.timed ? `${remaining.toFixed(1)}s` : 'Untimed'}
              </span>
              {opts.timed && <StrikeDots strikes={state.strikes} />}
              {opts.timed && (
                <span
                  aria-label="Multiplier"
                  className={`px-2 font-mono text-lg font-bold ${mult > 1 ? 'bg-black text-white' : ''}`}
                >
                  ×{mult}
                </span>
              )}
            </div>
            <div className="flex flex-1 items-center justify-between gap-4 sm:flex-none">
              <span className="text-sm font-bold uppercase">Score {state.score}</span>
              <span className="text-sm font-bold uppercase">Streak {state.streak}</span>
              <Button size="sm" onClick={stop}>
                End run
              </Button>
            </div>
          </div>
          {opts.timed && (
            <ClockBar key={state.deadline ?? 'idle'} clockStart={state.clockStart} deadline={state.deadline} />
          )}
        </div>

        <div
          // At most as tall as the screen under the clock, so the whole board fits.
          // design-allow: color — the miss flash is the drill's own signal, like Blunder Watch's red flash.
          className={`mx-auto w-full max-w-[calc(100dvh-9rem)] border-4 p-1 sm:p-2 ${flash ? 'border-red-600' : 'border-black'} bg-white`}
        >
          <Suspense fallback={<div className="aspect-square w-full bg-gray-100" />}>
            {/* A finished line dims, then its pieces slide back for the next one. */}
            <div className={`motion-safe:transition-opacity motion-safe:duration-300 ${lineDone ? 'opacity-60' : ''}`}>
              <Chessboard
                initialFen={state.line.fen}
                lastMove={state.line.lastMove}
                resetKey={state.resetKey}
                orientation={rep.side}
                playableColor={rep.side}
                movable={!typing && MOVABLE.has(state.status)}
                animationDuration={state.status === 'between' ? RESET_ANIMATION_MS : OPPONENT_ANIMATION_MS}
                onMove={move}
                autoShapes={shapes}
                events={NO_EVENTS}
                selectable={NO_SELECTABLE}
                drawable={NO_DRAWABLE}
              />
            </div>
          </Suspense>
        </div>

        {!typing && MOVABLE.has(state.status) && <Promotions fen={state.line.fen} play={playMove} />}
        {typing && <MoveInput fen={state.line.fen} accepting={MOVABLE.has(state.status)} onMove={playMove} />}

        <MoveStrip startFen={state.line.startFen} moves={state.line.moves} />
      </div>

      {/* The opening's name heads the panel, so it's learned along with the moves. */}
      <Panel
        dark
        title={opening?.name ?? state.line.label}
        subtitle={opening && <span className="font-mono">{opening.eco}</span>}
      >
        <div className="font-neo space-y-4 p-4 text-black">
          <MoveList startFen={state.line.startFen} moves={state.line.moves} />
          <div aria-live="polite" className="min-h-16">
            {state.feedback ? (
              <FeedbackText feedback={state.feedback} />
            ) : (
              prompt && <p className="text-lg font-bold">{prompt}</p>
            )}
            {state.feedback && prompt && <p className="mt-2 text-sm font-bold">{prompt}</p>}
            {state.status === 'revealed' && (
              <p className="mt-2 text-sm">
                {typing ? 'Type the book move' : 'Play the green move'}{' '}
                {state.struckOut ? 'to see your results.' : 'to go on.'}
              </p>
            )}
          </div>

          {outOfBookEnabled && (
            <Button
              className="w-full"
              disabled={!canCall}
              onClick={callOutOfBook}
              // Typing: keep the focus in the move box.
              onMouseDown={(e) => typing && e.preventDefault()}
            >
              Out of book (Space)
            </Button>
          )}

          <div className="grid grid-cols-3 gap-2 border-t-2 border-black pt-3">
            <Stat label="Accuracy" value={acc === null ? '–' : `${acc}%`} />
            <Stat label="Median" value={med === null ? '–' : `${(med / 1000).toFixed(1)}s`} />
            <Stat label="Lines" value={String(state.linesCompleted)} />
          </div>
        </div>
      </Panel>
    </div>
  );
}
