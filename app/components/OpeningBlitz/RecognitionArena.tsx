import { lazy, Suspense, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import { useBlitzRunLog } from '~/hooks/useBlitzRunLog';
import { formatLine } from '~/utils/openingBlitz/pgnTree';
import {
  cueOrder,
  decision,
  grade,
  order,
  play,
  seeded,
  summarize,
  type Board,
  type CueChoice,
  type RecognitionCard,
  type RoundResult,
} from '~/utils/openingBlitz/recognition';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import type { AnswerLog, DrillConfig, Repertoire } from '~/utils/openingBlitz/types';
import MoveInput from './MoveInput';
import Segmented from './Segmented';

const Chessboard = lazy(() => import('~/components/Chessboard'));
const START = new Chess().fen();
const scrollToBoard = (el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'start' });

interface Props {
  rep: Repertoire;
  cards: RecognitionCard[];
  config: DrillConfig;
  store: RepertoireStore;
  onExit: () => void;
}

function BoardView({
  board,
  side,
  movable,
  typing,
  onMove,
}: {
  board: Board;
  side: Repertoire['side'];
  movable: boolean;
  typing: boolean;
  onMove: (uci: string, san: string) => void;
}) {
  return (
    <>
      <div className="mx-auto w-full max-w-[calc(100dvh-12rem)] border-4 border-black bg-white p-1 sm:p-2">
        <Suspense fallback={<div className="aspect-square" />}>
          <Chessboard
            initialFen={board.fen}
            orientation={side}
            playableColor={side}
            movable={movable && !typing}
            lastMove={board.last ? [board.last.from, board.last.to] : undefined}
            onMove={(from, to) => {
              const m = new Chess(board.fen).move({ from, to, promotion: 'q' });
              onMove(from + to + (m.promotion ?? ''), m.san);
            }}
          />
        </Suspense>
      </div>
      {movable && typing && <MoveInput key={board.fen} fen={board.fen} accepting onMove={onMove} />}
    </>
  );
}

