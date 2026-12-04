import type { RlRun, RlRunPoint } from '~/utils/vampireSurvivors/rl.server';

/** The comparison's x axis: training updates, or game hours played in training (fair across move lengths). */
export type RunAxis = 'update' | 'hours';

export type RunAxisPoint = RlRunPoint & { x: number };

/** A run's evaluations placed on the axis. Game hours need the run's config, so runs without one have none. */
export function runPoints(run: RlRun, axis: RunAxis): RunAxisPoint[] {
  if (axis === 'update') return run.points.map((point) => ({ ...point, x: point.update }));
  const perUpdate = run.hoursPerUpdate;
  return perUpdate === null ? [] : run.points.map((point) => ({ ...point, x: point.update * perUpdate }));
}

/** The point nearest `x`, if it lies within half the run's average spacing between evaluations. */
export function pointNear<T extends { x: number }>(points: T[], x: number): T | null {
  if (!points.length) return null;
  const nearest = points.reduce((best, point) => (Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best));
  const spacing = points.length > 1 ? (points[points.length - 1].x - points[0].x) / (points.length - 1) : 0;
  return Math.abs(nearest.x - x) <= spacing / 2 + 1e-9 ? nearest : null;
}
