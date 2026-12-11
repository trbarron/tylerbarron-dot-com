// Parses an imported PGN off the main thread, so a big Chessbook export
// doesn't freeze the page. See parseOffThread().

import { PgnError, parsePgn } from './pgnTree';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<string>) => void) | null;
  postMessage: (message: unknown) => void;
};

scope.onmessage = (e) => {
  try {
    scope.postMessage({ ok: true, parsed: parsePgn(e.data) });
  } catch (err) {
    scope.postMessage({ ok: false, message: err instanceof PgnError ? err.message : 'Couldn’t read that PGN.' });
  }
};
