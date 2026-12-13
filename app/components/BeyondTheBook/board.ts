import { lazy } from 'react';

/**
 * One lazy board for the play and review screens. A lazy component suspends on
 * its first render even when the module is cached, so separate instances would
 * flash an empty board when a game ends.
 */
export const Chessboard = lazy(() => import('~/components/Chessboard'));
