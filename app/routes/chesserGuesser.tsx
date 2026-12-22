import { useState } from 'react';
import { useNavigate, useNavigation, useLoaderData, ScrollRestoration, type LinksFunction } from 'react-router';
import { buildMeta } from '~/utils/seo';
import { trackEvent } from '~/utils/analytics';
import { fetchPosition } from '~/utils/chesserGuesser/puzzleSource.server';

export function meta() {
  return buildMeta({
    title: 'Chesser Guesser',
    description: 'Guess the engine evaluation of real chess positions — daily and unlimited modes with a leaderboard.',
    path: '/chesser-guesser',
  });
}
import { Navbar } from '~/components/Navbar';
import Footer from '~/components/Footer';

// Import new components
import { ModeSwitcher } from '~/components/ChesserGuesser/ModeSwitcher';
import { UsernameModal } from '~/components/ChesserGuesser/UsernameModal';
import { DailyProgressTracker } from '~/components/ChesserGuesser/DailyProgressTracker';
import { Leaderboard } from '~/components/ChesserGuesser/Leaderboard';
import { EndlessModePrompt } from '~/components/ChesserGuesser/EndlessModePrompt';
import { DailyCompletionMessage } from '~/components/ChesserGuesser/DailyCompletionMessage';
import { LeaderboardModal } from '~/components/ChesserGuesser/LeaderboardModal';
import { EndlessProgressTracker } from '~/components/ChesserGuesser/EndlessProgressTracker';
import GameBoard from '~/components/ChesserGuesser/GameBoard';
import MoveControls from '~/components/ChesserGuesser/MoveControls';
import ScoreDisplay from '~/components/ChesserGuesser/ScoreDisplay';

// Import utilities
import type { GameMode, ChessPuzzle, DailyPuzzleSet } from '~/utils/chesserGuesser/types';
import { calculatePuzzleScore } from '~/utils/chesserGuesser/puzzleSelection';
import { getTodayDateString } from '~/utils/chesserGuesser/seededRandom';
import {
  STORAGE_KEYS,
  parseDailyState,
  saveUsername,
  saveDailyState,
  incrementEndlessCount,
  shouldShowEndlessPrompt,
  dismissEndlessPrompt,
  saveMaxStreak,
} from '~/utils/chesserGuesser/localStorage';

import chessgroundBase from '../styles/chessground.base.css?url';
import chessgroundBrown from '../styles/chessground.brown.css?url';
import chessgroundCburnett from '../styles/chessground.cburnett.css?url';
import { useCopy } from '~/hooks/useCopy';
import { useStoredValue } from '~/hooks/useStoredValue';
import Notice from '~/components/Notice';

export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: chessgroundBase },
  { rel: 'stylesheet', href: chessgroundBrown },
  { rel: 'stylesheet', href: chessgroundCburnett },
];

type LoaderData = {
  randomFEN: string;
  evalScore: number;
  error?: string;
};

export const loader = async () => {
  try {
    const position = await fetchPosition();
    return Response.json({ randomFEN: position.fen, evalScore: position.eval });
  } catch (error) {
    console.error('Error fetching position:', error);
    return Response.json({
      randomFEN: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      evalScore: 0,
      error: 'Failed to fetch position',
    });
  }
};

/** Whose turn it is in a FEN: "White" or "Black". */
function getCurrentPlayer(fen: string) {
  return fen.split(' ')[1] === 'w' ? 'White' : 'Black';
}

