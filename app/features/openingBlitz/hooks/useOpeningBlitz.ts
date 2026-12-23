import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { useBlitzEngines } from './useBlitzEngines';
import { useBlitzRunLog } from './useBlitzRunLog';
import { gradeOffBook, pickDeviation, topMove } from '../lib/deviation';
import { pickByFrequency, pickFrequencyStart } from '../lib/frequencies';
import { formatLine } from '../lib/pgnTree';
import { buildIndex, openingBranches, pathTo, pickOpponentEdge, type PathStep } from '../lib/scheduler';
import {
  calledOutOfBook,
  afterLine,
  endRun,
  graded,
  newRun,
  opponentDeviated,
  opponentMoved,
  playerMoved,
  runResult,
  sanOf,
  startLine,
  timedOut,
  wantsDeviation,
  withTopReply,
  type LineStart,
  type RunOptions,
  type RunState,
} from '../lib/run';
import type { RepertoireStore } from '../lib/storage';
import {
  CLOCK_SECONDS,
  DEVIATION_RATE,
  RESET_ANIMATION_MS,
  type DrillConfig,
  type PositionKey,
  type Repertoire,
  type PositionStats,
  type RunResult,
} from '../lib/types';

interface Options {
  rep: Repertoire;
  config: DrillConfig;
  store: RepertoireStore;
  /** Practice misses: just these positions, one move each, untimed. */
  review?: PositionKey[];
  onFinish: (result: RunResult) => void;
}

/** Pause before the opponent replies, and before its first move of a line. */
const REPLY_DELAY_MS = 150;
const OPENING_DELAY_MS = RESET_ANIMATION_MS + 150;
/** Pause between lines: longer after a miss, to read the answer. */
const NEXT_LINE_MS = 500;
const NEXT_LINE_AFTER_MISS_MS = 1800;

/** The label of the opening family a line belongs to. */
function familyLabel(branches: { id: string; label: string }[], startFen: string, steps: PathStep[]): string {
  const ucis = steps.map((s) => s.uci).join(' ');
  const branch = branches.find((b) => ucis === b.id || ucis.startsWith(`${b.id} `));
  if (branch) return branch.label;
  if (!steps.length) return 'From move 1';
  const sans = steps.slice(0, 2).map((s) => s.san);
  return formatLine(startFen, sans);
}

/**
 * One run of the drill: picks lines, plays the opponent, runs the shot clock,
 * and asks the engines when the run uses them. The moves themselves are the
 * state transitions in ../lib/run.
 */