/** A line to step through after the round: the book's, or the refuted mistake. */
function LineViewer({ card }: { card: RecognitionCard }) {
  const lines = {
    book: [card.answer[0], card.reply, card.continuation[0]],
    mistake: card.tempting ? [card.tempting.move, ...card.tempting.refutation] : [],
  };
  const [which, setWhich] = useState<'book' | 'mistake'>('book');
  const [ply, setPly] = useState(lines.book.length);
  const moves = lines[which];
  const start = decision(card);
  const board = play(moves.slice(0, ply), start.fen);
  return (
    <div className="space-y-2">
      {card.tempting && (
        <Segmented
          label="Line"
          options={[
            { value: 'book', label: 'Book line' },
            { value: 'mistake', label: 'The mistake' },
          ]}
          value={which}
          onChange={(v) => {
            setWhich(v);
            setPly(lines[v].length);
          }}
        />
      )}
      <BoardView board={ply ? board : start} side={card.side} movable={false} typing={false} onMove={() => {}} />
      <p className="font-mono text-sm">{formatLine(start.fen, moves.slice(0, ply)) || 'Start'}</p>
      <div className="flex gap-2">
        <Button size="sm" disabled={ply === 0} onClick={() => setPly(ply - 1)}>
          Previous
        </Button>
        <Button size="sm" disabled={ply === moves.length} onClick={() => setPly(ply + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

interface RoundProps {
  card: RecognitionCard;
  seed: number;
  typing: boolean;
  last: boolean;
  onAnswer: (answer: AnswerLog) => void;
  onNext: (result: RoundResult) => void;
}

function Round({ card, seed, typing, last, onAnswer, onNext }: RoundProps) {
  const start = useMemo(() => decision(card), [card]);
  const choices = useMemo(() => cueOrder(seeded(seed)), [seed]);
  const [shownAt] = useState(() => Date.now());
  const [first, setFirst] = useState<{ san: string; move: RoundResult['move']; ms: number } | null>(null);
  const [cue, setCue] = useState<RoundResult['cue'] | null>(null);
  const [result, setResult] = useState<RoundResult | null>(null);

  const reference = useMemo(() => play([card.answer[0], card.reply], start.fen), [card, start]);
  const step = !first ? 'move' : cue === null ? 'cue' : !result ? 'follow' : 'feedback';
  const assisted = first?.move !== 'book';
  const board = step === 'move' ? start : step === 'cue' ? play([first!.san], start.fen) : reference;

  const playFirst = (_uci: string, san: string) => {
    if (step !== 'move') return;
    setFirst({ san, move: grade(card, san), ms: Date.now() - shownAt });
  };
  const playFollow = (_uci: string, san: string) => {
    if (step !== 'follow' || !first || cue === null) return;
    const round: RoundResult = {
      card: card.id,
      rev: card.rev,
      move: first.move,
      played: first.san,
      ms: first.ms,
      cue,
      continuation: assisted ? 'assisted' : card.continuation.includes(san) ? 'right' : 'wrong',
      continuationPlayed: san,
    };
    setResult(round);
    onAnswer({
      key: start.key,
      at: Date.now(),
      moves: card.route,
      kind: 'recognition',
      outcome: first.move === 'book' ? 'right' : 'wrong',
      played: first.san,
      book: card.answer,
      ms: first.ms,
      points: 0,
      streak: 0,
      recognition: round,
    });
  };
  const text = (c: CueChoice) => card.cue[c];

  return (
    <div className="font-neo grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-3">
        {step === 'feedback' ? (
          <LineViewer card={card} />
        ) : (
          <BoardView
            board={board}
            side={card.side}
            movable={step === 'move' || step === 'follow'}
            typing={typing}
            onMove={step === 'move' ? playFirst : playFollow}
          />
        )}
      </div>
      <Panel dark title={step === 'feedback' ? 'Result' : card.side === 'white' ? 'White to play' : 'Black to play'}>
        <div aria-live="polite" className="space-y-3 p-4">
          {step !== 'move' && (
            <p aria-label="Moves" className="font-mono text-sm break-words">
              {formatLine(
                START,
                step === 'cue' ? [...card.route, first!.san] : [...card.route, card.answer[0], card.reply],
              )}
            </p>
          )}
          {step === 'move' && <p className="text-lg font-extrabold">Your move</p>}
          {step === 'cue' && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-lg font-extrabold">What changed?</legend>
              {choices.map((c) => (
                <Button
                  key={c}
                  size="sm"
                  className="w-full justify-start! text-left tracking-normal! normal-case!"
                  onClick={() => setCue(c)}
                >
                  {text(c)}
                </Button>
              ))}
              <Button size="sm" className="w-full" onClick={() => setCue('unsure')}>
                Unsure
              </Button>
            </fieldset>
          )}
          {step === 'follow' && (
            <>
              {assisted && (
                <p>
                  Book move: <strong>{card.answer[0]}</strong>
                </p>
              )}
              <p className="text-lg font-extrabold">Your next move</p>
            </>
          )}
          {step === 'feedback' && result && (
            <div className="space-y-2 text-sm">
              <p>
                Move: <strong>{result.played}</strong> ·{' '}
                {result.move === 'book' ? 'Right' : `Book: ${card.answer.join(' or ')}`}
              </p>
              {result.move === 'tempting' && card.tempting && <p>{card.tempting.note}</p>}
              <p>
                Reason: {result.cue === 'correct' ? 'Right' : result.cue === 'unsure' ? 'Unsure' : 'Wrong'} ·{' '}
                <strong>{card.cue.correct}</strong>
              </p>
              <p>
                Next move: <strong>{result.continuationPlayed}</strong> ·{' '}
                {card.continuation.includes(result.continuationPlayed)
                  ? 'Right'
                  : `Book: ${card.continuation.join(' or ')}`}
                {result.continuation === 'assisted' && ' · Practice only'}
              </p>
              <p className="border-t-2 border-black pt-2">{card.explanation}</p>
              <Button variant="primary" className="w-full" onClick={() => onNext(result)}>
                {last ? 'See results' : 'Next position'}
              </Button>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}

function Summary({ cards, results }: { cards: RecognitionCard[]; results: RoundResult[] }) {
  const s = summarize(cards, results);
  const rows: [string, string][] = [
    ['Moves', `${s.move} / ${s.rounds}`],
    ['Reasons', `${s.cue} / ${s.rounds}`],
    ['Next moves', `${s.continuation} / ${s.continuationAsked}`],
    ['Tactic found', `${s.opportunities.taken} / ${s.opportunities.of}`],
    ['False sacrifices', `${s.falseSacrifices.played} / ${s.falseSacrifices.of}`],
    ['Pairs solved', `${s.pairs.solved} / ${s.pairs.of}`],
  ];
  return (
    <ul className="divide-y divide-black">
      {rows.map(([label, value]) => (
        <li key={label} className="flex justify-between py-2 text-sm">
          <span>{label}</span>
          <strong className="font-mono">{value}</strong>
        </li>
      ))}
      {s.incompletePairs > 0 && (
        <li className="py-2 text-sm">
          {s.incompletePairs} {s.incompletePairs === 1 ? 'pair' : 'pairs'} with one board played
        </li>
      )}
    </ul>
  );
}

export default function RecognitionArena({ rep, cards, config, store, onExit }: Props) {
  const [seed, setSeed] = useState(() => Date.now() >>> 0);
  const queue = useMemo(() => order(cards, seeded(seed)), [cards, seed]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [answers, setAnswers] = useState<AnswerLog[]>([]);
  const log = useBlitzRunLog(store, rep, answers);
  const done = index >= queue.length;

  const record = (answer: AnswerLog) => {
    if (!answers.length) {
      log.start({ repertoireId: rep.id, timed: false, review: null, study: 'recognition', engines: 'off', config });
    }
    setAnswers([...answers, answer]);
  };
  const finish = (all: RoundResult[]) => {
    if (!all.length) return;
    const s = summarize(cards, all);
    log.finish({
      score: 0,
      correct: s.move,
      attempts: s.rounds,
      linesCompleted: s.rounds,
      longestStreak: 0,
      misses: [],
      moveTimes: [],
      struckOut: false,
    });
  };
  const next = (result: RoundResult) => {
    const all = [...results, result];
    setResults(all);
    setIndex(index + 1);
    if (index + 1 >= queue.length) finish(all);
  };
  const again = () => {
    setSeed(seed + 1);
    setIndex(0);
    setResults([]);
    setAnswers([]);
  };

  return (
    <div ref={scrollToBoard} className="font-neo scroll-mt-2 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-4 border-black px-4 py-3">
        <div>
          <h2 className="text-sm font-extrabold tracking-wide uppercase">Recognition</h2>
          <p className="text-sm">
            {done ? `${queue.length} positions` : `Position ${index + 1} of ${queue.length}`} ·{' '}
            {rep.side === 'white' ? 'White' : 'Black'} · Untimed
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            if (!done) finish(results);
            onExit();
          }}
        >
          End
        </Button>
      </div>
      {done ? (
        <Panel padded title="Recognition done">
          <Summary cards={cards} results={results} />
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={again}>
              Again
            </Button>
            <Button onClick={onExit}>Back</Button>
          </div>
        </Panel>
      ) : (
        <Round
          key={`${seed}-${index}`}
          card={queue[index]}
          seed={seed + index}
          typing={config.inputMode === 'type'}
          last={index === queue.length - 1}
          onAnswer={record}
          onNext={next}
        />
      )}
    </div>
  );
}
