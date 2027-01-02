import { RequestError, request } from '~/utils/request';

interface Guess {
  username: string;
  date: string;
  puzzleIndex: number;
  guess: number;
}

/** The guess that counts and the day's total so far. */
interface Scored {
  guess: number;
  totalScore: number;
}

/**
 * Submit a Ranked guess. If this puzzle already has one, such as when the first
 * answer was lost on the way back, that one counts and is returned instead.
 */
export async function sendGuess(body: Guess): Promise<Scored> {
  try {
    const { totalScore } = await request<{ totalScore: number }>('/api/chesser-guesser/submit', {
      body,
      failed: 'Couldn’t submit your guess. Try again.',
    });
    return { guess: body.guess, totalScore };
  } catch (error) {
    const saved = error instanceof RequestError && error.status === 409 ? error.body?.saved : undefined;
    if (saved) return saved as Scored;
    throw error;
  }
}