const FALLBACK_PUZZLES: ChessPuzzle[] = [
  { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', eval: 50 },
  { fen: '4r1k1/pp3ppp/2p5/2b5/4PB2/2P2P2/P5PP/3R2K1 w - - 0 1', eval: -125 },
  { fen: '2r3k1/5ppp/p3p3/1p1pP3/3P4/1P2QP2/P5PP/3q2K1 w - - 0 1', eval: 280 },
  { fen: '6k1/5ppp/4p3/3pP3/3P4/5P2/6PP/6K1 b - - 0 1', eval: -15 },
];

type PuzzleHistoryEntry = {
  fen: string;
  eval: number;
  guess: number;
  timestamp: number;
  mode: GameMode;
};

export default function ChesserGuesserUnlimited() {
  const loaderData = useLoaderData<LoaderData>();
  const navigate = useNavigate();
  // Endless asks the loader for the next position; it is busy until that lands.
  const loadingNextPosition = useNavigation().state !== 'idle';
  // Whose puzzles these are. Set on choosing Ranked, so a game begun before midnight UTC ends on its own day.
  const [day, setDay] = useState(getTodayDateString);

  const [gameMode, setGameMode] = useState<GameMode>('endless');
  const [showUsernameModal, setShowUsernameModal] = useState(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);

  // Kept in localStorage; read as render input (null until hydrated).
  const username = useStoredValue(STORAGE_KEYS.USERNAME) ?? '';
  const maxStreak = Number(useStoredValue(STORAGE_KEYS.MAX_STREAK) ?? 0) || 0;
  const gamesPlayedCount = Number(useStoredValue(STORAGE_KEYS.ENDLESS_COUNT) ?? 0) || 0;
  const dailyGameState = parseDailyState(useStoredValue(STORAGE_KEYS.DAILY_STATE), day);

  const [sliderValue, setSliderValue] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lastSlider, setLastSlider] = useState(0);
  const [lastEval, setLastEval] = useState(0);

  // Daily mode
  const [dailyPuzzles, setDailyPuzzles] = useState<ChessPuzzle[]>([]);
  const [lastDailyScore, setLastDailyScore] = useState<number | undefined>(undefined);
  const [isDailyLoading, setIsDailyLoading] = useState(false);
  const [dailyError, setDailyError] = useState<string | null>(null);
  // The puzzle a guess was just made on: it stays on the board while the
  // guess is sent and for a moment after, then the next puzzle shows.
  const [heldPuzzle, setHeldPuzzle] = useState<number | null>(null);
  const completedPuzzles = dailyGameState?.attempts.length ?? 0;
  const currentPuzzleIndex = heldPuzzle ?? completedPuzzles;
  const dailyTotalScore = dailyGameState?.totalScore ?? 0;

  const [showEndlessPrompt, setShowEndlessPrompt] = useState(false);

  // Review mode
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [reviewPuzzleIndex, setReviewPuzzleIndex] = useState(0);
  const [puzzleHistory, setPuzzleHistory] = useState<PuzzleHistoryEntry[]>([]);
  const { state: copyState, copy } = useCopy();

  const isSubmitting = gameMode === 'endless' ? loadingNextPosition : heldPuzzle !== null;

  const loadDailyPuzzles = async (date: string) => {
    setDay(date);
    setDailyPuzzles([]);
    setIsDailyLoading(true);
    setDailyError(null);
    try {
      const response = await fetch(`/api/chesserGuesser/puzzles?date=${date}`);
      if (!response.ok) throw new Error(`Failed to load daily puzzles: ${response.status}`);
      const data: DailyPuzzleSet = await response.json();
      if (!data.puzzles || data.puzzles.length !== 4) throw new Error('Invalid puzzle data received');
      setDailyPuzzles(data.puzzles);
    } catch (error) {
      console.error('Error loading daily puzzles:', error);
      console.warn('Using fallback puzzles for development');
      setDailyPuzzles(FALLBACK_PUZZLES);
      setDailyError('⚠️ Using development puzzles (API unavailable)');
    } finally {
      setIsDailyLoading(false);
    }
  };

  const handleSliderChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSliderValue(Number(event.target.value));
  };

  // Switching modes leaves review mode, and Ranked loads the day's puzzles
  // the first time it opens each day.
  const switchMode = (mode: GameMode) => {
    setGameMode(mode);
    setIsReviewMode(false);
    setReviewPuzzleIndex(0);
    const today = getTodayDateString();
    if (mode === 'daily' && !isDailyLoading && (dailyPuzzles.length === 0 || day !== today))
      void loadDailyPuzzles(today);
  };

  const handleModeChange = (newMode: GameMode) => {
    if (newMode === 'daily' && !username) {
      setShowUsernameModal(true);
      return;
    }
    switchMode(newMode);
    setSliderValue(0);
    setLastSlider(0);
    setLastEval(0);
  };

  const handleUsernameSubmit = (newUsername: string) => {
    saveUsername(newUsername);
    setShowUsernameModal(false);
    switchMode('daily');
  };

  const toggleReviewMode = () => {
    const currentModeHistory = puzzleHistory.filter((p) => p.mode === gameMode);
    if (currentModeHistory.length === 0) return;
    // Entering starts at the most recent round (index 0).
    setReviewPuzzleIndex(0);
    setIsReviewMode(!isReviewMode);
  };

  const navigateReviewPuzzle = (direction: 'prev' | 'next', filteredHistory: PuzzleHistoryEntry[]) => {
    if (direction === 'prev' && reviewPuzzleIndex > 0) {
      setReviewPuzzleIndex(reviewPuzzleIndex - 1);
    } else if (direction === 'next' && reviewPuzzleIndex < filteredHistory.length - 1) {
      setReviewPuzzleIndex(reviewPuzzleIndex + 1);
    }
  };

  const copyFEN = async (fen: string) => {
    // Fallback: show the FEN so it can be copied by hand.
    if (!(await copy(fen))) alert(`Could not copy. FEN: ${fen}`);
  };

  const submitEndlessGuess = () => {
    let correctSide = false;
    if (loaderData.evalScore > 20 && sliderValue > 0) {
      correctSide = true;
    } else if (loaderData.evalScore < -20 && sliderValue < 0) {
      correctSide = true;
    } else if (loaderData.evalScore < 20 && loaderData.evalScore > -20 && sliderValue < 20 && sliderValue > -20) {
      correctSide = true;
    }

    const newStreak = correctSide ? streak + 1 : 0;
    setStreak(newStreak);
    if (newStreak > maxStreak) saveMaxStreak(newStreak);

    trackEvent('guess_submitted', {
      game: 'chesser_guesser',
      mode: 'endless',
      error_cp: Math.abs(sliderValue - loaderData.evalScore),
      correct_side: correctSide,
      streak: newStreak,
    });

    setLastEval(loaderData.evalScore / 100);
    setLastSlider(sliderValue / 100);

    // Keep the last 15 endless rounds.
    const entry = {
      fen: loaderData.randomFEN,
      eval: loaderData.evalScore,
      guess: sliderValue,
      timestamp: Date.now(),
      mode: 'endless' as GameMode,
    };
    setPuzzleHistory((prev) => [entry, ...prev].slice(0, 15));

    incrementEndlessCount();
    if (shouldShowEndlessPrompt()) setShowEndlessPrompt(true);

    void navigate('.', { replace: true });
  };

  const submitDailyGuess = async () => {
    const puzzleIndex = currentPuzzleIndex;
    const puzzle = dailyPuzzles[puzzleIndex];
    if (!puzzle || dailyGameState?.completed) return;

    setHeldPuzzle(puzzleIndex);
    const score = calculatePuzzleScore(sliderValue, puzzle.eval);

    try {
      const response = await fetch('/api/chesserGuesser/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          date: day,
          puzzleIndex,
          guess: sliderValue,
          actualEval: puzzle.eval,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
        if (response.status === 429) {
          setDailyError(errorData.error || 'Please wait a moment before submitting again.');
          setHeldPuzzle(null);
          return;
        }
        throw new Error(errorData.error || 'Failed to submit score');
      }
      setDailyError(null);

      const result = await response.json();
      const isLastPuzzle = puzzleIndex === 3;
      const game = dailyGameState ?? { username, date: day, attempts: [], totalScore: 0, completed: false };
      saveDailyState({
        ...game,
        attempts: [
          ...game.attempts,
          { puzzleIndex, guess: sliderValue, actualEval: puzzle.eval, score, timestamp: Date.now() },
        ],
        totalScore: result.totalScore,
        completed: isLastPuzzle,
      });

      trackEvent('guess_submitted', {
        game: 'chesser_guesser',
        mode: 'daily',
        error_cp: Math.abs(sliderValue - puzzle.eval),
        puzzle_index: puzzleIndex,
        score,
      });
      if (isLastPuzzle) {
        trackEvent('game_complete', {
          game: 'chesser_guesser',
          mode: 'daily',
          score: result.totalScore,
        });
      }

      setLastDailyScore(score);
      setLastEval(puzzle.eval / 100);
      setLastSlider(sliderValue / 100);

      // Keep today's four daily rounds alongside the endless ones.
      const entry = {
        fen: puzzle.fen,
        eval: puzzle.eval,
        guess: sliderValue,
        timestamp: Date.now(),
        mode: 'daily' as GameMode,
      };
      setPuzzleHistory((prev) => {
        const updated = [entry, ...prev];
        return [
          ...updated.filter((p) => p.mode === 'daily').slice(0, 4),
          ...updated.filter((p) => p.mode === 'endless'),
        ];
      });

      if (isLastPuzzle) {
        setHeldPuzzle(null);
        setShowLeaderboardModal(true);
      } else {
        // Stay past the server's 2 s submission cooldown so the next guess isn't rate-limited.
        setTimeout(() => {
          setHeldPuzzle(null);
          setSliderValue(0);
        }, 2100);
      }
    } catch (error) {
      console.error('Error submitting daily guess:', error);
      alert(error instanceof Error ? error.message : 'Failed to submit score. Please try again.');
      setHeldPuzzle(null);
    }
  };

  const submitGuess = () => {
    if (isSubmitting) return;
    if (gameMode === 'endless') submitEndlessGuess();
    else void submitDailyGuess();
  };

  const isDailyCompleted = dailyGameState?.completed || (gameMode === 'daily' && currentPuzzleIndex >= 4);

  // Filter history by current game mode
  const allModeHistory = puzzleHistory.filter((p) => p.mode === gameMode);
  const totalCount = allModeHistory.length;

  // For display, limit to most recent 15 (for endless) or 4 (for daily)
  const displayLimit = gameMode === 'endless' ? 15 : 4;
  const filteredHistory = allModeHistory.slice(0, displayLimit);

  // Calculate display number (most recent = highest number)
  const displayPuzzleNumber = totalCount - reviewPuzzleIndex;

  const reviewPuzzle = isReviewMode && filteredHistory.length > 0 ? filteredHistory[reviewPuzzleIndex] : null;
  // The day's last puzzle stays on the board once the day is done.
  const dailyFen = dailyPuzzles[Math.min(currentPuzzleIndex, dailyPuzzles.length - 1)]?.fen;
  const playFen = gameMode === 'daily' ? (dailyFen ?? loaderData.randomFEN) : loaderData.randomFEN;
  const displayFen = reviewPuzzle?.fen ?? playFen;
  const displayTurn = getCurrentPlayer(displayFen);
  const displayOrientation = displayTurn.toLowerCase() as 'white' | 'black';

  return (
    <div className="relative z-10 flex min-h-screen flex-col bg-fixed">
      <Navbar />
      <ScrollRestoration getKey={(location) => location.pathname} />
      <main className="flex-grow">
        <section className="article">
          <article className="article-card">
            <header className="article-header">
              <h1 className="article-title">Chesser Guesser</h1>
            </header>
            <div className="prose">
              {/* Mode Switcher */}
              <ModeSwitcher currentMode={gameMode} onModeChange={handleModeChange} disabled={isSubmitting} />

              {/* Endless Mode Prompt */}
              {showEndlessPrompt && gameMode === 'endless' && (
                <EndlessModePrompt
                  onTryRanked={() => {
                    dismissEndlessPrompt();
                    setShowEndlessPrompt(false);
                    handleModeChange('daily');
                  }}
                  onDismiss={() => {
                    dismissEndlessPrompt();
                    setShowEndlessPrompt(false);
                  }}
                  gamesPlayed={gamesPlayedCount}
                />
              )}

              {/* Daily Loading State */}
              {gameMode === 'daily' && isDailyLoading && (
                <div className="mb-4 border-4 border-black bg-white p-6 text-center">
                  <div className="font-neo text-black">Loading daily puzzles...</div>
                </div>
              )}

              {/* Daily Error State */}
              {gameMode === 'daily' && dailyError && (
                <Notice title="Error Loading Puzzles" className="mb-4">
                  {dailyError}
                </Notice>
              )}

              {/* Daily Completion Message */}
              {gameMode === 'daily' && isDailyCompleted && <DailyCompletionMessage totalScore={dailyTotalScore} />}

              <div className="grid grid-cols-1 gap-6 pb-6 lg:grid-cols-5">
                <div className="w-full lg:col-span-4">
                  <GameBoard
                    mode={gameMode}
                    fen={displayFen}
                    orientation={displayOrientation}
                    currentTurn={displayTurn}
                    isReviewMode={isReviewMode}
                  />

                  {/* Move Controls - Hidden in review mode */}
                  {!isReviewMode && (
                    <MoveControls
                      sliderValue={sliderValue}
                      onSliderChange={handleSliderChange}
                      onSubmit={submitGuess}
                      isSubmitting={isSubmitting}
                      isDisabled={isDailyCompleted}
                      submitLabel={isDailyCompleted ? 'Daily Complete!' : undefined}
                    />
                  )}
                </div>

                {/* Sidebar */}
                <div className="space-y-4 lg:col-span-1">
                  {/* Last Round Info / Review Puzzle Info - First on mobile */}
                  <ScoreDisplay
                    gameMode={gameMode}
                    isReviewMode={isReviewMode}
                    lastEval={lastEval}
                    lastSlider={lastSlider}
                    lastDailyScore={lastDailyScore}
                    completedPuzzles={completedPuzzles}
                    displayPuzzleNumber={displayPuzzleNumber}
                    totalCount={totalCount}
                    displayLimit={displayLimit}
                    reviewPuzzle={reviewPuzzle}
                    reviewPuzzleIndex={reviewPuzzleIndex}
                    filteredHistory={filteredHistory}
                    copyFeedback={copyState === 'copied'}
                    onNavigateReview={navigateReviewPuzzle}
                    onCopyFEN={copyFEN}
                    onToggleReview={toggleReviewMode}
                  />

                  {/* Daily Progress Tracker (only in daily mode) */}
                  {gameMode === 'daily' && (
                    <DailyProgressTracker
                      currentPuzzle={currentPuzzleIndex}
                      completedPuzzles={completedPuzzles}
                      totalScore={dailyTotalScore}
                      lastPuzzleScore={lastDailyScore}
                    />
                  )}

                  {/* Endless Progress Tracker (only in endless mode) */}
                  {gameMode === 'endless' && (
                    <EndlessProgressTracker streak={streak} gamesPlayed={gamesPlayedCount} maxStreak={maxStreak} />
                  )}
                </div>
              </div>
            </div>
          </article>
        </section>

        {/* Leaderboard Section */}
        <section className="article">
          <article className="article-card">
            <header className="article-header">
              <h1 className="article-title">Daily Leaderboard</h1>
            </header>
            <div className="prose">
              <Leaderboard
                currentUsername={username}
                date={day}
                refreshKey={dailyGameState?.completed ? 'finished' : 'playing'}
              />
            </div>
          </article>
        </section>

        {/* About Section */}
        <section className="article">
          <article className="article-card">
            <header className="article-header">
              <h1 className="article-title">About Chesser Guesser</h1>
            </header>
            <div className="prose">
              <section className="subarticle prose">
                <h3 className="subarticle-title">Overview</h3>
                <div className="overflow-hidden bg-white break-words">
                  <p>
                    Inspired by GeoGuessr, Chesser Guesser challenges players to estimate the computer&apos;s evaluation
                    of chess positions. Players try to estimate the value of specific chess positions as accurately as
                    possible.
                  </p>
                  <p className="mt-2">
                    <strong>Endless Mode:</strong> Play and have fun. There are no stakes to this. Your streak gets
                    extended if you correctly guess who is advantaged.
                  </p>
                  <p className="mt-2">
                    <strong>Ranked Mode:</strong> Compete on the daily leaderboard! Everyone gets the same 4 puzzles
                    each day, see how you rank globally.
                  </p>
                </div>
              </section>
              <section className="subarticle prose">
                <h3 className="subarticle-title">The Analysis</h3>
                <div className="overflow-hidden bg-white break-words">
                  <p>
                    The game integrates with the{' '}
                    <a href="https://lichess.org/@/lichess/blog/thousands-of-stockfish-analysers/WN-gLzAA">
                      Lichess Cloud Analysis
                    </a>{' '}
                    to fetch position evaluations at scale, giving access to all the positions and their evaluations
                    without me having to do any work. Having this resource made the tough part of this project
                    incredibly easy.
                  </p>

                  <p>
                    Chesser Guesser uses Python connected to several Amazon DynamoDB instances for data storage. Lichess
                    gives us a huge number of analyzed positions – we get to parse those down and only insert the
                    interesting ones for our game. The criteria used was:{' '}
                  </p>
                  <p className="pl-8">
                    - The evaluation is not above 400 centipawns (a centipawn is a unit of advantage, with 100 ~= 1
                    pawn&apos;s advantage) in either direction or between -50 and 50 centipawns
                  </p>
                  <p className="pl-8">- The same number of entries must be given for both the black and white side</p>
                  <p className="pl-8">
                    - There are less than 5 pawns on any rank, to remove most analysis being on openings
                  </p>
                  <p>
                    A total of 400 evaluations were added, although thousands meet the criteria and there are over a
                    million with saved analysis
                  </p>
                </div>
              </section>
              <section className="subarticle prose">
                <h3 className="subarticle-title">The UI</h3>
                <div className="overflow-hidden bg-white break-words">
                  <p>
                    For the chess board I used the open source{' '}
                    <a href="https://github.com/lichess-org/chessground/tree/master">Chessground</a>. I&apos;ve used it
                    before and gotta say, its the best. Again, thank you to Lichess for providing these resources!{' '}
                  </p>
                  <p>
                    Sliders and such were able to be reused from another, now defunct project. I made a few improvements
                    to help with it on mobile (75+% of users are mobile users) which is always great.
                  </p>
                </div>
              </section>
              <section className="subarticle prose">
                <h3 className="subarticle-title">Reception</h3>
                <div className="overflow-hidden bg-white break-words">
                  <p>
                    This was released on the afternoon of March 17th 2024. It did really well on /r/chess, getting 40+k
                    views, 50+ comments and a 95+% upvote rate. This spurred me to rush to implement Google Analytics
                    where I could see the global engagement. Over one thousand people have since played, including a few
                    titled players.
                  </p>
                  <p>
                    Overall I would consider this experiment a success, hosting a lot of traffic and some fun
                    conversations.
                  </p>
                </div>
              </section>
            </div>
          </article>
        </section>
      </main>
      <Footer />

      {/* Username Modal */}
      <UsernameModal
        isOpen={showUsernameModal}
        initialUsername={username}
        onSubmit={handleUsernameSubmit}
        onCancel={() => setShowUsernameModal(false)}
      />

      {/* Leaderboard Modal */}
      <LeaderboardModal
        isOpen={showLeaderboardModal}
        onClose={() => setShowLeaderboardModal(false)}
        username={username}
        date={day}
      />
    </div>
  );
}
