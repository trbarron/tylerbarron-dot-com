import { useRef, useEffect, useEffectEvent, useState, useCallback } from 'react';
import { useIsClient } from '~/hooks/useNow';
import { Chessground } from 'chessground';
import { Chess, type Square } from 'chess.js';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { Color, Key, Piece } from 'chessground/types';
import type { DrawShape } from 'chessground/draw';

export interface ChessboardProps {
  initialFen?: string;
  /**
   * Change this to put the pieces back on `initialFen` even when it hasn't
   * changed, e.g. a puzzle's second try. Cheaper than a new `key`, which
   * rebuilds the board and flashes it empty first.
   */
  resetKey?: string | number;
  movable?: boolean;
  viewOnly?: boolean;
  allowDrawing?: boolean;
  playableColor?: Color | 'both';
  orientation?: Color;
  /** The a–h and 1–8 labels on the rim. Read when the board is built. */
  coordinates?: boolean;
  onMove?: (from: string, to: string, fen: string) => void;
  animated?: boolean;
  animationDuration?: number;
  highlightMoves?: boolean;
  lastMove?: [string, string];
  autoShapes?: DrawShape[];
  draggable?:
    | boolean
    | {
        enabled?: boolean;
        showGhost?: boolean;
      };
  selectable?: {
    enabled?: boolean;
  };
  events?: {
    select?: (key: string) => void;
    move?: (orig: string, dest: string, capturedPiece?: unknown) => void;
    change?: () => void;
  };
  drawable?: {
    enabled?: boolean;
    visible?: boolean;
    defaultSnapToValidMove?: boolean;
    eraseOnClick?: boolean;
    onChange?: (shapes: DrawShape[]) => void;
    shapes?: DrawShape[];
    autoShapes?: DrawShape[];
  };
  ref?: React.RefObject<HTMLDivElement | Api>;
}

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const normalizeFen = (fen: string) => (fen === 'start' ? STARTING_FEN : fen);

// Generate chess squares (a1 through h8)
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];
const SQUARES = FILES.flatMap((file) => RANKS.map((rank) => `${file}${rank}`));

// Stable defaults: a fresh [] or {} on every render would look like a change to the effects below.
const NO_SHAPES: DrawShape[] = [];
const NO_EVENTS: NonNullable<ChessboardProps['events']> = {};
const NO_DRAWABLE: NonNullable<ChessboardProps['drawable']> = {};
const NO_SELECTABLE: NonNullable<ChessboardProps['selectable']> = {};

/**
 * The chessground board every chess tool uses. It's built once per mount (and
 * again only when viewOnly changes); other prop changes are applied with
 * chessground's set(), so moves animate and a drag in progress survives a parent
 * re-render. Handlers are Effect Events for the same reason.
 */
export default function Chessboard({ ref: externalRef, ...props }: ChessboardProps) {
  const internalRef = useRef<HTMLDivElement>(null);
  // Use the external ref if provided, otherwise use internal
  const ref = (externalRef as React.RefObject<HTMLDivElement>) || internalRef;
  const isClient = useChessground(ref, externalRef as React.RefObject<Api | null> | undefined, props);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div ref={ref} className={`aspect-square w-full ${!isClient ? 'min-h-[400px]' : ''}`} />
    </div>
  );
}

