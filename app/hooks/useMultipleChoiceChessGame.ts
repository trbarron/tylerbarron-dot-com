import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { useNow } from '~/hooks/useNow';
import { usePolling } from '~/hooks/usePolling';
import { parseUci, uciArrow } from '~/utils/chess/moves';
import { getEngine, getThinkTime, isEngineTimeoutError } from '~/utils/multipleChoiceChess/stockfishEngine';
import type { CandidateMove } from '~/utils/multipleChoiceChess/moveParser';
import type { PublicGameState as GameState } from '~/utils/multipleChoiceChess/gameState.server';
import {
  choicesReady,
  NEW_SESSION,
  pollInterval,
  receive,
  refused,
  saved,
  submit,
  type Session,
} from '~/utils/multipleChoiceChess/session';

const MOVE_PAUSE = 800; // let the opponent's move be seen before our choices appear
const NOW_TICK_INTERVAL = 2000; // re-render cadence for elapsed-time displays

// Random legal moves used when the engine fails. Marked rank 0 so the server
// doesn't award points or increment rank counters — those would silently
// corrupt stats based on which random move was chosen.
function fallbackMovesFromFen(fen: string): CandidateMove[] {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return [];

  const shuffled = [...legal];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled.slice(0, 4).map((m) => ({
    uci: `${m.from}${m.to}${m.promotion ?? ''}`,
    san: m.san,
    rank: 0 as const,
  }));
}

interface UseMultipleChoiceChessGameOptions {
  gameId: string;
  playerId: string;
}

