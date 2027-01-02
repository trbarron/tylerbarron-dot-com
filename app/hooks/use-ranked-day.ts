import { useState } from 'react';
import { useStoredValue } from '~/hooks/use-stored-value';
import { useUsername } from '~/hooks/use-username';
import { trackEvent } from '~/utils/analytics';
import { calculatePuzzleScore } from '~/utils/chesser-guesser/daily';
import { STORAGE_KEYS, parseDailyState, saveDailyState } from '~/utils/chesser-guesser/local-storage';
import type { Round } from '~/utils/chesser-guesser/rounds';
import type { ChessPuzzle, DailyPuzzleSet } from '~/utils/chesser-guesser/types';
import { getTodayDateString } from '~/utils/daily-submission';
import { errorMessage, request } from '~/utils/request';
import { sendGuess } from '~/utils/chesser-guesser/send-guess';

const PUZZLES_A_DAY = 4;
/** How long the answer stays up before the next puzzle. */
const ANSWER_MS = 2100;

interface GuessHandlers {
  onScored: (round: Round, finished: boolean) => void;
  onNextPuzzle: () => void;
}

/** Chesser Guesser's Ranked mode: loads the day's puzzles, sends guesses, and resumes a day already begun. */
export function useRankedDay() {
  // Whose puzzles these are. Set on choosing Ranked, so a game begun before midnight UTC ends on its own day.
  const [day, setDay] = useState(getTodayDateString);
  const [puzzles, setPuzzles] = useState<ChessPuzzle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The puzzle a guess was just made on: it stays on the board while the
  // guess is sent and for a moment after, then the next puzzle shows.
  const [held, setHeld] = useState<number | null>(null);

  const game = parseDailyState(useStoredValue(STORAGE_KEYS.DAILY_STATE), day);
  const savedUsername = useUsername('chesserGuesser');
  // A day begun under one name is finished under it, even if another game has changed the name since.
  const username = game?.username || savedUsername;

  const completed = game?.attempts.length ?? 0;
  const current = held ?? completed;
  const finished = game?.completed || current >= PUZZLES_A_DAY;

  const load = async () => {
    const today = getTodayDateString();
    setDay(today);
    setPuzzles([]);
    setLoading(true);
    setError(null);
    try {
      const data = await request<DailyPuzzleSet>(`/api/chesser-guesser/puzzles?date=${today}`);
      if (data.puzzles?.length !== PUZZLES_A_DAY) throw new Error('Invalid puzzle data received');
      setPuzzles(data.puzzles);
    } catch (error) {
      console.warn('Error loading daily puzzles:', error);
      setError('Couldn’t load today’s puzzles.');
    } finally {
      setLoading(false);
    }
  };

  /** Load the day's puzzles, unless they are here already. */
  const open = () => {
    if (!loading && (puzzles.length === 0 || day !== getTodayDateString())) void load();
  };

  const submitGuess = async (sent: number, { onScored, onNextPuzzle }: GuessHandlers) => {
    const puzzle = puzzles[current];
    if (!puzzle || finished) return;

    setHeld(current);
    try {
      const { guess, totalScore } = await sendGuess({ username, date: day, puzzleIndex: current, guess: sent });
      const score = calculatePuzzleScore(guess, puzzle.eval);
      setError(guess === sent ? null : 'Already submitted. Your first guess counts.');

      const isLast = current === PUZZLES_A_DAY - 1;
      saveDailyState({
        username,
        date: day,
        attempts: [...(game?.attempts ?? []), { puzzleIndex: current, guess, actualEval: puzzle.eval, score }],
        totalScore,
        completed: isLast,
      });

      trackEvent('guess_submitted', {
        game: 'chesser_guesser',
        mode: 'daily',
        error_cp: score,
        puzzle_index: current,
        score,
      });
      if (isLast) trackEvent('game_complete', { game: 'chesser_guesser', mode: 'daily', score: totalScore });

      onScored({ fen: puzzle.fen, eval: puzzle.eval, guess, mode: 'daily' }, isLast);
      if (isLast) {
        setHeld(null);
      } else {
        setTimeout(() => {
          setHeld(null);
          onNextPuzzle();
        }, ANSWER_MS);
      }
    } catch (error) {
      console.warn('Error submitting daily guess:', error);
      setError(errorMessage(error));
      setHeld(null);
    }
  };

  return {
    day,
    username,
    /** The puzzle on the board; the day's last one stays up once the day is done. */
    puzzle: puzzles[Math.min(current, puzzles.length - 1)] as ChessPuzzle | undefined,
    current,
    completed,
    finished,
    totalScore: game?.totalScore ?? 0,
    lastScore: game?.attempts.at(-1)?.score,
    loading,
    sending: held !== null,
    error,
    open,
    load,
    submitGuess,
  };
}
