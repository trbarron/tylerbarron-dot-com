export type GameMode = 'endless' | 'daily';

export type { DailyPuzzleSet, LeaderboardEntry, Puzzle as ChessPuzzle } from '~/contracts/chesserGuesser';

export interface PuzzleAttempt {
  puzzleIndex: number;
  guess: number; // centipawns
  actualEval: number; // centipawns
  score: number; // centipawns off (lower is better)
  timestamp: number;
}

export interface DailyGameState {
  username: string;
  date: string; // YYYY-MM-DD
  attempts: PuzzleAttempt[];
  totalScore: number;
  completed: boolean;
}

export interface UserStats {
  username: string;
  date: string;
  totalScore: number;
  puzzlesCompleted: number;
  bestPuzzleScore: number;
  averageAccuracy: number; // Average difference from actual eval
}

export interface EndlessModePrompt {
  show: boolean; // Deprecated, use hasShown for logic
  hasShown?: boolean;
  gamesPlayed: number;
  threshold: number;
}
