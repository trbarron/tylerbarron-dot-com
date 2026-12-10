// Bombadil specification for Blunder Watch (/blunder-watch).
//
//   npm run bombadil -- blunder-watch               (scratch Redis + dev server, 2 minutes)
//   npm run bombadil -- blunder-watch --time-limit 10m
//
// Bombadil explores the page by itself (clicks, typing, Space, waiting,
// reloads) and checks every state it reaches against the properties below.
// Journeys (scripts/journeys/blunder-watch.mjs) prove the paths we thought
// of; this looks for the ones we didn't. Feature notes:
// .claude/skills/verify-page/features/blunder-watch.md
//
// Each property cites its evidence: the page's own text, or the rules of chess.
// Extractors run inside the page, so they only use what they define.

import { always, eventually, next } from '@antithesishq/bombadil';
import { isAction } from '@antithesishq/bombadil/actions';
import { actions, extract, registerCustomAction, weighted } from '@antithesishq/bombadil/browser';
import { back, clicks, inputs, reload, scroll } from '@antithesishq/bombadil/browser/defaults/actions';

// The default page-health properties: no uncaught errors, rejected promises,
// console errors or HTTP error pages. (Exported by name: the defaults module
// also exports unrestricted actions, which `export *` would bring back.)
export {
  noConsoleErrors,
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from '@antithesishq/bombadil/browser/defaults/properties';

/** What the playing screen shows; nulls when it isn't on screen. Desktop layout. */
const game = extract((state) => {
  const doc = state.document;
  const win = state.window;
  const shown = (el: Element) => el.getClientRects().length > 0 && win.getComputedStyle(el).visibility !== 'hidden';
  const texts = Array.from(doc.querySelectorAll('span, p')).filter(shown);
  const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? null;
  // The score bug: a label, then its value.
  const after = (label: string) => text(texts.find((el) => text(el)?.toLowerCase() === label)?.nextElementSibling);
  const number = (value: string | null) => (value !== null && /^-?\d+$/.test(value) ? Number(value) : null);

  // The bar above the board: "WHITE TO MOVE" … "3 / 7".
  const turnEl = texts.find((el) => /^(white|black) to move$/i.test(text(el) ?? ''));
  const counter = turnEl?.parentElement
    ? Array.from(turnEl.parentElement.children)
        .map(text)
        .find((t) => /^\d+ \/ \d+$/.test(t ?? ''))
    : undefined;
  const [played, total] = counter ? counter.split('/').map((n) => Number(n)) : [null, null];
  const caught = after('caught')?.match(/^(\d+)\/(\d+)$/);

  return {
    // Which page load this is: a reload or a fresh browser starts the game over.
    load: win.performance.timeOrigin,
    turn: turnEl ? (text(turnEl)!.split(' ')[0].toLowerCase() as 'white' | 'black') : null,
    played,
    total,
    score: number(after('score')),
    caught: caught ? Number(caught[1]) : null,
    falsePositives: number(after('false pos.')),
  };
});

/** Results or "You already played today": the day's game is over in this browser. */
const finished = extract((state) => {
  const body = state.document.body?.textContent ?? '';
  return /You already played today|Game #\d+ Complete/.test(body);
});

// Properties

/**
 * "WHITE TO MOVE" beside "n / 7": after an even number of moves it's White's
 * turn, after an odd number Black's (chess).
 */
export const sideToMoveMatchesMovesPlayed = always(() => {
  const { turn, played } = game.current;
  return turn === null || played === null || turn === (played % 2 === 0 ? 'white' : 'black');
});

/** "n / 7": never more moves played than the game has. */
export const movesPlayedWithinGame = always(() => {
  const { played, total } = game.current;
  return played === null || total === null || (played >= 0 && played <= total);
});

/**
 * The rules on the page: a caught blunder earns 80, 90 or 100 points, a false
 * positive costs 30. So the score plus 30 per false positive lies between 80
 * and 100 per caught blunder, in steps of 10.
 */
export const scoreAgreesWithTally = always(() => {
  const { score, caught, falsePositives } = game.current;
  if (score === null || caught === null || falsePositives === null) return true;
  const earned = score + 30 * falsePositives;
  return earned >= 80 * caught && earned <= 100 * caught && earned % 10 === 0;
});

/** The same rules, one step at a time: the score moves by one flag's worth or not at all (or starts over at 0). */
export const scoreMovesByOneFlag = always(() => {
  const before = game.current.score;
  if (before === null) return true;
  return next(() => {
    const after = game.current.score;
    return after === null || after === before || after === 0 || [-30, 80, 90, 100].includes(after - before);
  });
});

/**
 * "Press the button whenever White blunders": a flag only counts while White's
 * move is on the board, which is when an odd number of moves has been played.
 */
export const flagsOnlyOnWhitesMoves = always(() => {
  const { played, score } = game.current;
  if (played === null || score === null) return true;
  return next(() => {
    const now = game.current;
    return now.score === null || now.score === score || now.played !== played || played % 2 === 1;
  });
});

/**
 * One flag per move (usePlayback: "they get one flag per move", and the button
 * locks): once the score changes during a move, it holds until the move ends.
 * A reload starts a new game, whose first move is a different move.
 */
export const oneFlagPerMove = always(() => {
  const { load, played, score } = game.current;
  if (played === null || score === null) return true;
  return next(() => {
    const now = game.current;
    if (now.load !== load || now.played !== played || now.score === null || now.score === score) return true;
    const flagged = now.score;
    return always(() => {
      const later = game.current;
      return later.load !== load || later.played !== played || later.score === null || later.score === flagged;
    }).within(3, 'seconds');
  });
});

/**
 * "The game plays out automatically in front of you": a game in progress
 * reaches its next move. The slowest move shows for 3.5 s (pacing.ts).
 */
export const gameKeepsPlaying = always(() => {
  const { played, total } = game.current;
  if (played === null || total === null || played >= total) return true;
  return eventually(() => game.current.played !== played).within(6, 'seconds');
});

// Actions

/** The page's <main>: the feature, without the site's navbar and footer (whose color controls would soak up clicks). */
const main = extract((state) => {
  const rect = state.document.querySelector('main')?.getBoundingClientRect();
  return rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null;
});
const inMain = clicks.filter((action) => {
  if (!isAction(action, 'Click')) return true;
  const { x, y } = action.Click.point;
  const rect = main.current;
  return (
    rect !== null &&
    typeof x === 'number' &&
    typeof y === 'number' &&
    x >= rect.left &&
    x <= rect.right &&
    y >= rect.top &&
    y <= rect.bottom
  );
});

/** Space flags the current move, as the page says. */
const space = actions(() => (game.current.played !== null ? [{ PressKey: { code: 32 } }] : []));

/** Let the game play on. */
const wait = actions(() => ['Wait']);

/**
 * Another visitor: the day's game can be played once per browser, so after it
 * the only way to keep exploring is a fresh browser. Clears this one and reloads.
 */
const anotherVisitor = registerCustomAction('anotherVisitor', async (_document, window) => {
  window.localStorage.clear();
  window.location.reload();
});
const freshBrowser = actions(() => (finished.current ? [anotherVisitor()] : []));

export const blunderWatchActions = weighted([
  [100, inMain],
  [60, space],
  [40, inputs],
  [60, wait],
  [10, scroll],
  // Rare: a reload restarts the game, and a game takes about 15 seconds.
  [1, reload],
  [1, back],
  [20, freshBrowser],
]);
