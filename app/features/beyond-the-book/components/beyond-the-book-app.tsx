import { usePracticeSync } from '~/hooks/use-practice-sync';
import { useRef, useState } from 'react';
import { readStorage, writeJson } from '~/utils/browser-storage';
import { useGameEngines } from '../hooks/use-game-engines';
import {
  GAMES_KEY,
  addMove,
  addSaved,
  endReviews,
  knownReply,
  newGame,
  next,
  parseGames,
  replay,
  resign,
  review,
  type Game,
  type Review,
  type SavedGame,
  type Scores,
} from '../lib/game';
import GamePlay from './game-play';
import GameReview from './game-review';
import GameSetup, { type StartOptions } from './game-setup';

/** How long a known reply waits, so the player sees their own move land first. */
const REPLY_DELAY_MS = 400;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Analysis {
  done: number;
  total: number;
  review: Review | null;
  failed: boolean;
}

const savedGames = () => parseGames(readStorage(GAMES_KEY));
const save = (entry: SavedGame) => writeJson(GAMES_KEY, addSaved(savedGames(), entry));

export default function BeyondTheBookApp() {
  usePracticeSync();
  const { get, download } = useGameEngines();
  const [game, setGame] = useState<Game | null>(null);
  const [options, setOptions] = useState<StartOptions | null>(null);
  const [thinking, setThinking] = useState(false);
  const [maiaFailed, setMaiaFailed] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  // Bumped on every new game, so replies and analysis for an old one are dropped.
  const generation = useRef(0);
  const readyAt = useRef(0);
  const previous = useRef<Game | null>(null);
  const scripted = useRef(false);

  const analyse = async (g: Game, gen: number) => {
    const total = g.moves.length + 1;
    setAnalysis({ done: 0, total, review: null, failed: false });
    const engines = await get();
    const entry = { game: g, engine: engines.versions };
    // Keep the game now: the player may leave before the review ends.
    save({ ...entry, grades: generation.current === gen ? undefined : null });
    const scores: (Scores | null)[] = [];
    for (const m of g.moves) {
      scores.push(await engines.scores(m.fen));
      if (generation.current !== gen) return;
      setAnalysis({ done: scores.length, total, review: null, failed: false });
    }
    const final = await engines.scores(replay(g).fen());
    if (generation.current !== gen) return;
    const failed = scores.every((s) => !s) && !final;
    const result = failed ? null : review(g, scores, final);
    setAnalysis({ done: total, total, review: result, failed });
    save({ ...entry, grades: result && result.grades });
  };

  const finish = (g: Game, gen: number) => {
    setThinking(false);
    void analyse(g, gen);
  };

  const opponent = async (g: Game, gen: number) => {
    setMaiaFailed(false);
    setThinking(true);
    const known = knownReply(g, previous.current, scripted.current);
    let uci: string;
    let source: 'script' | 'retry' | 'maia' = 'maia';
    try {
      if (known) {
        await wait(REPLY_DELAY_MS);
        ({ uci, source } = known);
      } else {
        uci = await (await get()).reply(replay(g).fen(), g.elo);
      }
    } catch {
      if (generation.current === gen) {
        setThinking(false);
        setMaiaFailed(true);
      }
      return;
    }
    if (generation.current !== gen) return;
    const after = addMove(g, uci, 'opponent', Date.now(), { source });
    setGame(after);
    readyAt.current = Date.now();
    if (after.result) finish(after, gen);
    else setThinking(false);
  };

  /** Leave the game on screen, and its review if that is still running. */
  const leave = () => {
    writeJson(GAMES_KEY, endReviews(savedGames()));
    return ++generation.current;
  };

  const begin = (g: Game) => {
    const gen = leave();
    setGame(g);
    setAnalysis(null);
    readyAt.current = Date.now();
    if (next(g) === 'opponent') void opponent(g, gen);
  };

  const start = (o: StartOptions, attempt: Game['attempt'] = 'first', last: Game | null = null) => {
    setOptions(o);
    scripted.current = o.scripted;
    previous.current = last;
    begin(newGame(o.scenario, o.elo, o.plan, attempt, Date.now()));
  };

  const move = (uci: string) => {
    if (!game || thinking || next(game) !== 'player') return;
    const gen = generation.current;
    const after = addMove(game, uci, 'player', Date.now(), { ms: Date.now() - readyAt.current });
    if (after === game) return;
    setGame(after);
    if (after.result) finish(after, gen);
    else void opponent(after, gen);
  };

  if (!game || !options) return <GameSetup onStart={(o) => start(o)} />;

  if (game.result) {
    return (
      <GameReview
        game={game}
        analysis={analysis}
        onRetry={() => start(options, 'retry', game)}
        onAnother={() => start({ ...options, scripted: false })}
        onAnalyse={() => void analyse(game, generation.current)}
        onNew={() => {
          leave();
          setGame(null);
        }}
      />
    );
  }

  return (
    <GamePlay
      game={game}
      thinking={thinking}
      download={download}
      maiaFailed={maiaFailed}
      onMove={move}
      onRetryMaia={() => void opponent(game, generation.current)}
      onResign={() => {
        const ended = resign(game, Date.now());
        setGame(ended);
        finish(ended, generation.current);
      }}
    />
  );
}
