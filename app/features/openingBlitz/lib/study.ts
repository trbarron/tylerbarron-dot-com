import { type DrillIndex, type PathStep, pickWeighted, positionWeight, type ScheduleState } from './scheduler';
import {
  type AnswerLog,
  type PositionStats,
  type StoredAnswer,
  type PositionKey,
  type Repertoire,
  type RepertoireEdge,
} from './types';

export type StudyStart = DrillIndex['starts'][number];

export function moveNumber(rep: Repertoire, plies: number) {
  const [, turn, , , , full] = rep.nodes[rep.rootKey].fen.split(' ');
  return Number(full) + Math.floor((plies + Number(turn === 'b')) / 2);
}

export function extend(path: PathStep[], fromKey: string, edge: RepertoireEdge) {
  return [...path, { fromKey, san: edge.san, uci: edge.uci, key: edge.nextKey }];
}

// A shared tail can occur at different move numbers. Keep one route per board
// per depth, stopping at repeats as the drill does. Bound work on arbitrary imports.
export function studyStarts(index: DrillIndex, requested: number) {
  const { rep } = index;
  const found = new Map<string, StudyStart>();
  const seen = new Map<string, Set<number>>();
  const stack = [...index.starts];
  let first = Infinity,
    deepest = 0,
    visited = 0;
  let limited = false;
  while (stack.length) {
    const current = stack.pop()!;
    const { key, path } = current;
    if (path.length > 512 || ++visited > 200000) {
      limited = true;
      if (visited > 200000) break;
      continue;
    }
    const depths = seen.get(key) ?? new Set<number>();
    if (depths.has(path.length)) continue;
    depths.add(path.length);
    seen.set(key, depths);
    const node = rep.nodes[key];
    if (!node.edges.length) continue;
    if (node.turn === rep.side) {
      const number = moveNumber(rep, path.length);
      first = Math.min(first, number);
      deepest = Math.max(deepest, number);
      if (number >= requested) {
        if (!found.has(key)) found.set(key, current);
        continue;
      }
    }
    for (const edge of node.edges) {
      if (edge.nextKey === key || path.some((p) => p.fromKey === edge.nextKey)) continue;
      stack.push({ key: edge.nextKey, path: extend(path, key, edge) });
    }
  }
  return { starts: [...found.values()], first, deepest, limited };
}

export function pickStudyStart(starts: StudyStart[], state: ScheduleState, rng: () => number) {
  const fresh = starts.filter((s) => !state.seenThisRun.has(s.key));
  const pool = fresh.length ? fresh : starts;
  return pickWeighted(
    pool,
    pool.map((s) => positionWeight(s.key, state)),
    rng,
  );
}

export interface StudyPlan {
  index: DrillIndex;
  starts: StudyStart[];
  due: boolean;
  initial: StudyStart;
  stats: PositionStats;
}

export interface StudyLine {
  path: PathStep[];
  start: number;
  misses: Map<number, string>;
  revealed: boolean;
  wrong?: string;
  retry: boolean;
}

export function newStudyLine(path: PathStep[], retry = false): StudyLine {
  return { path, start: path.length, misses: new Map(), revealed: false, retry };
}

export function studyKey(rep: Repertoire, path: PathStep[]) {
  return path.at(-1)?.key ?? rep.rootKey;
}

export function finished(rep: Repertoire, line: StudyLine) {
  const key = studyKey(rep, line.path);
  return !rep.nodes[key].edges.length || line.path.some((p) => p.fromKey === key);
}

/** Undefined move means the player asked to see the answer. */
export function studyAnswer(rep: Repertoire, line: StudyLine, uci: string | undefined, san: string, at: number) {
  const key = studyKey(rep, line.path);
  const node = rep.nodes[key];
  const edge = node.edges.find((e) => e.uci === uci);
  const assisted = line.retry || line.misses.has(line.path.length);
  const answer: AnswerLog = {
    key,
    at,
    moves: line.path.map((p) => p.san),
    kind: 'book',
    outcome: edge ? 'right' : 'wrong',
    played: san,
    book: node.edges.map((e) => e.san),
    ms: null,
    points: 0,
    streak: 0,
    assisted,
    revealed: !uci,
  };
  const next: StudyLine = { ...line, wrong: undefined };
  if (edge) {
    next.path = extend(line.path, key, edge);
    next.revealed = false;
  } else {
    next.revealed = line.revealed || !uci;
    next.wrong = uci ? san : undefined;
    if (!line.misses.has(line.path.length)) next.misses = new Map(line.misses).set(line.path.length, san);
  }
  return { line: next, answer };
}

export function reviewQueue(queue: StudyStart[], cursor: number, missed: boolean) {
  if (!missed || queue.indexOf(queue[cursor]) !== cursor || queue.length - cursor <= 3) return queue;
  const next = [...queue];
  next.splice(cursor + 4, 0, queue[cursor]);
  return next;
}

export function commentFor(rep: Repertoire, step: PathStep | undefined) {
  return step && rep.nodes[step.fromKey].edges.find((e) => e.uci === step.uci)?.comment;
}

export function recallGroups(answers: StoredAnswer[]) {
  const groups = new Map<string, { label: string; correct: number; total: number; keys: Set<PositionKey> }>();
  for (const a of answers) {
    if (!a.recall) continue;
    const { days, input } = a.recall;
    const label = (input === 'board' ? 'Board' : 'Notation') + ' · ' + days + (days === 1 ? ' day' : ' days');
    const g = groups.get(label) ?? { label, correct: 0, total: 0, keys: new Set<PositionKey>() };
    g.keys.add(a.key);
    g.total++;
    if (a.outcome === 'right') g.correct++;
    groups.set(label, g);
  }
  return [...groups.values()];
}
