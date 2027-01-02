import { useEffect, useRef, type RefObject } from 'react';
import themeStyles from '~/styles/giscus-theme.css?url';

// giscus config. The repo + node IDs are public (they ship in the page markup).
// repo-id and category-id come from https://giscus.app after enabling GitHub
// Discussions on the repo and installing the giscus app (https://github.com/apps/giscus).
const GISCUS_REPO = 'trbarron/tylerbarron-dot-com';
const GISCUS_REPO_ID = 'R_kgDOMxfZIw';
const GISCUS_CATEGORY = 'Announcements';
const GISCUS_CATEGORY_ID = 'DIC_kwDOMxfZI84C_D2w';
const GISCUS_SCRIPT = 'https://giscus.app/client.js';

interface GiscusProps {
  /** Stable term mapping a post to its discussion thread — the slug it was first published under. */
  term: string;
}

/** Recreates the giscus loader script when `term` changes, since the iframe doesn't react to SPA navigation. */
export default function Giscus({ term }: GiscusProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  useGiscusThread(containerRef, term);
  return <div ref={containerRef} className="giscus" />;
}

function useGiscusThread(containerRef: RefObject<HTMLDivElement | null>, term: string) {
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !GISCUS_CATEGORY_ID) return;

    container.innerHTML = '';
    const script = document.createElement('script');
    script.src = GISCUS_SCRIPT;
    script.async = true;
    script.crossOrigin = 'anonymous';
    // The frame, on another origin, loads this. It has to be under /assets: CloudFront
    // allows other origins there and strips the CORS headers of everything the Lambda
    // serves. Browsers don't let it load from localhost, so dev gets a stock theme.
    const theme =
      window.location.hostname === 'localhost' ? 'light' : new URL(themeStyles, window.location.origin).href;
    const attrs: Record<string, string> = {
      'data-repo': GISCUS_REPO,
      'data-repo-id': GISCUS_REPO_ID,
      'data-category': GISCUS_CATEGORY,
      'data-category-id': GISCUS_CATEGORY_ID,
      'data-mapping': 'specific',
      'data-term': term,
      'data-strict': '1',
      'data-reactions-enabled': '1',
      'data-emit-metadata': '0',
      'data-input-position': 'top',
      'data-theme': theme,
      'data-lang': 'en',
      'data-loading': 'lazy',
    };
    for (const [key, value] of Object.entries(attrs)) script.setAttribute(key, value);
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [containerRef, term]);
}
