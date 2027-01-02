// Collaborative Checkmate's state in Redis. There's no game server: every
// request loads the game, applies the rules (rules.ts) and saves it, and the
// state polls double as the clock. Whichever poll arrives after a turn's
// deadline decides the move, running Stockfish here when teammates disagree and
// Maia when it plays Black.
// Layout and concurrency: docs/collaborative-checkmate.md.

import { randomUUID } from 'node:crypto';
import { openGames } from '~/utils/multiplayer/open-games.server';
import { getRedisClient } from '~/utils/redis.server';
import { scoreValue } from '~/utils/chess/stockfish';
import { maiaMove } from '~/utils/chess/maia/maia.server';
import { evaluate } from '~/utils/chess/stockfish.server';
import {
  act,
  applyMove,
  beginCompute,
  chooseMaiaMove,
  chooseMove,
  due,
  isMaiasTurn,
  isOpen,
  join,
  newGame,
  publicView,
  seatOf,
  start,
  vacateStale,
  type Game,
  type MaiaPlayer,
  type MoveJudge,
} from './rules';
import type { PlayerAction, PublicGame } from './types';

const PREFIX = 'collaborativeCheckmate';
const TTL_MS = 24 * 60 * 60 * 1000;
/** The lobby lists a game for this long after it's created. */
const LOBBY_MS = 20 * 60 * 1000;
/** Presence is written at most this often per player, to keep polls to one Redis round trip. */
const SEEN_WRITE_MS = 3_000;
const LOCK_MS = 15_000;
const FINISHED_KEEP = 200;

const gameKey = (id: string) => `${PREFIX}:game:${id}`;
const seenKey = (id: string) => `${PREFIX}:seen:${id}`;
const lockKey = (id: string) => `${PREFIX}:lock:${id}`;
const STATS_KEY = `${PREFIX}:stats`;
const FINISHED_KEY = `${PREFIX}:finished`;

/** Dev only: replies a journey scripted for Maia, keyed by the position without its move clocks. */
const SCRIPTED_KEY = `${PREFIX}:scriptedMaia`;

const lobby = openGames(`${PREFIX}:open`, LOBBY_MS);

// Save only if nobody else saved since we read: version must still match.
const CAS_SCRIPT = `
local v = redis.call('HGET', KEYS[1], 'version')
if (v or '') ~= ARGV[1] then return 0 end
redis.call('HSET', KEYS[1], 'data', ARGV[2], 'version', tostring((tonumber(v) or 0) + 1))
redis.call('PEXPIRE', KEYS[1], ARGV[3])
return 1`;

