// Bombadil specification for Marginal Maia Mentor (/marginal-maia-mentor).
//
//   npm run bombadil -- maia-drills               (scratch Redis + dev server, 2 minutes)
//   npm run bombadil -- maia-drills --time-limit 10m
//
// Explores the deck builder form, favorite decks list, deck overview, active
// drill session (making legal moves, retries, answer reveal, deck cleared,
// reset confirmation, review mode), and reloads against a seeded 3-card deck in
// scratch Redis (no live Lichess/Chess.com API calls). Feature notes:
// .claude/skills/verify-page/features/maia-drills.md

import { always, eventually } from '@antithesishq/bombadil';
import { isAction } from '@antithesishq/bombadil/actions';
import { actions, extract, registerCustomAction, weighted } from '@antithesishq/bombadil/browser';
import { back, inputs, reload, scroll } from '@antithesishq/bombadil/browser/defaults/actions';
import { inFeature, wait } from './shared.ts';

// Shared page-health and UI invariants (re-exported by name so --no-scroll picks them up).
export {
  buttonsKeepReadableContrast,
  noConsoleErrors,
  noHorizontalOverflow,
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from './shared.ts';

/** Known moves for the 3 seeded cards (keyed by panel move label) so Bombadil can solve & miss cards directly. */
const SEEDED_MOVES: Record<string, { target: [string, string]; played: [string, string] }> = {
  '4.': { target: ['f3', 'g5'], played: ['b1', 'c3'] },
  '3…': { target: ['g7', 'g6'], played: ['g8', 'f6'] },
  '5.': { target: ['c2', 'c3'], played: ['h2', 'h3'] },
};

/** Snapshot of Marginal Maia Mentor's visible UI state. */
const md = extract((state) => {
  const doc = state.document;
  const win = state.window;
  const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? null;

  // Build form state.
  const tabs = Array.from(doc.querySelectorAll('main [role="tab"]'));
  const selectedTabs = tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length;
  const usernameInput = doc.querySelector('main #md-username');
  const usernameVal = usernameInput instanceof HTMLInputElement ? usernameInput.value.trim() : '';

  // Avoid clicking buttons that trigger live Lichess/Chess.com fetches.
  const blockedRects = Array.from(doc.querySelectorAll('main button'))
    .filter((b) => {
      const label = (text(b) ?? '').toLowerCase();
      if (label === 'add new games') return true;
      if (label === 'find my errors' && usernameVal.length > 0) return true;
      return false;
    })
    .map((b) => b.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }));

  // Drill state.
  const drillCounter = Array.from(doc.querySelectorAll('main span'))
    .map(text)
    .find((t) => /^\d+\/\d+ this session · \d+\/\d+ solved$/.test(t ?? ''));
  const counterMatch = drillCounter?.match(/^(\d+)\/(\d+) this session · (\d+)\/(\d+) solved$/);

  const panelTitle = Array.from(doc.querySelectorAll('main h2, main h3, main div, main span'))
    .map(text)
    .find((t) => /^(white|black) to play · move \d+[.…]$/.test(t ?? ''));
  const titleMatch = panelTitle?.match(/^(white|black) to play · move (\d+[.…])$/);

  const wrap = doc.querySelector('main .cg-wrap');
  const boardOrientation = wrap?.className.includes('orientation-black')
    ? 'black'
    : wrap?.className.includes('orientation-white')
      ? 'white'
      : null;

  const showAnswerVisible = Array.from(doc.querySelectorAll('main button')).some((b) => text(b) === 'Show answer');
  const checkingMove = (doc.querySelector('main')?.textContent ?? '').includes('Checking your move with Stockfish');
  const deckCleared = (doc.querySelector('main')?.textContent ?? '').includes('Deck cleared');

  // Deck view progress bar ("Solved ... 2 / 3").
  const deckViewProgress = Array.from(doc.querySelectorAll('main span'))
    .map(text)
    .find((t) => /^\d+\s*\/\s*\d+$/.test(t ?? ''));
  const deckProgMatch = deckViewProgress?.match(/^(\d+)\s*\/\s*(\d+)$/);

  const hasFavoriteLink = !!doc.querySelector('main a[href*="deck="]');
  return {
    tabCount: tabs.length,
    selectedTabs,
    hasFavoriteLink,
    blockedRects,
    sessionCorrect: counterMatch ? Number(counterMatch[1]) : null,
    sessionAttempted: counterMatch ? Number(counterMatch[2]) : null,
    solved: counterMatch ? Number(counterMatch[3]) : null,
    totalCards: counterMatch ? Number(counterMatch[4]) : null,
    drillTurn: (titleMatch?.[1] as 'white' | 'black' | undefined) ?? null,
    moveLabel: titleMatch?.[2] ?? null,
    boardOrientation,
    canPlayMove: showAnswerVisible && !checkingMove && boardOrientation !== null,
    checkingMove,
    deckCleared,
    deckViewSolved: deckProgMatch ? Number(deckProgMatch[1]) : null,
    deckViewTotal: deckProgMatch ? Number(deckProgMatch[2]) : null,
  };
});

