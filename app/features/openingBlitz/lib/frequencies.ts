import { pickWeighted, type DrillIndex, type Rng } from './scheduler';
import type { PositionKey } from './types';

export type MoveWeights = Record<string, number>;
export type FrequencyTable = Record<PositionKey, MoveWeights>;

const BANDS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];

export function ratingBand(elo: number) {
  const i = BANDS.findIndex((lower, i) => elo >= lower && elo < (BANDS[i + 1] ?? Infinity));
  const lower = BANDS[i];
  const label = !lower ? 'Under 1000' : lower === 2500 ? '2500+' : `${lower}–${BANDS[i + 1] - 1}`;
  return { lower, label };
}

// Vite emits hashed assets. Only the selected band is fetched, outside the shot clock.
// Statistics by MyChessLab (https://mychesslab.uk/open-data), CC BY 4.0.
// See scripts/generate-opening-frequencies.py for the source and selection.
const files = import.meta.glob<string>('./frequencies/*.bin', { eager: true, query: '?url', import: 'default' });

async function readCounts(url: string): Promise<FrequencyTable> {
  if (!url) throw new Error('Missing rating band');
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error('Opening frequencies unavailable');
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
}

// Reuse a decoded band on "Drill again", without retaining all nine on a phone.
let cached: { lower: number; table: Promise<FrequencyTable> } | undefined;

export function loadFrequencies(elo: number): Promise<FrequencyTable> {
  const { lower } = ratingBand(elo);
  if (cached?.lower === lower) return cached.table;
  const table = readCounts(files[`./frequencies/${lower}.bin`]);
  cached = { lower, table };
  table.catch(() => {
    if (cached?.table === table) cached = undefined;
  });
  return table;
}

/** Filtered opening paths precede index.allowed. Include only their selected moves. */
export function opponentChoices(index: DrillIndex) {
  const { rep } = index;
  const choices = new Map<PositionKey, Set<string>>();
  const prefixes = new Set<PositionKey>();
  for (const { path } of index.starts) {
    for (const { fromKey, uci } of path) {
      if (rep.nodes[fromKey].turn === rep.side) continue;
      if (!choices.has(fromKey)) choices.set(fromKey, new Set());
      const moves = choices.get(fromKey)!;
      moves.add(uci);
      if (moves.size > 1) prefixes.add(fromKey);
    }
  }
  for (const key of index.allowed) {
    const node = rep.nodes[key];
    if (node.turn !== rep.side && node.edges.length > 1) {
      choices.set(key, new Set(node.edges.map((edge) => edge.uci)));
    }
  }
  for (const [key, moves] of choices) if (moves.size < 2) choices.delete(key);
  return { choices, prefixes };
}

export function planFrequencies({ choices, prefixes }: ReturnType<typeof opponentChoices>, table: FrequencyTable) {
  const weights: FrequencyTable = {};
  const missingStarts: PositionKey[] = [];
  let needsMaia = false;
  for (const [key, moves] of choices) {
    // Counts below five are unpublished. Use Maia for the whole choice if a
    // book reply is missing, so no line is silently dropped or given a fake count.
    const counts = table[key];
    if (counts && [...moves].every((uci) => counts[uci] > 0)) {
      weights[key] = counts;
    } else {
      needsMaia = true;
      if (prefixes.has(key)) missingStarts.push(key);
    }
  }
  return { weights, needsMaia, missingStarts };
}

/** Draw from just the eligible moves. No minimum probability, history or subtree bonus. */
export function pickByFrequency<T extends { uci: string }>(moves: T[], weights: MoveWeights | undefined, rng: Rng): T {
  return pickWeighted(
    moves,
    moves.map(({ uci }) => weights?.[uci] ?? 0),
    rng,
  );
}

/** Walk the selected prefixes one ply at a time. Multiple continuations of
 * the same move must not multiply its chance. Player choices are uniform. */
export function pickFrequencyStart(index: DrillIndex, weights: FrequencyTable, rng: Rng) {
  let pool = index.starts;
  for (let ply = 0; pool.length > 1; ply++) {
    const moves = new Map(pool.map(({ path }) => [path[ply].uci, path[ply]]));
    if (moves.size === 1) continue;
    const key = pool[0].path[ply].fromKey;
    const move = pickByFrequency([...moves.values()], weights[key], rng);
    pool = pool.filter(({ path }) => path[ply].uci === move.uci);
  }
  return pool[0];
}
