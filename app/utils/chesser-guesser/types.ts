export type GameMode = 'endless' | 'daily';

export type { DailyPuzzleSet, LeaderboardEntry, Puzzle as ChessPuzzle } from '~/contracts/chesser-guesser';

interface PuzzleAttempt {
  puzzleIndex: number;
  guess: number; // centipawns
  actualEval: number; // centipawns
  score: number; // centipawns off (lower is better)
}

export interface DailyGameState {
  username: string;
  date: string; // YYYY-MM-DD
  attempts: PuzzleAttempt[];
  totalScore: number;
  completed: boolean;
}
