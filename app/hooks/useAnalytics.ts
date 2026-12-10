import { useEffect } from 'react';
import { trackNotFound } from '~/utils/analytics';

/**
 * A GA4 page view on load and whenever the path or query changes. Keyed on
 * path + query rather than the location object: same-URL navigations (e.g.
 * Chesser Guesser's navigate(".") to load the next position) get a new
 * location key and would log a duplicate view.
 */
export function usePageViews(enabled: boolean, pathname: string, search: string) {
  useEffect(() => {
    if (!enabled) return;
    const { gtag } = window;
    if (typeof gtag !== 'function') return;
    gtag('event', 'page_view', {
      page_location: window.location.href,
      page_title: document.title,
    });
  }, [enabled, pathname, search]);
}

/** Report a 404 for `path` (default: the address bar) once it is shown. */
export function useTrackNotFound(enabled: boolean, path?: string) {
  useEffect(() => {
    if (!enabled) return;
    trackNotFound(path ?? window.location.pathname + window.location.search);
  }, [enabled, path]);
}
