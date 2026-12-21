// The Content-Security-Policy sent with every document.
//
// Caveats, all load-bearing:
// - 'unsafe-inline': React Router's hydration script and the gtag bootstrap
//   are inline. Tightening to nonces would require plumbing one through
//   root.tsx and entry.server.tsx, and would stop pages being cached at the edge.
// - 'wasm-unsafe-eval': Stockfish and onnxruntime-web compile WASM. It allows
//   that and nothing else: no eval(), no new Function().
// - 'unsafe-eval', on the Maia page only: onnxruntime-web's WebGPU build
//   generates functions with `new Function`, in a worker that inherits the
//   policy of the document that started it. See EVAL_PAGES.
// - blob: workers: Stockfish bootstraps from a Blob URL (it importScripts the
//   unpkg-hosted engine), and Timer.tsx uses a blob worker. Maia Drills' worker
//   does the same with onnxruntime-web from jsDelivr, which then imports its
//   own .mjs loader from there, hence jsDelivr in script-src.
// - The image CDN (VITE_CDN_URL) in img-src and media-src: in production it is
//   the site's own origin, but a dev server with the production .env loads
//   images from there cross-origin.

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

/** The origin getImageUrl() serves from, if one is configured. */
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
  // 'self', plus the image CDN when it is another origin.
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
      // Stockfish engine + WASM (multiple choice chess)
      'https://unpkg.com',
      // Cat tracker camera + chesser guesser puzzle APIs
      'https://nj3ho46btl.execute-api.us-west-2.amazonaws.com https://f73vgbj1jk.execute-api.us-west-2.amazonaws.com',
      // US state boundaries for the pizza map (jsdelivr). The pizza datasets
      // themselves are same-origin now (/images/pizza/*), so they need no grant.
      'https://cdn.jsdelivr.net',
      // Maia Drills: players' games, and the Maia model. Hugging Face answers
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
