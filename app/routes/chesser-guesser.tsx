import { useState } from 'react';
import { useNavigate, useNavigation, useLoaderData, ScrollRestoration, type LinksFunction } from 'react-router';
import { buildMeta } from '~/utils/seo';
import { trackEvent } from '~/utils/analytics';
import { fetchPosition } from '~/features/chesser-guesser/server/puzzle-source.server';

export function meta() {
  return buildMeta({
    title: 'Chesser Guesser',
    description: 'Guess the engine evaluation of real chess positions — daily and unlimited modes with a leaderboard.',
    path: '/chesser-guesser',
  });
}
import Page from '~/components/page';

import Segmented from '~/components/segmented';
import { Loading } from '~/components/spinner';
import { useRankedDay } from '~/features/chesser-guesser/hooks/use-ranked-day';
import { saveUsername } from '~/hooks/use-username';
import UsernameDialog from '~/components/username-dialog';
import About from '~/features/chesser-guesser/components/about';
import { DailyProgressTracker } from '~/features/chesser-guesser/components/daily-progress-tracker';
import { Leaderboard } from '~/features/chesser-guesser/components/leaderboard';
import { DailyCompletionMessage } from '~/features/chesser-guesser/components/daily-completion-message';
import { LeaderboardModal } from '~/features/chesser-guesser/components/leaderboard-modal';
import { EndlessProgressTracker } from '~/features/chesser-guesser/components/endless-progress-tracker';
import GameBoard from '~/features/chesser-guesser/components/game-board';
import MoveControls from '~/features/chesser-guesser/components/move-controls';
import ScoreDisplay from '~/features/chesser-guesser/components/score-display';

import type { GameMode } from '~/features/chesser-guesser/lib/types';
import { addRound, isCorrectSide, type Round } from '~/features/chesser-guesser/lib/rounds';
import { STORAGE_KEYS, incrementEndlessCount, saveMaxStreak } from '~/features/chesser-guesser/lib/local-storage';

import chessgroundBase from '../styles/chessground.base.css?url';
import chessgroundBrown from '../styles/chessground.brown.css?url';
import chessgroundCburnett from '../styles/chessground.cburnett.css?url';
import { useStoredValue } from '~/hooks/use-stored-value';
import Button from '~/components/button';
import Notice from '~/components/notice';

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
    const position = await fetchPosition(AbortSignal.timeout(5000));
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

const MODES: { value: GameMode; label: string }[] = [
  { value: 'endless', label: 'Endless' },
  { value: 'daily', label: 'Ranked' },
];