/** Build chessground into `ref` on the client and keep it in step with the props. Returns whether it's built yet. */
function useChessground(
  ref: React.RefObject<HTMLDivElement | null>,
  // The caller's ref, if any, also gets the chessground instance.
  apiRef: React.RefObject<Api | null> | undefined,
  {
    initialFen = 'start',
    movable = true,
    viewOnly = false,
    allowDrawing = true,
    playableColor = 'both',
    orientation = 'white',
    coordinates = true,
    onMove,
    animated = true,
    animationDuration = 200,
    highlightMoves = true,
    lastMove,
    autoShapes,
    draggable = true,
    selectable = NO_SELECTABLE,
    events = NO_EVENTS,
    drawable = NO_DRAWABLE,
    resetKey,
  }: Omit<ChessboardProps, 'ref'>,
): boolean {
  const [chess] = useState(new Chess(normalizeFen(initialFen)));
  const cgRef = useRef<Api | undefined>(undefined);
  const isClient = useIsClient();

  const shapes = autoShapes ?? drawable.autoShapes ?? NO_SHAPES;

  const calcMovable = useCallback(() => {
    if (viewOnly || !movable) return { free: false, dests: new Map() };

    const dests = new Map();
    SQUARES.forEach((s) => {
      const ms = chess.moves({ square: s as Square, verbose: true });
      if (ms.length)
        dests.set(
          s,
          ms.map((m) => m.to),
        );
    });

    return {
      free: false,
      dests,
      color: playableColor,
    };
  }, [chess, movable, playableColor, viewOnly]);

  const draggableConfig = useCallback(
    () =>
      typeof draggable === 'boolean'
        ? { enabled: draggable && !viewOnly && !!movable, showGhost: true }
        : { ...draggable, enabled: draggable.enabled && !viewOnly && !!movable },
    [draggable, viewOnly, movable],
  );

  const handleMove = useCallback(
    (orig: string, dest: string) => {
      try {
        // Auto-queen: chess.js rejects a promotion without a piece, and ignores
        // the field on every other move.
        const move = chess.move({ from: orig, to: dest, promotion: 'q' });
        if (move) {
          const newFen = chess.fen();

          cgRef.current?.set({
            fen: newFen,
            turnColor: chess.turn() === 'w' ? 'white' : 'black',
            movable: calcMovable(),
            lastMove: highlightMoves ? [orig as Key, dest as Key] : undefined,
          });

          onMove?.(orig, dest, newFen);
        }
      } catch (error) {
        console.error('Invalid move:', error);
      }
    },
    [calcMovable, chess, highlightMoves, onMove],
  );

  // Chessground's events always reach the latest handlers without re-binding.
  // A caller's events.move replaces the built-in move handling, as it always has.
  const onBoardMove = useEffectEvent((orig: Key, dest: Key, capturedPiece?: Piece) =>
    events.move ? events.move(orig, dest, capturedPiece) : handleMove(orig, dest),
  );
  const onBoardSelect = useEffectEvent((key: Key) => events.select?.(key));
  const onBoardChange = useEffectEvent(() => events.change?.());

  // Build the board once. Everything that can change later is applied by the effects below.
  useEffect(() => {
    if (!isClient || !ref.current || cgRef.current) return;

    const config: Config = {
      fen: chess.fen(),
      // Without this chessground assumes white to move, so a black-to-move
      // position can't be played.
      turnColor: chess.turn() === 'w' ? 'white' : 'black',
      orientation,
      coordinates,
      viewOnly,
      lastMove: lastMove as Key[],
      movable: calcMovable(),
      events: {
        move: (orig: Key, dest: Key, capturedPiece?: Piece) => onBoardMove(orig, dest, capturedPiece),
        select: (key: Key) => onBoardSelect(key),
        change: () => onBoardChange(),
      },
      animation: { enabled: animated, duration: animationDuration },
      highlight: { lastMove: highlightMoves, check: highlightMoves },
      draggable: draggableConfig(),
      drawable: { enabled: allowDrawing, ...drawable, autoShapes: shapes },
      selectable: selectable,
    };

    cgRef.current = Chessground(ref.current, config);

    // If external ref provided, expose the chessground instance
    if (apiRef) apiRef.current = cgRef.current;

    return () => {
      if (cgRef.current) {
        cgRef.current.destroy();
        cgRef.current = undefined;
      }
    };
    // Built once per mount; later changes go through set() below. The exceptions are viewOnly
    // (chessground only binds its mouse and touch handlers when a board is built interactive,
    // so turning viewOnly off needs a fresh board) and coordinates (drawn only at build).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isClient, ref, apiRef, viewOnly, coordinates]);

  // Position: a new FEN, last move, or reset. Setting the FEN in place lets chessground animate it.
  useEffect(() => {
    if (cgRef.current) {
      chess.load(normalizeFen(initialFen));
      cgRef.current.set({
        fen: chess.fen(),
        turnColor: chess.turn() === 'w' ? 'white' : 'black',
        movable: calcMovable(),
        lastMove: lastMove as Key[],
      });
    }
  }, [initialFen, resetKey, chess, lastMove, calcMovable]);

  // Who can move, and how.
  useEffect(() => {
    cgRef.current?.set({ viewOnly, movable: calcMovable(), draggable: draggableConfig() });
  }, [viewOnly, calcMovable, draggableConfig]);

  useEffect(() => {
    cgRef.current?.set({ orientation });
  }, [orientation]);

  useEffect(() => {
    cgRef.current?.set({
      animation: { enabled: animated, duration: animationDuration },
      highlight: { lastMove: highlightMoves, check: highlightMoves },
    });
  }, [animated, animationDuration, highlightMoves]);

  useEffect(() => {
    cgRef.current?.set({ drawable: { enabled: allowDrawing, ...drawable, autoShapes: shapes }, selectable });
    // shapes are applied on their own below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowDrawing, drawable, selectable]);

  // Arrows on their own, so a hover doesn't touch the position.
  useEffect(() => {
    cgRef.current?.set({ drawable: { autoShapes: shapes } });
  }, [shapes]);

  return isClient;
}
