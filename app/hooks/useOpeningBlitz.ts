import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DownloadProgress } from '~/utils/chess/maia/maiaEngine';
import type { BlitzEngines } from '~/utils/openingBlitz/engines';
import { gradeOffBook, pickDeviation, topMove } from '~/utils/openingBlitz/deviation';
import { formatLine, newId } from '~/utils/openingBlitz/pgnTree';
import { buildIndex, openingBranches, pathTo, pickOpponentEdge, type PathStep } from '~/utils/openingBlitz/scheduler';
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
} from '~/utils/openingBlitz/run';
import type { RepertoireStore } from '~/utils/openingBlitz/storage';
import {
  CLOCK_SECONDS,
  DEVIATION_RATE,
  RESET_ANIMATION_MS,
  type DrillConfig,
  type PositionKey,
  type Repertoire,
  type RunLog,
  type RunResult,
} from '~/utils/openingBlitz/types';

export type EngineStatus = 'off' | 'loading' | 'ready' | 'failed';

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

/** Load Maia and Stockfish when this run needs them. */
function useEngines(config: DrillConfig, timed: boolean) {
  const needMaia = timed && (config.maiaWeighting || config.deviations);
  const needStockfish = timed && config.deviations;
  const engines = useRef<BlitzEngines | null>(null);
  const [status, setStatus] = useState<EngineStatus>(needMaia ? 'loading' : 'off');
  const [download, setDownload] = useState<DownloadProgress | null>(null);

  useEffect(() => {
    if (!needMaia) return;
    let cancelled = false;
    let created: BlitzEngines | null = null;
    import('~/utils/openingBlitz/engines')
      .then(async ({ BlitzEngines }) => {
        if (cancelled) return;
        created = new BlitzEngines({ maia: true, stockfish: needStockfish, onProgress: setDownload });
        await created.ready();
        if (cancelled) return;
        engines.current = created;
        setStatus('ready');
      })
      .catch(() => !cancelled && setStatus('failed'));
    return () => {
      cancelled = true;
      created?.terminate();
      engines.current = null;
    };
  }, [needMaia, needStockfish]);

  return { engines, status, download };
}

/**
 * One run of the drill: picks lines, plays the opponent, runs the shot clock,
 * and asks the engines when the run uses them. The moves themselves are the
 * state transitions in ~/utils/openingBlitz/run.
 */
export function useOpeningBlitz({ rep, config, store, review, onFinish }: Options) {
  const timed = !review;
  const opts: RunOptions = useMemo(
    () => ({ timed, clockMs: CLOCK_SECONDS * 1000, maxPlayerMoves: review ? 1 : Infinity }),
    [timed, review],
  );
  const index = useMemo(() => buildIndex(rep, review ? null : config.branches), [rep, review, config.branches]);
  const branches = useMemo(() => openingBranches(rep), [rep]);
  const { engines, status: engineStatus, download } = useEngines(config, timed);
  const engineReady = engineStatus === 'ready' || engineStatus === 'off' || engineStatus === 'failed';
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
      const from = index.starts[Math.floor(Math.random() * index.starts.length)];
      start = { ...from, label: familyLabel(branches, rootFen, from.path), deviateAt };
    }
    return startLine(s, rep, start, opts, Date.now());
  };

  // The run's log entry: written when it starts and again when it ends; its answers as they come.
  const runLog = useRef<RunLog | null>(null);
  const answersLogged = useRef(0);

  // Start: practice history first, and the engines if the run uses them.
  const begin = useEffectEvent((stats: Awaited<ReturnType<RepertoireStore['getStats']>>) => {
    runLog.current = {
      id: newId(),
      repertoireId: rep.id,
      startedAt: Date.now(),
      endedAt: null,
      timed,
      review: review ?? null,
      config,
      engines: engineStatus === 'ready' ? 'ready' : engineStatus === 'failed' ? 'failed' : 'off',
      result: null,
    };
    void store.putRun(runLog.current).catch(() => {});
    setState(nextLine(newRun(stats)));
  });
  useEffect(() => {
    if (!engineReady) return;
    let cancelled = false;
    store
      .getStats(rep.id)
      .catch(() => ({}))
      .then((stats) => !cancelled && begin(stats));
    return () => {
      cancelled = true;
    };
  }, [engineReady, store, rep.id]);

  const status = state?.status;
  const line = state?.line;

  // Each answer is saved as it's given (and a timed run's stats with it), so leaving mid-run loses nothing.
  const answers = state?.answers;
  const stats = state?.stats;
  useEffect(() => {
    const run = runLog.current;
    if (!run || !answers || answers.length <= answersLogged.current) return;
    const fresh = answers.slice(answersLogged.current);
    answersLogged.current = answers.length;
    void store.addAnswers(run, fresh).catch(() => {});
    if (run.timed && stats) void store.putStats(run.repertoireId, stats).catch(() => {});
  }, [answers, stats, store]);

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
          if (isCurrent())
            setState((s) =>
              s?.line === line && s.status === 'opponent' ? opponentDeviated(s, deviation.uci, opts, Date.now()) : s,
            );
          return;
        }
      }
      if (e && config.maiaWeighting && node.edges.length > 1) probs = await e.probabilities(node.fen, config.elo);
    } catch {
      probs = undefined;
    }
    const sched = { seenThisRun: state.seenThisRun, stats: state.stats, clockMs: opts.clockMs };
    const edge = pickOpponentEdge(index, node, sched, Math.random, probs);
    if (isCurrent())
      setState((s) =>
        s?.line === line && s.status === 'opponent' ? opponentMoved(s, rep, edge, opts, Date.now()) : s,
      );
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
  const advance = useEffectEvent(() => setState((s) => (s ? afterLine(s, nextLine) : s)));
  const finish = useEffectEvent(() => {
    if (!state) return;
    const result = runResult(state);
    if (runLog.current) {
      const { misses: _misses, moveTimes: _moveTimes, ...totals } = result;
      void store.putRun({ ...runLog.current, endedAt: Date.now(), result: totals }).catch(() => {});
    }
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
    download,
    move,
    playMove,
    callOutOfBook,
    stop,
    outOfBookEnabled,
  };
}