export default function ChesserGuesser() {
  const loaderData = useLoaderData<LoaderData>();
  const navigate = useNavigate();
  // Endless asks the loader for the next position; it is busy until that lands.
  const loadingNextPosition = useNavigation().state !== 'idle';
  const ranked = useRankedDay();
  const maxStreak = Number(useStoredValue(STORAGE_KEYS.MAX_STREAK) ?? 0) || 0;
  const gamesPlayedCount = Number(useStoredValue(STORAGE_KEYS.ENDLESS_COUNT) ?? 0) || 0;

  const [gameMode, setGameMode] = useState<GameMode>('endless');
  const [showUsernameModal, setShowUsernameModal] = useState(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);
  const [sliderValue, setSliderValue] = useState(0);
  const [streak, setStreak] = useState(0);
  const [rounds, setRounds] = useState<Round[]>([]);
  // The guess just made in this mode, until the mode changes.
  const [lastRound, setLastRound] = useState<Round | null>(null);
  // Which of this mode's rounds is on the board, newest first; null while playing.
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);

  const isRanked = gameMode === 'daily';
  const isSubmitting = isRanked ? ranked.sending : loadingNextPosition;
  const isDailyCompleted = isRanked && ranked.finished;
  const noDailyPuzzles = isRanked && !ranked.puzzle;
  const dailyLoadFailed = noDailyPuzzles && !ranked.loading;

  const modeRounds = rounds.filter((round) => round.mode === gameMode);
  const isReviewMode = reviewIndex !== null;
  const playFen = (isRanked && ranked.puzzle?.fen) || loaderData.randomFEN;
  const displayFen = isReviewMode ? modeRounds[reviewIndex].fen : playFen;

  const switchMode = (mode: GameMode) => {
    setGameMode(mode);
    setReviewIndex(null);
    setLastRound(null);
    setSliderValue(0);
    if (mode === 'daily') ranked.open();
  };

  const handleModeChange = (mode: GameMode) => {
    if (mode === 'daily' && !ranked.username) setShowUsernameModal(true);
    else switchMode(mode);
  };

  const handleUsernameSubmit = (username: string) => {
    saveUsername(username);
    setShowUsernameModal(false);
    switchMode('daily');
  };

  const recordRound = (round: Round) => {
    setLastRound(round);
    setRounds((prev) => addRound(prev, round));
  };

  const submitEndlessGuess = () => {
    const actual = loaderData.evalScore;
    const correctSide = isCorrectSide(sliderValue, actual);
    const newStreak = correctSide ? streak + 1 : 0;
    setStreak(newStreak);
    if (newStreak > maxStreak) saveMaxStreak(newStreak);

    trackEvent('guess_submitted', {
      game: 'chesser_guesser',
      mode: 'endless',
      error_cp: Math.abs(sliderValue - actual),
      correct_side: correctSide,
      streak: newStreak,
    });
    recordRound({ fen: loaderData.randomFEN, eval: actual, guess: sliderValue, mode: 'endless' });
    incrementEndlessCount();
    void navigate('.', { replace: true });
  };

  const submitGuess = () => {
    if (isSubmitting) return;
    if (!isRanked) return submitEndlessGuess();
    void ranked.submitGuess(sliderValue, {
      onScored: (round, finished) => {
        recordRound(round);
        if (finished) setShowLeaderboardModal(true);
      },
      onNextPuzzle: () => setSliderValue(0),
    });
  };

  return (
    <>
      <Page>
        <ScrollRestoration getKey={(location) => location.pathname} />
        <section className="article">
          <article className="article-card">
            <header className="article-header">
              <h1 className="article-title">Chesser Guesser</h1>
            </header>
            <div className="prose">
              <div className="mb-4">
                <Segmented
                  kind="tabs"
                  label="Mode"
                  options={MODES}
                  value={gameMode}
                  onChange={handleModeChange}
                  disabled={isSubmitting}
                />
              </div>

              {isRanked && ranked.loading && (
                <Loading className="mb-4 border-4 border-black bg-white p-6">Loading today’s puzzles…</Loading>
              )}

              {isRanked && ranked.error && (
                <Notice
                  className="mb-4"
                  action={
                    dailyLoadFailed && (
                      <Button size="sm" onClick={() => void ranked.load()}>
                        Retry
                      </Button>
                    )
                  }
                >
                  {ranked.error}
                </Notice>
              )}

              {isDailyCompleted && <DailyCompletionMessage totalScore={ranked.totalScore} />}

              <div className="grid grid-cols-1 gap-6 pb-6 lg:grid-cols-5">
                <div className={dailyLoadFailed && !isReviewMode ? 'hidden' : 'w-full lg:col-span-4'}>
                  <GameBoard mode={gameMode} fen={displayFen} isReviewMode={isReviewMode} />

                  {!isReviewMode && (
                    <MoveControls
                      sliderValue={sliderValue}
                      onSliderChange={setSliderValue}
                      onSubmit={submitGuess}
                      isSubmitting={isSubmitting}
                      isDisabled={isDailyCompleted || noDailyPuzzles}
                      submitLabel={isDailyCompleted ? 'Daily complete' : undefined}
                    />
                  )}
                </div>

                <div className="space-y-4 lg:col-span-1">
                  {/* Last Round Info / Review Puzzle Info - First on mobile */}
                  <ScoreDisplay
                    rounds={modeRounds}
                    lastRound={lastRound}
                    completedPuzzles={ranked.completed}
                    reviewIndex={reviewIndex}
                    onReview={setReviewIndex}
                  />

                  {isRanked ? (
                    <DailyProgressTracker
                      currentPuzzle={ranked.current}
                      completedPuzzles={ranked.completed}
                      totalScore={ranked.totalScore}
                      lastPuzzleScore={ranked.lastScore}
                    />
                  ) : (
                    <EndlessProgressTracker streak={streak} gamesPlayed={gamesPlayedCount} maxStreak={maxStreak} />
                  )}
                </div>
              </div>
            </div>
          </article>
        </section>

        <section className="article">
          <article className="article-card">
            <header className="article-header">
              <h1 className="article-title">Daily Leaderboard</h1>
            </header>
            <div className="prose">
              <Leaderboard
                username={ranked.username}
                date={ranked.day}
                refreshKey={ranked.finished ? 'finished' : 'playing'}
              />
            </div>
          </article>
        </section>

        <About />
      </Page>

      {showUsernameModal && (
        <UsernameDialog onSubmit={handleUsernameSubmit} onCancel={() => setShowUsernameModal(false)} />
      )}

      <LeaderboardModal
        isOpen={showLeaderboardModal}
        onClose={() => setShowLeaderboardModal(false)}
        username={ranked.username}
        date={ranked.day}
      />
    </>
  );
}
