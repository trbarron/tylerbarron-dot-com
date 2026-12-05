/** The chart window on the cumulative update axis: the `size` updates ending at `end`. A null size shows every
 * update; a null end follows the latest update. */
export type RlWindow = { size: number | null; end: number | null };

/** Window sizes offered on the page, in updates. */
export const windowSizes = [250, 1000, 4000] as const;
export const defaultWindowSize = 1000;

/** Reads `?window=250|1000|4000|all&end=N`. Anything else falls back to the latest `defaultWindowSize` updates. */
export function parseWindow(params: URLSearchParams): RlWindow {
  const rawSize = params.get('window');
  const size =
    rawSize === 'all'
      ? null
      : (windowSizes as readonly number[]).includes(Number(rawSize))
        ? Number(rawSize)
        : defaultWindowSize;
  const rawEnd = params.get('end');
  const end = rawEnd !== null && /^\d{1,7}$/.test(rawEnd) ? Number(rawEnd) : null;
  return { size, end: size === null ? null : end };
}

/** Search params for a window; the defaults are left out so the plain URL shows the latest updates. */
export function windowParams(params: URLSearchParams, range: RlWindow): URLSearchParams {
  const next = new URLSearchParams(params);
  if (range.size === defaultWindowSize) next.delete('window');
  else next.set('window', range.size === null ? 'all' : String(range.size));
  if (range.end === null || range.size === null) next.delete('end');
  else next.set('end', String(range.end));
  return next;
}
