import curated from './snapshot.json';
import {
  MAX_KILLS as maxKills,
  RecorderScore as RecorderScoreSchema,
  Snapshot,
  type RecorderScore,
} from '~/contracts/vampireSurvivors';
import { getRedisClient } from '~/utils/redis.server';

const ranksKey = '{vampire-survivors}:leaderboard:v1:ranks';
const resultsKey = '{vampire-survivors}:leaderboard:v1:results';
export type { RecorderScore };

// Checked once per cold start: a hand edit that breaks the shape fails loudly, in tests first.
const snapshot = Snapshot.parse(curated);

/** A run as the local recorder reports it, if it fits the contract. */
export function parseRecorderScore(value: unknown): RecorderScore | null {
  return RecorderScoreSchema.safeParse(value).data ?? null;
}

export function playerKey(name: string) {
  return name.normalize('NFKC').trim().toLowerCase();
}

const retainBest = `
local previous = redis.call('ZSCORE', KEYS[1], ARGV[1])
if previous and tonumber(previous) >= tonumber(ARGV[2]) then return 0 end
redis.call('HSET', KEYS[2], ARGV[1], ARGV[3])
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1])
return 1
`;

export async function saveRecorderScore(score: RecorderScore): Promise<boolean> {
  const rank = score.time * (maxKills + 1) + score.kills;
  const result = await getRedisClient().eval(
    retainBest,
    2,
    ranksKey,
    resultsKey,
    playerKey(score.name),
    String(rank),
    JSON.stringify(score),
  );
  return result === 1;
}

export async function listRecorderScores(): Promise<RecorderScore[]> {
  const redis = getRedisClient();
  const names = await redis.zrevrange(ranksKey, 0, 99);
  if (!names.length) return [];
  const entries = await redis.hmget(resultsKey, ...names);
  return entries.flatMap((entry) => {
    if (!entry) return [];
    const score = parseRecorderScore(JSON.parse(entry));
    return score ? [score] : [];
  });
}

export async function readLeaderboard() {
  const humans = new Map(
    snapshot.scores.filter((score) => score.kind === 'human').map((score) => [playerKey(score.name), score]),
  );
  let leaderboardAvailable = true;
  try {
    for (const score of await listRecorderScores()) {
      const key = playerKey(score.name);
      const old = humans.get(key);
      if (!old || score.time > old.time || (score.time === old.time && score.kills > old.kills)) {
        humans.set(key, {
          ...score,
          kind: 'human',
          mode: 'Self-reported',
          reached21: null,
          reached26: null,
          seedGame: null,
        });
      }
    }
  } catch (error) {
    leaderboardAvailable = false;
    console.error('Vampire Survivors leaderboard read failed:', error);
  }
  // Bots and RL agents are curated in the snapshot. Agents the Rust simulator runs show their means over 192 fresh
  // seeds (mean survival is what training selects by) plus their game on the Bot Lab seed; the rest show one game.
  const scores = [...snapshot.scores.filter((score) => score.kind !== 'human'), ...humans.values()].sort(
    (a, b) => b.time - a.time || b.kills - a.kills,
  );
  return { scores, leaderboardAvailable };
}