export function useOpeningBlitz({ rep, config, store, review, onFinish }: Options) {
  const timed = !review;
  const opts: RunOptions = useMemo(
    () => ({ timed, clockMs: CLOCK_SECONDS * 1000, maxPlayerMoves: review ? 1 : Infinity }),
    [timed, review],
  );
  const index = useMemo(() => buildIndex(rep, review ? null : config.branches), [rep, review, config.branches]);
  const branches = useMemo(() => openingBranches(rep), [rep]);
  const { engines, status: engineStatus, download, weights, missingData } = useBlitzEngines(config, timed, index);
  const engineReady = engineStatus !== 'loading';
  const [state, setState] = useState<RunState | null>(null);

  const outOfBookEnabled = timed && config.deviations && engineStatus === 'ready';
  const nextLine = (s: RunState): RunState => {
    const rootFen = rep.nodes[rep.rootKey].fen;
    const deviateAt = outOfBookEnabled && Math.random() < DEVIATION_RATE ? Math.floor(Math.random() * 3) : null;
    let start: LineStart;
    if (review) {
      const key = review[s.linesCompleted];
      if (!key) return endRun(s);
      const path = pathTo(index, key);
      start = { key, path, label: familyLabel(branches, rootFen, path), deviateAt: null };
    } else {
      const from = weights
        ? pickFrequencyStart(index, weights, Math.random)
        : index.starts[Math.floor(Math.random() * index.starts.length)];
      start = { ...from, label: familyLabel(branches, rootFen, from.path), deviateAt };
    }
    return startLine(s, rep, start, opts, Date.now());
  };

  const log = useBlitzRunLog(store, rep, state?.answers);
  const begin = useEffectEvent((stats: PositionStats) => {
    if (engineStatus === 'loading') return;
    log.start({ repertoireId: rep.id, timed, review: review ?? null, config, engines: engineStatus });
    setState(nextLine(newRun(stats)));
  });
  useEffect(() => {
    if (!engineReady) return;
    let cancelled = false;
    void store
      .getStats(rep.id)
      .catch(() => ({}))
      .then((stats) => !cancelled && begin(stats));
    return () => {
      cancelled = true;
    };
  }, [engineReady, store, rep.id]);

  const status = state?.status;
  const line = state?.line;

  // The opponent's turn.
  const opponentTurn = useEffectEvent(async (isCurrent: () => boolean) => {
    if (!state || !line?.key) return;
    const node = rep.nodes[line.key];
    const e = engineStatus === 'ready' ? engines.current : null;
    let probs: Record<string, number> | undefined;
    try {
      if (e && wantsDeviation(line)) {
        const deviation = pickDeviation(
          await e.predict(node.fen, config.elo),
          node.edges.map((x) => x.uci),
        );
        if (deviation) {
          const now = Date.now();
          if (isCurrent())
            setState((s) =>
              s?.line === line && s.status === 'opponent' ? opponentDeviated(s, deviation.uci, opts, now) : s,
            );
          return;
        }
      }
      if (e && node.edges.length > 1 && (weights ? !weights[node.key] : config.maiaWeighting)) {
        probs = await e.probabilities(node.fen, config.elo);
      }
    } catch {
      probs = undefined;
    }
    const sched = { seenThisRun: state.seenThisRun, stats: state.stats, clockMs: opts.clockMs };
    const edge = weights
      ? pickByFrequency(node.edges, weights[node.key] ?? probs, Math.random)
      : pickOpponentEdge(index, node, sched, Math.random, probs);
    const now = Date.now();
    if (isCurrent())
      setState((s) => (s?.line === line && s.status === 'opponent' ? opponentMoved(s, rep, edge, opts, now) : s));
  });
  useEffect(() => {
    if (status !== 'opponent') return;
    let current = true;
    const id = setTimeout(
      () => void opponentTurn(() => current),
      line?.opponentMoves ? REPLY_DELAY_MS : OPENING_DELAY_MS,
    );
    return () => {
      current = false;
      clearTimeout(id);
    };
  }, [status, line]);

  // The shot clock.
  const deadline = state?.deadline ?? null;
  useEffect(() => {
    if (deadline === null) return;
    const id = setTimeout(
      () => setState((s) => (s && s.deadline === deadline ? timedOut(s, rep) : s)),
      Math.max(0, deadline - Date.now()),
    );
    return () => clearTimeout(id);
  }, [deadline, rep]);

  // Grading a reply to a deviation.
  const grade = useEffectEvent(async (isCurrent: () => boolean) => {
    if (!line?.reply || !line.deviation) return;
    const scores = await engines.current?.scores(line.deviation.fen);
    const result = scores ? gradeOffBook(scores, line.reply.uci) : null;
    if (isCurrent()) setState((s) => (s?.line === line ? graded(s, result) : s));
  });
  useEffect(() => {
    if (status !== 'grading') return;
    let current = true;
    const id = setTimeout(() => void grade(() => current), 0);
    return () => {
      current = false;
      clearTimeout(id);
    };
  }, [status, line]);

  // Between lines, and the end.
  const advance = useEffectEvent(() => {
    if (!state || state.status !== 'between') return;
    // Choose the line and read the clock once, outside React's updater.
    const next = afterLine(state, nextLine);
    setState((s) => (s === state ? next : s));
  });
  const finish = useEffectEvent(() => {
    if (!state) return;
    const result = runResult(state);
    log.finish(result);
    onFinish(result);
  });
  const missed = state?.feedback?.tone === 'bad';
  useEffect(() => {
    if (status === 'over') {
      finish();
      return;
    }
    if (status !== 'between') return;
    const id = setTimeout(advance, missed ? NEXT_LINE_AFTER_MISS_MS : NEXT_LINE_MS);
    return () => clearTimeout(id);
  }, [status, line, missed]);

  /** A move from the board or typed, in UCI with its SAN. */
  const playMove = (uci: string, san: string) => {
    const now = Date.now();
    setState((s) => (s ? playerMoved(s, rep, { uci, san }, opts, now) : s));
  };

  /** A move on the board, from-square to to-square (promotions become queens). */
  const move = (from: string, to: string) => {
    if (!state) return;
    let played;
    try {
      played = new Chess(state.line.fen).move({ from, to, promotion: 'q' });
    } catch {
      return;
    }
    playMove(played.from + played.to + (played.promotion ?? ''), played.san);
  };

  /** "Out of book": right after a deviation, a strike while still in book. */
  const callOutOfBook = () => {
    if (!state || !outOfBookEnabled) return;
    const now = Date.now();
    if (state.status === 'deviation' && state.deadline !== null && now < state.deadline) {
      const { fen } = state.line;
      void engines.current?.scores(fen).then((scores) => {
        const best = scores && topMove(scores);
        if (best) setState((s) => (s?.line === state.line ? withTopReply(s, sanOf(fen, best)) : s));
      });
    }
    if (state.status === 'deviation' || state.status === 'player') {
      setState((s) => (s ? calledOutOfBook(s, rep, now) : s));
    }
  };

  const stop = () => setState((s) => (s && s.status !== 'over' ? endRun(s) : s));

  return {
    state,
    opts,
    engineStatus,
    missingData,
    download,
    move,
    playMove,
    callOutOfBook,
    stop,
    outOfBookEnabled,
  };
}
