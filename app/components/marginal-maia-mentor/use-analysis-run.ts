import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import type { AnalysisProgress } from '~/utils/marginal-maia-mentor/analyze';
import type { DownloadProgress, MaiaBackend, MaiaEngine } from '~/utils/chess/maia/maia-engine';
import type { StockfishPool } from '~/utils/chess/stockfish-pool';
import { isHandheld } from '~/utils/chess/maia/device';
import { trackAnalysisCancel, trackAnalysisError, trackAnalysisStart } from '~/utils/marginal-maia-mentor/tracking';
import type { AnalysisSettings, DeckStats, DrillCard, GameSource } from '~/utils/marginal-maia-mentor/types';
import { errorMessage } from '~/utils/request';

export type Stage = 'idle' | 'fetching' | 'engines' | 'analyzing' | 'saving';

const ENGINE_START_FAILED = 'Maia couldn’t start in this browser. Try again, or try another device.';
const ANALYSIS_FAILED = 'The analysis stopped unexpectedly. Try again with fewer games.';
const LEAVE_WARNING = 'Leave now? The analysis will stop and nothing will be saved.';

interface RunRequest {
  source: GameSource;
  username: string;
  max: number;
  excludeBullet: boolean;
  /** Only games played after this, when adding to a deck. */
  since?: number;
  settings: AnalysisSettings;
}

interface RunResult {
  /** Biggest miss first. */
  cards: DrillCard[];
  stats: DeckStats;
  /** Games fetched, including any skipped for having no rating. */
  gamesFetched: number;
  skippedNoRating: number;
  /** ms since epoch. */
  newestGameAt?: number;
  cancelled: boolean;
  backend?: MaiaBackend;
  seconds: number;
}

/**
 * Called with the finished analysis, while the run shows "Saving…". Throwing
 * shows the message as an error; returning a string shows it as a notice.
 */
type SaveResult = (result: RunResult) => Promise<string | void>;