export function useMultipleChoiceChessGame({ gameId, playerId }: UseMultipleChoiceChessGameOptions) {
  const [session, setSession] = useState<Session>(NEW_SESSION);
  const [candidates, setCandidates] = useState<CandidateMove[]>([]);
  const [pickedUci, setPickedUci] = useState<string | null>(null);
  const [hoveredUci, setHoveredUci] = useState<string | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewingMoveIndex, setViewingMoveIndex] = useState<number | null>(null);
  const [modalDismissed, setModalDismissed] = useState(false);
  const { phase, game: gameState, history: moveHistory } = session;

  // The latest session, for the engine and network callbacks that outlive a render.
  const current = useRef<Session>(NEW_SESSION);
  const update = useCallback((next: Session) => {
    current.current = next;
    setSession(next);
  }, []);

  // Engine boot
  const initEngine = useCallback(() => {
    const engine = getEngine();
    engine
      .init()
      .then(() => setEngineReady(true))
      .catch((err) => setError(`Engine failed to load: ${err.message}`));
  }, []);

  const retryEngineInit = useCallback(() => {
    const engine = getEngine();
    engine.terminate();
    setError(null);
    initEngine();
  }, [initEngine]);

  useEffect(() => {
    initEngine();
  }, [initEngine]);

  const fetchState = useCallback(async (): Promise<GameState | null> => {
    try {
      // playerId is passed so the server can refresh our last_seen — that's
      // how the opponent's client detects whether we're still around.
      const res = await fetch(
        `/api/multipleChoiceChess/state?gameId=${gameId}&playerId=${encodeURIComponent(playerId)}`,
      );
      if (!res.ok) return null;
      return (await res.json()) as GameState;
    } catch {
      return null;
    }
  }, [gameId, playerId]);

  /** Offer choices for the position, unless the game has moved on or ended by the time they're ready. */
  const analyze = useCallback(
    async (fen: string) => {
      setCandidates([]);
      setPickedUci(null);
      const offer = (moves: CandidateMove[], notice?: string) => {
        const next = choicesReady(current.current, fen);
        if (next === current.current) return;
        setCandidates(moves);
        if (notice) setError(notice);
        update(next);
      };

      let unavailable = 'Engine unavailable. Showing random legal moves (unscored) so you can keep playing.';
      try {
        const moves = await getEngine().analyze(fen, getThinkTime());
        if (moves.length === 0) throw new Error('Engine returned no moves');
        return offer(moves);
      } catch (err) {
        if (isEngineTimeoutError(err)) {
          unavailable = 'Engine timed out. Showing random legal moves (unscored) so you can keep playing.';
          try {
            const engine = getEngine();
            engine.terminate();
            await engine.init();
            const recovered = await engine.analyze(fen, getThinkTime());
            if (recovered.length > 0) return offer(recovered, 'Engine was slow, but recovered. Please choose a move.');
          } catch {
            // fall through to random moves
          }
        }
      }

      const moves = fallbackMovesFromFen(fen);
      if (moves.length > 0) offer(moves, unavailable);
      else setError('No legal moves available. The game may be over.');
    },
    [update],
  );

  /** Ask the server where the game is, and act on what's new. Returns false when it didn't answer. */
  const sync = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      const game = await fetchState();
      if (!game) return false;
      if (signal?.aborted) return true;
      const before = current.current;
      const next = receive(before, game);
      if (next === before) return true;
      update(next);
      if (next.phase === 'my_thinking' && next.lastUpdated !== before.lastUpdated)
        setTimeout(() => void analyze(game.fen), next.history.length > before.history.length ? MOVE_PAUSE : 0);
      return true;
    },
    [fetchState, update, analyze],
  );

  const pick = useCallback(
    async (move: CandidateMove) => {
      const before = current.current;
      const sending = submit(before, move);
      if (sending === before) return;
      setPickedUci(move.uci);
      setHoveredUci(null);
      setViewingMoveIndex(null);
      update(sending);

      try {
        const res = await fetch('/api/multipleChoiceChess/move', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            game_id: gameId,
            player_id: playerId,
            move: move.uci,
            rank: move.rank,
            choices: candidates.map((c) => c.uci),
          }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? 'Move rejected');
        update(saved(current.current));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to submit move');
        setPickedUci(null);
        update(refused(current.current, before));
      }
      // Either way the phase changed, so polling asks again at once.
    },
    [gameId, playerId, candidates, update],
  );

  // Kept up while the tab is hidden: our polls are our last_seen, and an
  // opponent can claim a win once they stop.
  usePolling((signal) => sync(signal), pollInterval(phase), { whileHidden: true });

  // Boot once engine is ready
  useEffect(() => {
    if (!engineReady) return;
    const controller = new AbortController();
    void sync(controller.signal).then((found) => {
      if (!found && !controller.signal.aborted)
        setError('Game not found. The link may be invalid or the game expired.');
    });
    return () => controller.abort();
  }, [engineReady, sync]);

  // Keyboard navigation through history
  useEffect(() => {
    if (moveHistory.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowDown') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      e.preventDefault();
      setViewingMoveIndex((prev) => {
        const lastIdx = moveHistory.length - 1;
        if (e.key === 'ArrowDown') return null;
        if (e.key === 'ArrowLeft') {
          if (prev === null) return lastIdx;
          return Math.max(0, prev - 1);
        }
        if (prev === null) return null;
        return prev >= lastIdx ? null : prev + 1;
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moveHistory.length]);

  // Tick `now` while the game is in a state where elapsed-time matters
  // (waiting opponent or opponent's turn) so abandonment banners update.
  const now = useNow(phase === 'opp_turn' || phase === 'waiting_opponent' ? NOW_TICK_INTERVAL : null);

  const claimWin = useCallback(async () => {
    if (!gameState) return;
    try {
      const res = await fetch('/api/multipleChoiceChess/claimWin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game_id: gameId, player_id: playerId }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to claim win');
      }
      await sync();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to claim win');
    }
  }, [gameState, gameId, playerId, sync]);

  const resign = useCallback(async () => {
    if (!gameState) return;
    try {
      const res = await fetch('/api/multipleChoiceChess/resign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game_id: gameId, player_id: playerId }),
      });
      if (!res.ok) throw new Error('Failed to resign');
      await sync();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resign');
    }
  }, [gameState, gameId, playerId, sync]);

  const color: 'white' | 'black' = gameState?.you ?? 'white';

  // Opponent inactivity: null when not applicable (no opponent yet, game over,
  // or it's our turn). Otherwise ms since their last poll.
  const opponentInactiveMs = (() => {
    if (!gameState) return null;
    if (gameState.status !== 'active') return null;
    if (gameState.turn === color) return null; // our turn — they can be idle
    const oppLastSeen = color === 'white' ? gameState.black_last_seen : gameState.white_last_seen;
    if (!oppLastSeen) return null;
    return Math.max(0, now - oppLastSeen);
  })();

  const displayedFen =
    viewingMoveIndex !== null
      ? (moveHistory[viewingMoveIndex]?.fenAfter ?? gameState?.fen ?? 'start')
      : (gameState?.fen ?? 'start');

  // Any move heard about this visit; none is highlighted after a reload.
  const shown = moveHistory[viewingMoveIndex ?? moveHistory.length - 1];
  const displayedLastMove = useMemo((): [string, string] | undefined => {
    if (!shown) return undefined;
    const { from, to } = parseUci(shown.uci);
    return [from, to];
  }, [shown]);

  const hoverShapes = hoveredUci && viewingMoveIndex === null ? [uciArrow(hoveredUci, 'blue')] : [];

  return {
    phase,
    gameState,
    candidates,
    pickedUci,
    hoveredUci,
    error,
    moveHistory,
    viewingMoveIndex,
    modalDismissed,
    color,
    displayedFen,
    displayedLastMove,
    hoverShapes,
    setHoveredUci,
    setViewingMoveIndex,
    setModalDismissed,
    pick,
    resign,
    retryEngineInit,
    engineReady,
    opponentInactiveMs,
    claimWin,
  };
}
