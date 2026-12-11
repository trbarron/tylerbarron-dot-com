// Which lines the drill plays: the opening branches to filter by, where a line
// starts (Branch Sprint or Full Line), and which reply the opponent picks.

import { formatLine } from './pgnTree';
import type { PositionKey, PositionStats, Repertoire, RepertoireEdge, RepertoireNode } from './types';

/** A move on the way to a position. */
export interface PathStep {
  uci: string;
  san: string;
  fromKey: PositionKey;
  key: PositionKey;
}

/** A top-level opening family, for the branch filter. */
export interface Branch {
  /** The moves to it, in UCI, joined by spaces: stable across imports of the same PGN. */
  id: string;
  /** "1. e4 c5" */
  label: string;
  key: PositionKey;
  path: PathStep[];
  lineCount: number;
}

/** The part of a repertoire one run drills. */
export interface DrillIndex {
  rep: Repertoire;
  /** Every position the run can reach. */
  allowed: Set<PositionKey>;
  /** Where each run starts in Full Line mode: the root, or each selected branch. */
  starts: { key: PositionKey; path: PathStep[] }[];
  /** Positions where the player has a move to find. */
  decisions: PositionKey[];
  /** How each allowed position is first reached, for its path from the root. */
  via: Map<PositionKey, { from: PositionKey; edge: RepertoireEdge } | { path: PathStep[] }>;
}

/** What the scheduler knows about the player's practice. */
export interface ScheduleState {
  /** Positions already asked this run. */
  seenThisRun: ReadonlySet<PositionKey>;
  /** History from earlier runs (and this one so far). */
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

/** The positions a run drills: everything, or what's reachable from the chosen branches. */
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

/** The moves from the root to `key`, the way the index first reached it. */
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

/**
 * How much a position needs practice: more for ones never practiced, missed
 * often, or answered slowly.
 */
export function positionWeight(key: PositionKey, s: ScheduleState): number {
  const stat = s.stats[key];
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

/** A Branch Sprint's target: a position to ask, unasked ones this run first. */
export function pickSprintTarget(index: DrillIndex, s: ScheduleState, rng: Rng): PositionKey {
  const fresh = index.decisions.filter((k) => !s.seenThisRun.has(k));
  const pool = fresh.length ? fresh : index.decisions;
  return pickWeighted(
    pool,
    pool.map((k) => positionWeight(k, s)),
    rng,
  );
}

/**
 * Where a Branch Sprint line starts: one move before the target, so the
 * opponent's move into it plays out first. `forced` is that move. A target the
 * player faces before any move (White's first) starts on the spot.
 */
export function sprintStart(
  index: DrillIndex,
  target: PositionKey,
): { key: PositionKey; path: PathStep[]; forced?: PathStep } {
  const path = pathTo(index, target);
  const last = path[path.length - 1];
  if (!last) return { key: target, path };
  return { key: last.fromKey, path: path.slice(0, -1), forced: last };
}

/** Whether any position reachable from `key` hasn't been asked this run. */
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

/** Maia's chance of a reply, floored so rare book lines still come up now and then. */
export function maiaFactor(prob: number | undefined): number {
  return Math.max(0.05, prob ?? 0);
}

/**
 * The opponent's reply at `node`: toward lines not yet drilled this run, then
 * toward positions that need practice, and (with Maia weighting) toward what
 * players at the chosen rating actually play.
 */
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

/** The book move(s) the player could have played: any of them counts. */
export function bookEdge(node: RepertoireNode, uci: string): RepertoireEdge | undefined {
  return node.edges.find((e) => e.uci === uci);
}