export function useAnalysisRun() {
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setErrorText] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const setError = (message: string | null, detail: string | null = null) => {
    setErrorText(message);
    setErrorDetail(detail);
  };
  const [notice, setNotice] = useState<string | null>(null);
  const [gamesFetched, setGamesFetched] = useState(0);
  const [download, setDownload] = useState<DownloadProgress | null>(null);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [backend, setBackend] = useState<MaiaBackend | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const busy = stage !== 'idle';

  // Runs take minutes on a phone. If the screen locks, the browser suspends
  // the tab and the run stalls or is killed, so keep the screen on until done.
  useEffect(() => (busy ? keepScreenOn() : undefined), [busy]);

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);
  // Not while saving: saving a new deck navigates to it, and that mustn't ask.
  const blocker = useBlocker(busy && stage !== 'saving');
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(LEAVE_WARNING)) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  const start = async (request: RunRequest, save: SaveResult) => {
    setError(null);
    setNotice(null);
    setProgress(null);
    setDownload(null);
    setBackend(null);
    setGamesFetched(0);

    const controller = new AbortController();
    abortRef.current = controller;
    let maia: MaiaEngine | null = null;
    let stockfish: StockfishPool | null = null;

    // Plain variables alongside the state, which this closure can't read back.
    const mode = request.since === undefined ? 'build' : 'add';
    const startedAt = Date.now();
    let stageNow: Stage = 'idle';
    let backendNow: MaiaBackend | undefined;
    const enter = (next: Stage) => {
      stageNow = next;
      setStage(next);
    };
    trackAnalysisStart({ mode, source: request.source, gamesRequested: request.max, handheld: isHandheld() });

    try {
      enter('fetching');
      const [maiaModule, poolModule, { analyzeGames }, sources] = await Promise.all([
        import('~/utils/chess/maia/maia-engine'),
        import('~/utils/chess/stockfish-pool'),
        import('~/utils/marginal-maia-mentor/analyze'),
        import('~/utils/marginal-maia-mentor/game-sources'),
      ]);

      const fetcher = request.source === 'lichess' ? sources.fetchLichessGames : sources.fetchChessComGames;
      const fetching = fetcher(request.username, {
        max: request.max,
        excludeBullet: request.excludeBullet,
        since: request.since,
        signal: controller.signal,
        onProgress: setGamesFetched,
      });

      const startMaia = () => {
        const engine = new maiaModule.MaiaEngine({ onProgress: setDownload });
        engine.ready.then(
          (b) => {
            backendNow = b;
            setBackend(b);
          },
          () => {},
        );
        return engine;
      };
      // A new deck starts loading Maia while games are fetched. Adding to a deck
      // waits: it often finds no new games, and then there's nothing to load.
      if (request.since === undefined) maia = startMaia();
      const games = await fetching;
      setGamesFetched(games.length);
      const newestGameAt = games.reduce<number | undefined>(
        (newest, g) =>
          g.playedAt !== undefined && (newest === undefined || g.playedAt > newest) ? g.playedAt : newest,
        undefined,
      );
      const empty: RunResult = {
        cards: [],
        stats: { games: 0, positions: 0, disagreements: 0 },
        gamesFetched: games.length,
        skippedNoRating: 0,
        newestGameAt,
        cancelled: false,
        seconds: 0,
      };
      const finished = () => ({ backend: backendNow, seconds: Math.round((Date.now() - startedAt) / 1000) });
      if (games.length === 0) {
        enter('saving');
        const message = await save({ ...empty, ...finished() });
        if (message) setNotice(message);
        return;
      }

      maia ??= startMaia();

      enter('engines');
      // The model download can't be interrupted, but Cancel shouldn't have to wait for it.
      await Promise.race([maia.ready, rejectOnAbort(controller.signal)]);
      // Stockfish starts only once Maia is fully loaded. Started together on an
      // iPhone, Maia was the one refused memory, and Stockfish copes with
      // losing a worker where Maia can't.
      stockfish = poolModule.StockfishPool.forDevice();
      await Promise.race([stockfish.ready(), rejectOnAbort(controller.signal)]);

      enter('analyzing');
      const result = await analyzeGames(
        games,
        request.settings,
        { maia, stockfish },
        {
          signal: controller.signal,
          onProgress: setProgress,
        },
      );

      enter('saving');
      // Games are analyzed newest first, so even a stopped run covers the newest game.
      const message = await save({ ...empty, ...result, ...finished() });
      if (message) setNotice(message);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        trackAnalysisCancel({ mode, stage: stageNow });
      } else {
        const message = errorMessage(err);
        // `enter` updates stageNow from a closure, which TypeScript's narrowing can't see.
        const at = stageNow as Stage;
        const friendly = at === 'engines' ? ENGINE_START_FAILED : at === 'analyzing' ? ANALYSIS_FAILED : null;
        if (friendly) setError(friendly, message);
        else setError(message);
        trackAnalysisError({ mode, stage: stageNow, backend: backendNow, error: message });
      }
    } finally {
      maia?.terminate();
      stockfish?.terminate();
      abortRef.current = null;
      setStage('idle');
    }
  };

  return {
    stage,
    busy,
    error,
    errorDetail,
    notice,
    setError,
    setNotice,
    gamesFetched,
    download,
    progress,
    backend,
    start,
    cancel: () => abortRef.current?.abort(),
  };
}

export type AnalysisRun = ReturnType<typeof useAnalysisRun>;

/**
 * Hold a screen wake lock until the returned function is called. The browser
 * drops the lock whenever the page is hidden, so it's taken again on return.
 * A no-op where the Wake Lock API is missing (iOS before 16.4).
 */
function keepScreenOn(): () => void {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return () => {};
  let sentinel: WakeLockSentinel | null = null;
  let stopped = false;
  const acquire = () => {
    if (stopped || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(
      (s) => {
        if (stopped) void s.release();
        else sentinel = s;
      },
      () => {}, // Denied (e.g. battery saver): the run just goes without it.
    );
  };
  document.addEventListener('visibilitychange', acquire);
  acquire();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', acquire);
    void sentinel?.release();
  };
}

function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const abort = () => reject(new DOMException('Cancelled', 'AbortError'));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}
