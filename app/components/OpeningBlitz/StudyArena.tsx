import { lazy, Suspense, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import { useBlitzRunLog } from '~/hooks/useBlitzRunLog';
import { useOpeningNames } from '~/hooks/useOpeningNames';
import { useStudyReply } from '~/hooks/useStudy';
import { uciArrow } from '~/utils/chess/moves';
import { openingOf } from '~/utils/openingBlitz/openingNames';
import { formatLine } from '~/utils/openingBlitz/pgnTree';
import {
  commentFor,
  finished,
  moveNumber,
  newStudyLine,
  pickStudyStart,
  reviewQueue,
  studyAnswer,
  studyKey,
  type StudyPlan,
} from '~/utils/openingBlitz/study';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import { CLOCK_SECONDS, type AnswerLog, type DrillConfig } from '~/utils/openingBlitz/types';
import MoveInput from './MoveInput';
import Promotions from './Promotions';

const Chessboard = lazy(() => import('~/components/Chessboard'));
const scrollToBoard = (el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'start' });

interface Props {
  plan: StudyPlan;
  config: DrillConfig;
  store: RepertoireStore;
  onExit: () => void;
}

export default function StudyArena({ plan, config, store, onExit }: Props) {
  const { index, due, stats } = plan;
  const { rep } = index;
  const [line, setLine] = useState(() => newStudyLine(plan.initial.path));
  const [queue, setQueue] = useState(plan.starts);
  const [cursor, setCursor] = useState(0);
  const [continuing, setContinuing] = useState(false);
  const [replay, setReplay] = useState<number | null>(null);
  const [answers, setAnswers] = useState<AnswerLog[]>([]);
  const [seen, setSeen] = useState(() => new Set([plan.initial.key]));
  const log = useBlitzRunLog(store, rep, answers);
  const names = useOpeningNames(rep);
  const schedule = useMemo(() => ({ stats, seenThisRun: seen, clockMs: CLOCK_SECONDS * 1000 }), [stats, seen]);
  const reviewing = replay !== null;
  const ply = replay ?? line.path.length;
  const path = line.path.slice(0, ply);
  const last = path.at(-1);
  const key = studyKey(rep, path);
  const node = rep.nodes[key];
  const title = names && openingOf(names, [rep.rootKey, ...path.map((p) => p.key)]);
  const done = finished(rep, line);
  const oneMove = due && !continuing;
  const complete = done || (oneMove && line.path.length > line.start);
  const accepting = !reviewing && !complete && node.turn === rep.side;
  useStudyReply(index, line, !reviewing && !complete && !accepting ? key : null, schedule, setLine);
  const hinted = accepting && line.revealed;
  const arrows = useMemo(() => (hinted ? node.edges.map((e) => uciArrow(e.uci, 'green')) : []), [hinted, node]);
  const book = node.edges.map((e) => e.san).join(' or ');
  const miss = line.misses.get(ply);
  const firstMiss = line.misses.keys().next().value;
  const retryAt = reviewing ? ply : (firstMiss ?? line.start);
  const canRetry = retryAt < line.path.length && rep.nodes[line.path[retryAt].fromKey].turn === rep.side;
  const typing = config.inputMode === 'type';
  const attempts = answers.filter((a) => !a.assisted);
  const correct = attempts.filter((a) => a.outcome === 'right').length;
  const lastCard = due && cursor === queue.length - 1;
  const comment = commentFor(rep, last);
  const previousComment =
    !reviewing && last && rep.nodes[last.fromKey].turn !== rep.side && ply > line.start + 1
      ? commentFor(rep, path.at(-2))
      : null;

  const play = (uci?: string, san = 'Show move') => {
    if (!accepting) return;
    if (!answers.length)
      log.start({
        repertoireId: rep.id,
        timed: false,
        review: due ? plan.starts.map((s) => s.key) : null,
        study: due ? 'due' : 'line',
        engines: 'off',
        config,
      });
    const result = studyAnswer(rep, line, uci, san, Date.now());
    if (oneMove && !result.answer.assisted) {
      setQueue(reviewQueue(queue, cursor, result.answer.outcome !== 'right'));
    }
    setAnswers([...answers, result.answer]);
    setLine(result.line);
  };
  const next = () => {
    const start = due ? queue[cursor + 1] : pickStudyStart(plan.starts, schedule, Math.random);
    if (!start) return;
    setCursor(cursor + 1);
    setSeen(new Set(!due && seen.size === plan.starts.length ? [start.key] : [...seen, start.key]));
    setLine(newStudyLine(start.path, due && queue.indexOf(start) < cursor + 1));
    setReplay(null);
    setContinuing(false);
  };
  const finish = () => {
    log.finish({
      score: 0,
      correct,
      attempts: attempts.length,
      linesCompleted: cursor + Number(complete),
      longestStreak: 0,
      misses: [],
      moveTimes: [],
      struckOut: false,
    });
    onExit();
  };

  return (
    <div ref={scrollToBoard} className="font-neo grid scroll-mt-2 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-4 border-black px-4 py-3">
          <div>
            <h2 className="text-sm font-extrabold tracking-wide uppercase">
              {reviewing ? 'Line review' : due ? 'Due review' : 'Study'}
            </h2>
            <p className="text-sm">
              {due ? 'Position ' + (cursor + 1) + ' of ' + queue.length : 'Line ' + (cursor + 1)} ·{' '}
              {rep.side === 'white' ? 'White' : 'Black'} · Untimed
            </p>
          </div>
          <Button size="sm" onClick={finish}>
            {due ? 'End review' : 'End study'}
          </Button>
        </div>
        <div className="mx-auto w-full max-w-[calc(100dvh-12rem)] border-4 border-black bg-white p-1 sm:p-2">
          <Suspense fallback={<div className="aspect-square" />}>
            <Chessboard
              initialFen={node.fen}
              orientation={rep.side}
              playableColor={rep.side}
              movable={accepting && !typing}
              resetKey={answers.length}
              lastMove={last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined}
              autoShapes={arrows}
              onMove={(from, to) => {
                const m = new Chess(node.fen).move({ from, to, promotion: 'q' });
                play(from + to + (m.promotion ?? ''), m.san);
              }}
            />
          </Suspense>
        </div>
        {accepting &&
          (typing ? (
            <MoveInput key={cursor + '-' + ply} fen={node.fen} accepting onMove={play} />
          ) : (
            <Promotions fen={node.fen} play={play} />
          ))}
      </div>
      <Panel dark title={title?.name ?? rep.name} subtitle={title?.eco}>
        <div className="space-y-4 p-4">
          <p
            aria-label="Moves"
            className="max-h-36 overflow-auto font-mono text-sm leading-relaxed break-words"
            key={ply}
            ref={(el) => {
              if (el) el.scrollTop = el.scrollHeight;
            }}
          >
            {formatLine(
              rep.nodes[rep.rootKey].fen,
              path.map((p) => p.san),
            ) || 'Starting position'}
          </p>
          <div aria-live="polite" className="space-y-2 border-t-2 border-black pt-3">
            <p className="text-lg font-extrabold">
              {reviewing
                ? 'Ply ' + ply + ' of ' + line.path.length
                : complete
                  ? oneMove
                    ? 'Position complete'
                    : 'Line complete'
                  : accepting
                    ? 'Your move · ' + moveNumber(rep, ply)
                    : 'Opponent’s move'}
            </p>
            {accepting && line.wrong && <p>{line.wrong} is outside this repertoire. Try again.</p>}
            {reviewing && miss && (
              <p>
                You: <strong>{miss}</strong> · Book: <strong>{book}</strong>
              </p>
            )}
            {hinted && (
              <p>
                Play <strong>{book}</strong>
              </p>
            )}
            {hinted || (reviewing && miss) ? (
              node.edges.map(
                (e) =>
                  e.comment && (
                    <p className="text-sm" key={e.uci}>
                      {e.san} · {e.comment}
                    </p>
                  ),
              )
            ) : (
              <>
                {previousComment && <p className="text-sm">{previousComment}</p>}
                {comment && <p className="text-sm">{comment}</p>}
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {reviewing ? (
              <>
                <Button size="sm" disabled={ply === 0} onClick={() => setReplay(ply - 1)}>
                  Previous
                </Button>
                <Button size="sm" disabled={ply === line.path.length} onClick={() => setReplay(ply + 1)}>
                  Next
                </Button>
                {firstMiss !== undefined && (
                  <Button size="sm" onClick={() => setReplay(firstMiss)}>
                    First miss
                  </Button>
                )}
                <Button size="sm" onClick={() => setReplay(null)}>
                  Back to line
                </Button>
              </>
            ) : (
              <>
                {accepting && !hinted && (
                  <Button size="sm" onClick={() => play()}>
                    Show move
                  </Button>
                )}
                {(complete || (accepting && ply > 0)) && (
                  <Button size="sm" onClick={() => setReplay(firstMiss ?? 0)}>
                    Review line
                  </Button>
                )}
                {complete && oneMove && !done && (
                  <Button size="sm" onClick={() => setContinuing(true)}>
                    Continue line
                  </Button>
                )}
              </>
            )}
            {(complete || reviewing) && canRetry && (
              <Button
                size="sm"
                onClick={() => {
                  setLine(newStudyLine(line.path.slice(0, retryAt), true));
                  setReplay(null);
                }}
              >
                Retry position
              </Button>
            )}
            {(complete || (!due && !reviewing && accepting)) && (
              <Button
                variant={complete ? 'primary' : 'secondary'}
                className="w-full"
                onClick={lastCard ? finish : next}
              >
                {lastCard ? 'Finish review' : due ? 'Next position' : 'Next line'}
              </Button>
            )}
          </div>
          <p className="border-t-2 border-black pt-3 text-sm">
            Right first time · {correct} / {attempts.length}
          </p>
        </div>
      </Panel>
    </div>
  );
}
