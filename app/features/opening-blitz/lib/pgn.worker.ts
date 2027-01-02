import { PgnError, parsePgn } from './pgn-tree';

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
