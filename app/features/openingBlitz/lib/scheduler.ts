import { formatLine } from './pgnTree';
import { recentOf } from './stats';
import type { PositionKey, PositionStats, Repertoire, RepertoireEdge, RepertoireNode } from './types';

export interface PathStep {
  uci: string;
  san: string;
  fromKey: PositionKey;
  key: PositionKey;
}

export interface Branch {
  /** The moves to it, in UCI, joined by spaces: stable across imports of the same PGN. */
  id: string;
  label: string;
  key: PositionKey;
  path: PathStep[];
  lineCount: number;
}

export interface DrillIndex {
  rep: Repertoire;
  allowed: Set<PositionKey>;
  starts: { key: PositionKey; path: PathStep[] }[];
  decisions: PositionKey[];
  /** How each allowed position is first reached, for its path from the root. */
  via: Map<PositionKey, { from: PositionKey; edge: RepertoireEdge } | { path: PathStep[] }>;
}

export interface ScheduleState {
  seenThisRun: ReadonlySet<PositionKey>;
  stats: PositionStats;
  clockMs: number;
}

export type Rng = () => number;

function step(node: RepertoireNode, edge: RepertoireEdge): PathStep {
  return { uci: edge.uci, san: edge.san, fromKey: node.key, key: edge.nextKey };
}

/**
 * The repertoire's opening families: the lines at the shallowest depth (2 to 4
 * plies) where it splits into more than one.
 */
export function openingBranches(rep: Repertoire): Branch[] {
  const root = rep.nodes[rep.rootKey];
  let frontier: PathStep[][] = [];
  for (const depth of [2, 3, 4]) {
    frontier = [];
    const walk = (node: RepertoireNode, path: PathStep[]) => {
      if (path.length === depth || node.edges.length === 0) {
        if (path.length) frontier.push(path);
        return;
      }
      for (const e of node.edges) {
        if (path.some((s) => s.fromKey === e.nextKey) || e.nextKey === rep.rootKey) continue;
        walk(rep.nodes[e.nextKey], [...path, step(node, e)]);
      }
    };
    walk(root, []);
    if (frontier.length > 1) break;
  }
  return frontier.map((path) => {
    const last = path[path.length - 1];
    const edge = rep.nodes[last.fromKey].edges.find((e) => e.uci === last.uci)!;
    return {
      id: path.map((s) => s.uci).join(' '),
      label: formatLine(
        root.fen,
        path.map((s) => s.san),
      ),
      key: last.key,
      path,
      lineCount: edge.lineCount,
    };
  });
}

export function buildIndex(rep: Repertoire, branchIds: string[] | null): DrillIndex {
  const chosen = branchIds ? openingBranches(rep).filter((b) => branchIds.includes(b.id)) : [];
  const starts = chosen.length
    ? chosen.map((b) => ({ key: b.key, path: b.path }))
    : [{ key: rep.rootKey, path: [] as PathStep[] }];

  const via: DrillIndex['via'] = new Map();
  const queue: PositionKey[] = [];
  for (const s of starts) {
    if (via.has(s.key)) continue;
    via.set(s.key, { path: s.path });
    queue.push(s.key);
  }
  for (let q = 0; q < queue.length; q++) {
    const node = rep.nodes[queue[q]];
    for (const e of node.edges) {
      if (via.has(e.nextKey) || !rep.nodes[e.nextKey]) continue;
      via.set(e.nextKey, { from: node.key, edge: e });
      queue.push(e.nextKey);
    }
  }

  const allowed = new Set(via.keys());
  const decisions = [...allowed].filter((k) => {
    const node = rep.nodes[k];
    return node.turn === rep.side && node.edges.length > 0;
  });
  return { rep, allowed, starts, decisions, via };
}

export function pathTo(index: DrillIndex, key: PositionKey): PathStep[] {
  const steps: PathStep[] = [];
  let at = key;
  for (let guard = 0; guard < index.allowed.size + 1; guard++) {
    const how = index.via.get(at);
    if (!how) break;
    if ('path' in how) return [...how.path, ...steps.reverse()];
    steps.push(step(index.rep.nodes[how.from], how.edge));
    at = how.from;
  }
  return steps.reverse();
}

export function positionWeight(key: PositionKey, s: ScheduleState): number {
  const stat = s.stats[key] && recentOf(s.stats[key]);
  if (!stat || stat.seen === 0) return 3;
  const missRate = stat.missed / stat.seen;
  const slowness = Math.min(1, stat.avgMs / s.clockMs);
  return (1 + 4 * missRate) * (1 + slowness);
}

export function pickWeighted<T>(items: T[], weights: number[], rng: Rng): T {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return items[Math.floor(rng() * items.length)];
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

function hasFresh(index: DrillIndex, key: PositionKey, s: ScheduleState): boolean {
  const seen = new Set<PositionKey>();
  const stack = [key];
  while (stack.length) {
    const k = stack.pop()!;
    if (seen.has(k) || !index.allowed.has(k)) continue;
    seen.add(k);
    const node = index.rep.nodes[k];
    if (node.turn === index.rep.side && node.edges.length && !s.seenThisRun.has(k)) return true;
    for (const e of node.edges) stack.push(e.nextKey);
  }
  return false;
}

/**
 * The least weight Maia gives a book reply. A full book has a dozen first moves
 * Maia almost never plays; at 5% together they outweighed 1...e5 and 1...c5.
 */
export const MAIA_FLOOR = 0.01;

export function maiaFactor(prob: number | undefined): number {
  return Math.max(MAIA_FLOOR, prob ?? 0);
}

export function pickOpponentEdge(
  index: DrillIndex,
  node: RepertoireNode,
  s: ScheduleState,
  rng: Rng,
  maiaProbs?: Record<string, number>,
): RepertoireEdge {
  const edges = node.edges.filter((e) => index.allowed.has(e.nextKey));
  const pool = edges.length ? edges : node.edges;
  const weights = pool.map((e) => {
    const next = index.rep.nodes[e.nextKey];
    const practice = next && next.edges.length ? positionWeight(e.nextKey, s) : 1;
    const fresh = hasFresh(index, e.nextKey, s) ? 4 : 1;
    return practice * fresh * (maiaProbs ? maiaFactor(maiaProbs[e.uci]) : 1);
  });
  return pickWeighted(pool, weights, rng);
}

export function bookEdge(node: RepertoireNode, uci: string): RepertoireEdge | undefined {
  return node.edges.find((e) => e.uci === uci);
}