// Delete the decision lock only if this request's token still owns it.
const UNLOCK_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0`;

interface Loaded {
  game: Game | null;
  version: string;
  seen: Record<string, number>;
}

async function load(id: string): Promise<Loaded> {
  const results = await getRedisClient().multi().hmget(gameKey(id), 'data', 'version').hgetall(seenKey(id)).exec();
  const [data, version] = (results?.[0]?.[1] as (string | null)[]) ?? [null, null];
  const seenRaw = (results?.[1]?.[1] as Record<string, string>) ?? {};
  return {
    game: data ? (JSON.parse(data) as Game) : null,
    version: version ?? '',
    seen: Object.fromEntries(Object.entries(seenRaw).map(([k, v]) => [k, Number(v)])),
  };
}

/**
 * Apply `change` to the stored game and save it, retrying on a concurrent
 * save. Returns `{ game, saved }`: `saved` is true only when this call's
 * compare-and-set wrote the change, so callers can trigger one-time side
 * effects (stats, lobby removal) without double-counting under concurrent polls.
 */
async function update(
  id: string,
  change: (game: Game | null, seen: Record<string, number>) => Game | null,
): Promise<{ game: Game | null; saved: boolean }> {
  const redis = getRedisClient();
  for (let attempt = 0; attempt < 8; attempt++) {
    const { game, version, seen } = await load(id);
    const next = change(game, seen);
    if (!next || next === game) return { game, saved: false };
    const saved = await redis.eval(CAS_SCRIPT, 1, gameKey(id), version, JSON.stringify(next), String(TTL_MS));
    if (saved === 1) return { game: next, saved: true };
  }
  throw new Error('The game is busy. Try again.');
}

/** Record that `player` is still here. Throttled unless `force`; also updates `seen` in place. */
async function touch(
  id: string,
  player: string,
  seen: Record<string, number>,
  now: number,
  force = false,
): Promise<void> {
  if (!force && now - (seen[player] ?? 0) < SEEN_WRITE_MS) return;
  seen[player] = now;
  await getRedisClient().multi().hset(seenKey(id), player, String(now)).pexpire(seenKey(id), TTL_MS).exec();
}

/** Black's score is the negation of the position's score for the side to move. */
const judge: MoveJudge = async (fenAfterMove) => -scoreValue(await evaluate(fenAfterMove));

const maia: MaiaPlayer = async (fen, elo) => {
  if (import.meta.env.DEV) {
    const scripted = await getRedisClient().hget(SCRIPTED_KEY, fen.split(' ').slice(0, 4).join(' '));
    if (scripted) return scripted;
  }
  try {
    return await maiaMove(fen, elo);
  } catch (err) {
    console.error('Collaborative Checkmate: Maia failed:', err);
    throw err;
  }
};

/** Games against Maia are counted apart, so black_wins stays people's. */
function resultStat({ elo, result }: Game): string {
  if (!result?.winner) return 'draws';
  if (!elo) return `${result.winner}_wins`;
  return result.winner === 'white' ? 'maia_losses' : 'maia_wins';
}

async function recordFinish(game: Game, now: number): Promise<void> {
  const { result } = game;
  if (!result) return;
  const players = Object.fromEntries(Object.entries(game.seats).map(([seat, s]) => [seat, s.player]));
  await getRedisClient()
    .multi()
    .hincrby(STATS_KEY, 'games_finished', 1)
    .hincrby(STATS_KEY, resultStat(game), 1)
    .hincrby(STATS_KEY, 'moves', game.moves.length)
    .hincrby(STATS_KEY, 'same_moves', game.sameMoves.t1 + game.sameMoves.t2)
    .hincrby(STATS_KEY, 'judged_moves', game.judgedMoves)
    .lpush(
      FINISHED_KEY,
      JSON.stringify({
        id: game.id,
        elo: game.elo,
        endedAt: now,
        startedAt: game.createdAt,
        result,
        moves: game.moves.length,
        sameMoves: game.sameMoves,
        judgedMoves: game.judgedMoves,
        players,
      }),
    )
    .ltrim(FINISHED_KEY, 0, FINISHED_KEEP - 1)
    .exec();
}

/** Do whatever the game is waiting for: free abandoned seats, start, or decide a move. */
async function advance(id: string, loaded: Loaded): Promise<Game | null> {
  let game = loaded.game;
  if (!game) return null;
  const now = Date.now();

  if (vacateStale(game, loaded.seen, now) !== game) {
    // Re-checked against fresh presence on every retry, so a player who just sat down isn't dropped.
    ({ game } = await update(id, (g, seen) => (g ? vacateStale(g, seen, Date.now()) : g)));
    if (!game) return null;
  }

  const next = due(game, now);
  if (next === 'start') {
    const { game: started, saved } = await update(id, (g) =>
      g && due(g, Date.now()) === 'start' ? start(g, Date.now()) : g,
    );
    if (saved && started) {
      await Promise.all([lobby.remove(id), getRedisClient().hincrby(STATS_KEY, 'games_started', 1)]);
    }
    return started;
  }
  if (next !== 'compute') return game;

  // One request decides the move; the rest keep polling and see "computing".
  const redis = getRedisClient();
  const lockToken = randomUUID();
  if ((await redis.set(lockKey(id), lockToken, 'PX', LOCK_MS, 'NX')) !== 'OK') return game;
  try {
    // Decide only if this request's CAS actually marked the turn as computing.
    const { game: computing, saved: began } = await update(id, (g) =>
      g && due(g, Date.now()) === 'compute' ? beginCompute(g, Date.now()) : g,
    );
    if (!computing || !began) return computing;
    const ply = computing.moves.length;
    const phase = computing.phase;
    const choice = isMaiasTurn(computing) ? await chooseMaiaMove(computing, maia) : await chooseMove(computing, judge);
    const { game: after, saved: applied } = await update(id, (g) =>
      g && g.phase === phase && g.moves.length === ply ? applyMove(g, choice, Date.now()) : g,
    );
    if (applied && after?.result) await recordFinish(after, Date.now());
    return after;
  } finally {
    await redis.eval(UNLOCK_SCRIPT, 1, lockKey(id), lockToken);
  }
}

interface NewGameOptions {
  isPrivate?: boolean;
  /** Maia's rating, for two players against it; left out, the game is for four. */
  elo?: number;
}

/**
 * Open a game and seat the player if a seat is free; a full game just watches.
 * The options apply only when the code is new.
 */
export async function joinGame(
  id: string,
  player: string,
  { isPrivate = false, elo }: NewGameOptions = {},
): Promise<PublicGame> {
  // Present before seated, so no concurrent poll sees a seated player with no presence.
  await touch(id, player, {}, Date.now(), true);
  let created = false;
  const { saved } = await update(id, (g) => {
    created = !g;
    return g ? join(g, player, Date.now()) : join(newGame(id, isPrivate, elo ?? null, Date.now()), player, Date.now());
  });
  if (saved && created && !isPrivate) await lobby.add(id);
  const loaded = await load(id);
  return publicView((await advance(id, loaded)) ?? loaded.game!, player, Date.now());
}

/** The poll: the game as this player sees it, after any due transition. Null if it doesn't exist (or expired). */
export async function getGame(id: string, player: string | null): Promise<PublicGame | null> {
  const loaded = await load(id);
  if (!loaded.game) return null;
  const now = Date.now();
  if (player && seatOf(loaded.game, player)) await touch(id, player, loaded.seen, now);
  const game = (await advance(id, loaded)) ?? loaded.game;
  return publicView(game, player, Date.now());
}

export async function playerAction(
  id: string,
  player: string,
  action: PlayerAction,
): Promise<{ game: PublicGame | null; error?: string }> {
  await touch(id, player, {}, Date.now(), true);
  let error: string | undefined;
  await update(id, (g) => {
    if (!g) return g;
    const result = act(g, player, action, Date.now());
    error = result.error;
    return result.game;
  });
  const loaded = await load(id);
  if (!loaded.game) return { game: null, error: 'Game not found.' };
  const game = (await advance(id, loaded)) ?? loaded.game;
  return { game: publicView(game, player, Date.now()), error };
}

interface LobbyGame {
  game_id: string;
  created_time: number;
  occupied_seats: number;
  elo: number | null;
}

export async function listOpenGames(): Promise<LobbyGame[]> {
  return lobby.list(async (id) => {
    const { game } = await load(id);
    if (!game || !isOpen(game, Date.now(), LOBBY_MS)) return null;
    return {
      game_id: id,
      created_time: game.createdAt,
      occupied_seats: Object.values(game.seats).filter((s) => s.player).length,
      elo: game.elo,
    };
  });
}