// Domain properties

/** Exactly one game-source tab (Lichess or Chess.com) is selected whenever the build form is shown. */
export const exactlyOneSourceTabSelected = always(() => {
  const { tabCount, selectedTabs } = md.current;
  return tabCount === 0 || selectedTabs === 1;
});

/** In a drill, session correct <= attempted and solved stays within 0..totalCards. */
export const drillCountersConsistent = always(() => {
  const { sessionCorrect, sessionAttempted, solved, totalCards } = md.current;
  if (sessionCorrect !== null && sessionAttempted !== null) {
    if (sessionCorrect < 0 || sessionCorrect > sessionAttempted) return false;
  }
  if (solved !== null && totalCards !== null) {
    if (solved < 0 || solved > totalCards) return false;
  }
  return true;
});

/** On the deck view, progress bar solved count stays within 0..total. */
export const deckProgressWithinBounds = always(() => {
  const { deckViewSolved, deckViewTotal } = md.current;
  if (deckViewSolved === null || deckViewTotal === null) return true;
  return deckViewSolved >= 0 && deckViewSolved <= deckViewTotal;
});

/** While drilling a card, board orientation matches the panel's "white/black to play" header. */
export const drillBoardMatchesSideToMove = always(() => {
  const { drillTurn, boardOrientation } = md.current;
  return drillTurn === null || boardOrientation === null || drillTurn === boardOrientation;
});

/** "Deck cleared" only appears when every card in the deck is solved. */
export const deckClearedOnlyWhenAllSolved = always(() => {
  const { deckCleared, solved, totalCards } = md.current;
  if (!deckCleared || solved === null || totalCards === null) return true;
  return totalCards > 0 && solved === totalCards;
});

/** Move checking never hangs forever. */
export const moveCheckEventuallySettles = always(() => {
  if (!md.current.checkingMove) return true;
  return eventually(() => !md.current.checkingMove).within(10, 'seconds');
});

// Actions

/** Click inside <main>, skipping live external Lichess/Chess.com analysis buttons. */
const safeClicks = inFeature.filter((action) => {
  if (!isAction(action, 'Click')) return true;
  const { x, y } = action.Click.point;
  if (typeof x !== 'number' || typeof y !== 'number') return false;
  return !md.current.blockedRects.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
});

/** Click a square on Chessground by algebraic name ('f3', 'g5', ...) respecting board orientation. */
const playBoardMove = registerCustomAction('playBoardMove', async (doc, _win, from: string, to: string) => {
  const board = doc.querySelector('main cg-board');
  const wrap = doc.querySelector('main .cg-wrap');
  if (!board || !wrap) return;
  const rect = board.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const flipped = wrap.className.includes('orientation-black');

  const centerOf = (sq: string) => {
    const file = sq.charCodeAt(0) - 97; // 0..7
    const rank = Number(sq[1]) - 1; // 0..7
    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;
    return {
      x: rect.left + (col + 0.5) * (rect.width / 8),
      y: rect.top + (row + 0.5) * (rect.height / 8),
    };
  };

  const tap = (pt: { x: number; y: number }) => {
    const opts = { bubbles: true, cancelable: true, clientX: pt.x, clientY: pt.y, button: 0, buttons: 1 };
    board.dispatchEvent(new MouseEvent('mousedown', opts));
    board.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
  };

  tap(centerOf(from));
  tap(centerOf(to));
});

const openFavoriteDeck = registerCustomAction('openFavoriteDeck', async (doc) => {
  const link = doc.querySelector('main a[href*="deck="]');
  if (link instanceof HTMLAnchorElement) link.click();
});
const enterDeck = actions(() => (md.current.hasFavoriteLink ? [openFavoriteDeck()] : []));

const drillMoves = actions(() => {
  if (!md.current.canPlayMove || !md.current.moveLabel) return [];
  const moves = SEEDED_MOVES[md.current.moveLabel];
  if (!moves) return [];
  return [playBoardMove(moves.target[0], moves.target[1]), playBoardMove(moves.played[0], moves.played[1])];
});

export const maiaDrillsActions = weighted([
  [100, safeClicks],
  [80, drillMoves],
  [35, enterDeck],
  [25, inputs],
  [40, wait],
  [10, scroll],
  [2, reload],
  [2, back],
]);
