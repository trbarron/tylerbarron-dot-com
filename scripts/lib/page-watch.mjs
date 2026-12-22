// What counts as a broken page, shared by the page checks and the journeys in
// verify-page.mjs: uncaught errors, console.error, failed same-origin
// requests and alert() dialogs.

const IGNORED_CONSOLE = [
  // Noise from the dev toolchain, not the page.
  /\[vite\]/i,
  /React DevTools/i,
  /Download the React DevTools/i,
  // Blocked on purpose: see style-src in app/utils/csp.server.ts.
  /^Loading the stylesheet 'https:\/\/giscus\.app\/default\.css' violates/,
];

/** giscus answers 404 for a page nobody has commented on yet. */
const NO_COMMENTS_YET = /^https:\/\/giscus\.app\/api\/discussions\b/;

/** Start collecting problems on `page`. Returns the (live) list. */
export function watchPage(page, origin) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    const { url } = msg.location();
    if (IGNORED_CONSOLE.some((re) => re.test(text))) return;
    if (/status of 404/.test(text) && NO_COMMENTS_YET.test(url)) return;
    // Chrome's message for a failed request doesn't say which one.
    const source = text.startsWith('Failed to load resource') ? ` ${url}` : '';
    problems.push(`console.error: ${text.slice(0, 300)}${source}`);
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && response.status() >= 400) problems.push(`HTTP ${response.status()} ${url.pathname}`);
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    const reason = request.failure()?.errorText ?? '';
    if (url.origin === origin && !/ERR_ABORTED/.test(reason))
      problems.push(`request failed: ${url.pathname} ${reason}`);
  });
  // The site reports failures with alert(); an unhandled one would block the page.
  page.on('dialog', (dialog) => {
    problems.push(`${dialog.type()}: ${dialog.message().slice(0, 300)}`);
    void dialog.dismiss().catch(() => {});
  });
  return problems;
}

/** Let client-side requests (leaderboards, data files) finish so their failures are seen. */
export const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
