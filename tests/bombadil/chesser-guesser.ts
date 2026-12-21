// Bombadil specification for Chesser Guesser (/chesser-guesser).
//
//   npm run bombadil -- chesser-guesser               (scratch Redis + dev server, 2 minutes)
//   npm run bombadil -- chesser-guesser --time-limit 10m
//
// Explores Endless mode, Ranked mode (seeded with 4 daily puzzles in Redis),
// Review mode, dialogs, slider inputs, and reloads. Feature notes:
// .claude/skills/verify-page/features/chesser-guesser.md

import { always, eventually } from '@antithesishq/bombadil';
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

/** Snapshot of Chesser Guesser's visible UI state. */
const cg = extract((state) => {
  const doc = state.document;
  const win = state.window;
  const shown = (el: Element | null | undefined): el is HTMLElement =>
    !!el &&
    el instanceof HTMLElement &&
    el.getClientRects().length > 0 &&
    win.getComputedStyle(el).visibility !== 'hidden';
  const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? null;
  const int = (v: string | null) => (v !== null && /^-?\d+$/.test(v) ? Number(v) : null);
  const float = (v: string | null) => (v !== null && /^[+-]?\d+(\.\d+)?$/.test(v) ? Number(v) : null);

  const divs = Array.from(doc.querySelectorAll('main div, main span, main p')).filter(shown);
  const statAbove = (label: string) => text(divs.find((el) => text(el) === label)?.previousElementSibling);
  const valueBeside = (label: string) => text(divs.find((el) => text(el) === label)?.nextElementSibling);

  // Board orientation vs "White to move" / "Black to move" badge.
  const wrap = doc.querySelector('main .cg-wrap');
  const boardOrientation = wrap?.className.includes('orientation-black')
    ? 'black'
    : wrap?.className.includes('orientation-white')
      ? 'white'
      : null;
  const turnEl = divs.find((el) => /^(White|Black) to move$/.test(text(el) ?? ''));
  const sideToMove = turnEl ? (text(turnEl)!.split(' ')[0].toLowerCase() as 'white' | 'black') : null;

  // Slider & Submit button.
  const slider = doc.querySelector('main input[type="range"]');
  const sliderVisible = shown(slider);
  const sliderValue = sliderVisible ? Number((slider as HTMLInputElement).value) : null;
  const submitBtn = Array.from(doc.querySelectorAll('main button')).find((b) =>
    /^(Submit|Loading\.\.\.|Daily Complete!)/.test(text(b) ?? ''),
  );
  // Locked while a guess is being sent, and on screen in review mode too, unlike the submit button.
  const modeSwitch = Array.from(doc.querySelectorAll('main button')).filter((b) =>
    /^(Endless|Ranked)$/i.test(text(b) ?? ''),
  );
  const submitSpans = submitBtn ? Array.from(submitBtn.querySelectorAll('span')).map(text) : [];
  const submitLabel = submitSpans[0] ?? text(submitBtn);
  const submitEval = submitSpans[1] ?? null;

  // Result / review panel.
  const yourGuess = float(valueBeside('Your Guess'));
  const actual = float(valueBeside('Actual'));
  const difference = float(valueBeside('Difference'));
  const reviewHeader = divs.find((el) => /^Puzzle #\d+ of \d+$/.test(text(el) ?? ''));
  const reviewMatch = text(reviewHeader)?.match(/^Puzzle #(\d+) of (\d+)$/);

  // Endless stats.
  const roundsPlayed = int(statAbove('Rounds Played'));
  const currentStreak = int(statAbove('Current Streak'));
  const bestStreak = int(statAbove('Best Streak'));

  // Ranked stats.
  const totalScore = int(statAbove('Total Score'));
  const completedEl = divs.find((el) => el.children.length === 0 && /^\d+\/4 Completed$/.test(text(el) ?? ''));
  const completedMatch = text(completedEl)?.match(/^(\d+)\/4 Completed$/);

  const usernameDialogOpen = !!doc.querySelector(
    'dialog[open] input[placeholder*="username" i], [role="dialog"] input[placeholder*="username" i]',
  );
  const dailyComplete = submitLabel === 'Daily Complete!';

  return {
    boardOrientation,
    sideToMove,
    sliderVisible,
    sliderValue,
    submitLabel,
    submitEval,
    sendingGuess: modeSwitch.length > 0 && modeSwitch.every((b) => b instanceof HTMLButtonElement && b.disabled),
    submitDisabled: submitBtn instanceof HTMLButtonElement ? submitBtn.disabled : null,
    yourGuess,
    actual,
    difference,
    reviewIndex: reviewMatch ? Number(reviewMatch[1]) : null,
    reviewTotal: reviewMatch ? Number(reviewMatch[2]) : null,
    roundsPlayed,
    currentStreak,
    bestStreak,
    totalScore,
    dailyCompleted: completedMatch ? Number(completedMatch[1]) : null,
    usernameDialogOpen,
    dailyComplete,
  };
});

// Domain properties

/** Board orientation always matches the "White/Black to move" badge. */
export const boardOrientationMatchesSideToMove = always(() => {
  const { boardOrientation, sideToMove } = cg.current;
  return boardOrientation === null || sideToMove === null || boardOrientation === sideToMove;
});

/** When the slider is visible and ready, the Submit button displays its exact pawn value. */
export const sliderMatchesSubmitButton = always(() => {
  const { sliderVisible, sliderValue, submitLabel, submitEval } = cg.current;
  if (!sliderVisible || sliderValue === null || submitLabel !== 'Submit' || submitEval === null) return true;
  const parsed = Number(submitEval);
  return Number.isFinite(parsed) && Math.abs(parsed - sliderValue / 100) < 0.005;
});

/** In Last Round / Review, Difference equals |Actual - Your Guess|. */
export const differenceMatchesGuessAndActual = always(() => {
  const { yourGuess, actual, difference } = cg.current;
  if (yourGuess === null || actual === null || difference === null) return true;
  return Math.abs(Math.abs(actual - yourGuess) - difference) <= 0.015;
});

/** Endless counters stay consistent: 0 <= Current Streak <= Best Streak <= Rounds Played. */
export const endlessStatsConsistent = always(() => {
  const { currentStreak, bestStreak, roundsPlayed } = cg.current;
  if (currentStreak === null || bestStreak === null || roundsPlayed === null) return true;
  return currentStreak >= 0 && currentStreak <= bestStreak && bestStreak <= roundsPlayed;
});

/** Ranked progress stays in 0..4, score is non-negative, and 4/4 disables Submit. */
export const rankedProgressConsistent = always(() => {
  const { dailyCompleted, totalScore, dailyComplete, submitDisabled } = cg.current;
  if (dailyCompleted !== null && (dailyCompleted < 0 || dailyCompleted > 4)) return false;
  if (totalScore !== null && totalScore < 0) return false;
  if (dailyComplete && submitDisabled === false) return false;
  return true;
});

/** Review mode shows 1 <= k <= m and hides the guess slider. */
export const reviewStateConsistent = always(() => {
  const { reviewIndex, reviewTotal, sliderVisible } = cg.current;
  if (reviewIndex === null || reviewTotal === null) return true;
  return reviewTotal >= 1 && reviewIndex >= 1 && reviewIndex <= reviewTotal && !sliderVisible;
});

/** Sending a guess always finishes within 15 seconds. */
export const submitEventuallySettles = always(() => {
  if (!cg.current.sendingGuess) return true;
  return eventually(() => !cg.current.sendingGuess).within(15, 'seconds');
});

// Actions

const setSlider = registerCustomAction('setSlider', async (doc, _win, value: number) => {
  const input = doc.querySelector('main input[type="range"]');
  if (!(input instanceof HTMLInputElement) || input.disabled) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, String(value));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
});

const sliderMoves = actions(() =>
  cg.current.boardOrientation !== null && cg.current.sliderVisible && !cg.current.submitDisabled
    ? [-350, -150, 0, 100, 250].map((v) => setSlider(v))
    : [],
);

const fillValidUsername = registerCustomAction('fillValidUsername', async (doc) => {
  const input = doc.querySelector('dialog[open] input, [role="dialog"] input');
  if (!(input instanceof HTMLInputElement)) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const name = `bombadil_${Math.floor(Math.random() * 100000)}`;
  setter?.call(input, name);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
});

const nameYourself = actions(() => (cg.current.usernameDialogOpen ? [fillValidUsername()] : []));

const anotherVisitor = registerCustomAction('anotherVisitor', async (_doc, win) => {
  win.localStorage.clear();
  win.location.reload();
});
const freshBrowser = actions(() => (cg.current.dailyComplete ? [anotherVisitor()] : []));

export const chesserGuesserActions = weighted([
  [150, inFeature],
  [80, sliderMoves],
  [80, nameYourself],
  [40, inputs],
  [60, wait],
  [15, scroll],
  // Rare: leaderboard reads are rate-limited to 30/min per IP and each reload fetches twice in dev.
  [1, reload],
  [1, back],
  [15, freshBrowser],
]);
