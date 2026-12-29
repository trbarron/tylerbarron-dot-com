import { Suspense, lazy } from 'react';
import type { ChessboardProps } from './Chessboard';
import { Loading } from './Spinner';

/**
 * One lazy board for every page. A lazy component suspends on its first render
 * even when the module is cached, so separate instances would flash an empty
 * board when one replaces another.
 */
const Chessboard = lazy(() => import('./Chessboard'));

/** The chessboard, loaded in the browser when first shown, holding its space meanwhile. */
export default function Board(props: ChessboardProps) {
  return (
    <Suspense fallback={<Loading className="aspect-square w-full bg-gray-100">Loading board…</Loading>}>
      <Chessboard {...props} />
    </Suspense>
  );
}
