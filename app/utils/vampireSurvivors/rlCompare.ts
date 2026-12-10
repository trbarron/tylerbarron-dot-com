/** The point nearest `update`, if it lies within half the run's average spacing between evaluations. */
export function pointNear<T extends { update: number }>(points: T[], update: number): T | null {
  if (!points.length) return null;
  const nearest = points.reduce((best, point) =>
    Math.abs(point.update - update) < Math.abs(best.update - update) ? point : best,
  );
  const spacing = points.length > 1 ? (points[points.length - 1].update - points[0].update) / (points.length - 1) : 0;
  return Math.abs(nearest.update - update) <= spacing / 2 + 1e-9 ? nearest : null;
}
