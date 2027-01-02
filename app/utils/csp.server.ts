// Load-bearing CSP caveats:
// - 'unsafe-inline': React Router hydration and gtag bootstrap are inline;
//   nonces would also prevent edge caching.
// - 'wasm-unsafe-eval': required for Stockfish and onnxruntime-web WASM.
// - 'unsafe-eval' (EVAL_PAGES only): onnxruntime-web's WebGPU build uses
//   `new Function` in a worker that inherits the document's policy.
// - blob: workers + jsDelivr in script-src: Stockfish (unpkg), timer.tsx, and
//   the Maia worker (onnxruntime-web .mjs loader from jsDelivr) bootstrap via
//   Blob URLs.
// - VITE_CDN_URL in img-src/media-src: same-origin in production, cross-origin
//   when running dev against a production .env.

/**
 * Pages whose document is allowed eval. A policy belongs to a document, not a
 * URL, so a page listed here must only ever be entered with a full page load:
 * arriving by client-side navigation would keep the previous page's stricter
 * policy and the engine would fail. Each of these routes forces that itself
 * (its clientLoader), so no link to one needs special care.
 */
const EVAL_PAGES = new Set(['/beyond-the-book', '/marginal-maia-mentor', '/opening-blitz']);

export function allowsEval(pathname: string): boolean {
  // Route matching ignores case and a trailing slash, so this does too.
  return EVAL_PAGES.has(pathname.toLowerCase().replace(/\/+$/, ''));
}

function cdnOrigin(): string {
  const url = import.meta.env.VITE_CDN_URL;
  if (!url) return '';
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

export function contentSecurityPolicy(pathname: string): string {
  const evalGrant = allowsEval(pathname) ? "'unsafe-eval'" : "'wasm-unsafe-eval'";
  const self = ["'self'", cdnOrigin()].filter(Boolean);
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${evalGrant} blob: https://www.googletagmanager.com https://unpkg.com https://cdn.jsdelivr.net https://giscus.app`,
    "worker-src 'self' blob:",
    // giscus' script also links https://giscus.app/default.css, which stays
    // blocked: its color-scheme would undo the light frame that index.css sets.
    "style-src 'self' 'unsafe-inline'",
    ['img-src', ...self, 'data: blob: https://www.googletagmanager.com https://*.google-analytics.com'].join(' '),
    "font-src 'self'",
    [
      "connect-src 'self' blob:",
      // Google Analytics (incl. regional endpoints)
      'https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com',
      // Stockfish engine + WASM
      'https://unpkg.com',
      // Cat tracker camera + chesser guesser puzzle APIs
      'https://nj3ho46btl.execute-api.us-west-2.amazonaws.com https://f73vgbj1jk.execute-api.us-west-2.amazonaws.com',
      // US state boundaries for the pizza map (jsdelivr). The pizza datasets
      // themselves are same-origin now (/images/pizza-rating/*), so they need no grant.
      'https://cdn.jsdelivr.net',
      // Marginal Maia Mentor: players' games, and the Maia model. Hugging Face answers
      // the model URL with a redirect to its storage CDN on *.hf.co.
      'https://lichess.org https://api.chess.com https://huggingface.co https://*.hf.co',
    ].join(' '),
    ['media-src', ...self].join(' '),
    'frame-src https://www.youtube.com https://giscus.app',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
