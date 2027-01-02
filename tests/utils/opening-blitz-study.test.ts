import { describe, expect, it } from 'vitest';
import { buildRepertoire, parsePgn } from '~/features/opening-blitz/lib/pgn-tree';
import { dueKeys, localDay, matches, schedule, type ReviewCard } from '~/features/opening-blitz/lib/reviews';
import { buildIndex, openingBranches } from '~/features/opening-blitz/lib/scheduler';
import { STARTERS } from '~/features/opening-blitz/lib/starters';
import { memoryStore } from '~/features/opening-blitz/lib/storage';
import { isForcedStart } from '~/features/opening-blitz/lib/stats';
import {
  finished,
  moveNumber,
  newStudyLine,
  reviewQueue,
  studyAnswer,
  studyKey,
  studyStarts,
} from '~/features/opening-blitz/lib/study';
import type { AnswerLog, Repertoire, Side } from '~/features/opening-blitz/lib/types';

async function starter(id: string) {
  const s = STARTERS.find((x) => x.id === id)!;
  return buildRepertoire(parsePgn(await s.loadPgn()), { name: s.name, side: s.side, source: 'starter', id });
}

function rep(pgn: string, side: Side) {
  return buildRepertoire(parsePgn(pgn), { name: 't', side, source: 'pgn', id: 't' });
}

const sans = (r: Repertoire, start: { path: { san: string }[] }) => start.path.map((p) => p.san).join(' ');

describe('study starting move', () => {
  it('numbers moves from the root position', () => {
    const r = rep('1. e4 e5 2. Nf3 *', 'white');
    expect([0, 1, 2, 8].map((p) => moveNumber(r, p))).toEqual([1, 1, 2, 5]);
  });

  it('starts White at move five after four full moves of the chosen branch', async () => {
    const r = await starter('starter-2027-white');
    const e5 = openingBranches(r).find((b) => b.label.startsWith('1. e4 e5'))!;
    const { starts } = studyStarts(buildIndex(r, [e5.id]), 5);
    const line = starts.find((s) => sans(r, s) === 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6');
    expect(line).toBeDefined();
    expect(starts.every((s) => s.path.length >= 8 && s.path[1].san === 'e5')).toBe(true);
    expect(r.nodes[line!.key].edges.map((e) => e.san)).toContain('e5');
  });

  it('starts Black at move four after White’s fourth move', async () => {
    const r = await starter('starter-2027-black');
    const { starts } = studyStarts(buildIndex(r, null), 4);
    const line = starts.find((s) => sans(r, s) === 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5');
    expect(line).toBeDefined();
    expect(r.nodes[line!.key].edges.map((e) => e.san)).toContain('d5');
    expect(starts.every((s) => s.path.length >= 7 && s.path.length % 2 === 1)).toBe(true);
  });

  it('respects a FEN that starts on Black’s turn', () => {
    const r = rep(
      '[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]\n\n1... e5 2. Nf3 Nc6 3. Bc4 Bc5 *',
      'black',
    );
    expect(moveNumber(r, 0)).toBe(1);
    const { starts } = studyStarts(buildIndex(r, null), 3);
    expect(starts.map((s) => sans(r, s))).toEqual(['e5 Nf3 Nc6 Bc4']);
  });

  it('reports the deepest move when every line ends before the request', () => {
    const r = rep('1. e4 e5 2. Nf3 Nc6 3. Bb5 *', 'white');
    const result = studyStarts(buildIndex(r, null), 9);
    expect(result.starts).toEqual([]);
    expect(result.deepest).toBe(3);
  });

  it('keeps one route per board when lines transpose', () => {
    const r = rep('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *\n\n1. e4 e5 2. Bc4 Nf6 3. Nf3 Nc6 *', 'white');
    const { starts } = studyStarts(buildIndex(r, null), 3);
    // Both orders reach the same position after Black's second move, at different
    // move numbers; the repeated board after move three is offered once.
    const keys = starts.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('stops at a repeated position', () => {
    const r = rep('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 *', 'white');
    const { starts } = studyStarts(buildIndex(r, null), 6);
    expect(starts).toEqual([]);
  });
});

describe('study answers', () => {
  const r = rep('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 *', 'white');
  const line = () => newStudyLine([]);

  it('accepts a book move and records one independent answer', () => {
    const { line: next, answer } = studyAnswer(r, line(), 'e2e4', 'e4', 1);
    expect(next.path.map((p) => p.san)).toEqual(['e4']);
    expect(answer).toMatchObject({ outcome: 'right', assisted: false, revealed: false });
  });

  it('marks a retry after a miss as assisted, and a reveal as a miss', () => {
    const miss = studyAnswer(r, line(), 'd2d4', 'd4', 1);
    expect(miss.answer).toMatchObject({ outcome: 'wrong', assisted: false });
    expect(miss.line.wrong).toBe('d4');
    const reveal = studyAnswer(r, miss.line, undefined, 'Show move', 2);
    expect(reveal.answer).toMatchObject({ outcome: 'wrong', assisted: true, revealed: true });
    expect(reveal.line.revealed).toBe(true);
    const hit = studyAnswer(r, reveal.line, 'e2e4', 'e4', 3);
    expect(hit.answer).toMatchObject({ outcome: 'right', assisted: true });
    expect([...hit.line.misses]).toEqual([[0, 'd4']]);
  });

  it('marks every answer on a retried line as assisted', () => {
    expect(studyAnswer(r, newStudyLine([], true), 'e2e4', 'e4', 1).answer.assisted).toBe(true);
  });

  it('finishes when the line runs out', () => {
    let l = line();
    l = studyAnswer(r, l, 'e2e4', 'e4', 1).line;
    expect(finished(r, l)).toBe(false);
    const c5 = r.nodes[studyKey(r, l.path)].edges.find((e) => e.san === 'c5')!;
    l = { ...l, path: [...l.path, { fromKey: studyKey(r, l.path), san: 'c5', uci: c5.uci, key: c5.nextKey }] };
    l = studyAnswer(r, l, 'g1f3', 'Nf3', 2).line;
    expect(finished(r, l)).toBe(true);
  });
});

describe('due queue', () => {
  const card = (key: string) => ({ key, path: [] });
  const q = ['a', 'b', 'c', 'd', 'e'].map(card);

  it('revisits a miss after three other positions', () => {
    expect(reviewQueue(q, 0, true).map((s) => s.key)).toEqual(['a', 'b', 'c', 'd', 'a', 'e']);
  });

  it('does not revisit when fewer than three positions remain, or twice', () => {
    expect(reviewQueue(q, 2, true)).toBe(q);
    const once = reviewQueue(q, 0, true);
    expect(reviewQueue(once, 4, true)).toBe(once);
    expect(reviewQueue(q, 0, false)).toBe(q);
  });
});

describe('review schedule', () => {
  // Local noon avoids depending on the test machine's time zone.
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
  const answer = (outcome: AnswerLog['outcome'], when: number, book = ['e4']): AnswerLog => ({
    key: 'k',
    at: when,
    moves: [],
    kind: 'book',
    outcome,
    played: outcome === 'right' ? book[0] : 'd4',
    book,
    ms: null,
    points: 0,
    streak: 0,
  });
  const step = (prev: ReviewCard | undefined, outcome: AnswerLog['outcome'], when: number) =>
    schedule(prev, 'r', answer(outcome, when), 'board');

  it('follows 1, 3 and reset intervals across days', () => {
    const jan1 = step(undefined, 'right', at(2027, 1, 1));
    expect(jan1.card.due).toBe(localDay(at(2027, 1, 2)));
    expect(jan1.recall).toBeUndefined();
    const jan2 = step(jan1.card, 'right', at(2027, 1, 2));
    expect(jan2.card.due).toBe(localDay(at(2027, 1, 5)));
    expect(jan2.recall).toEqual({ days: 1, input: 'board' });
    const jan5 = step(jan2.card, 'wrong', at(2027, 1, 5));
    expect(jan5.card.due).toBe(localDay(at(2027, 1, 6)));
    expect(jan5.recall).toEqual({ days: 3, input: 'board' });
  });

  it('keeps the due date for early correct practice', () => {
    const first = step(undefined, 'right', at(2027, 1, 1)).card;
    expect(step(first, 'right', at(2027, 1, 1, 18)).card).toBe(first);
  });

  it('counts local midnight, not 24 hours, including across daylight saving', () => {
    const lateNight = at(2027, 3, 13, 23);
    const card = step(undefined, 'right', lateNight).card;
    expect(card.due).toBe(localDay(at(2027, 3, 14, 0)));
    expect(localDay(at(2027, 3, 15, 0)) - localDay(at(2027, 3, 14, 0))).toBe(1);
    expect(localDay(at(2027, 11, 8, 0)) - localDay(at(2027, 11, 7, 0))).toBe(1);
  });

  it('caps at 30 days', () => {
    let card = step(undefined, 'right', at(2027, 1, 1)).card;
    for (let i = 0; i < 8; i++) {
      const d = new Date(Date.UTC(1970, 0, 1 + card.due));
      card = step(card, 'right', at(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())).card;
    }
    expect(card.due - card.lastDay).toBe(30);
  });

  it('starts over when the accepted answers change', () => {
    const first = step(undefined, 'right', at(2027, 1, 1)).card;
    const changed = schedule(first, 'r', answer('right', at(2027, 1, 1, 13), ['d4']), 'board');
    expect(changed.card).toMatchObject({ level: 0, moves: 'd4' });
  });

  it('orders overdue positions first, then recent misses', () => {
    const base = { repertoireId: 'r', moves: '', level: 0, lastDay: 0 };
    const cards: ReviewCard[] = [
      { ...base, key: 'later', due: 12, missed: false },
      { ...base, key: 'missed', due: 10, missed: true },
      { ...base, key: 'old', due: 9, missed: false },
      { ...base, key: 'future', due: 11, missed: false },
      { ...base, key: 'right', due: 10, missed: false },
    ];
    expect(dueKeys(cards, 10, {})).toEqual(['old', 'missed', 'right']);
  });
});

describe('review storage', () => {
  const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bc4 *\n\n1. d4 d5 2. c4 *';
  const answer = (key: string, played: string, book: string[], moves: string[] = []): AnswerLog => ({
    key,
    at: new Date(2027, 0, 1, 12).getTime(),
    moves,
    kind: 'book',
    outcome: 'right',
    played,
    book,
    ms: null,
    points: 0,
    streak: 0,
  });

  it('schedules study and timed answers but not practice runs or assisted moves', async () => {
    const store = memoryStore();
    const r = rep(pgn, 'white');
    await store.put(r);
    const root = answer(r.rootKey, 'e4', ['e4', 'd4']);
    await store.addAnswer({ id: '1', repertoireId: r.id, timed: false }, root);
    await store.addAnswer({ id: '2', repertoireId: r.id, timed: false, study: 'line' }, { ...root, assisted: true });
    expect(await store.cards(r.id)).toEqual([]);
    await store.addAnswer({ id: '3', repertoireId: r.id, timed: false, study: 'line' }, root);
    expect((await store.cards(r.id)).map((c) => c.key)).toEqual([r.rootKey]);
  });

  it('keeps the schedule when a replacement reorders lines and drops changed answers', async () => {
    const store = memoryStore();
    const r = rep(pgn, 'white');
    await store.put(r);
    const run = { id: '1', repertoireId: r.id, timed: true };
    const afterE5 = r.nodes[r.nodes[r.nodes[r.rootKey].edges[0].nextKey].edges[0].nextKey];
    await store.addAnswer(run, answer(r.rootKey, 'e4', ['e4', 'd4']));
    await store.addAnswer(run, answer(afterE5.key, 'Nf3', ['Nf3'], ['e4', 'e5']));

    const reordered = rep('1. d4 d5 2. c4 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'white');
    await store.put(reordered);
    expect((await store.cards(r.id)).length).toBe(2);
    expect((await store.cards(r.id)).every((c) => matches(reordered, c))).toBe(true);

    await store.put(rep('1. e4 e5 2. Bc4 *\n\n1. d4 d5 2. c4 *', 'white'));
    expect((await store.cards(r.id)).map((c) => c.key)).toEqual([r.rootKey]);

    await store.remove(r.id);
    expect(await store.cards(r.id)).toEqual([]);
  });

  it('logs the forced first move but leaves it out of reviews and stats', async () => {
    const store = memoryStore();
    const r = rep('1. e4 e5 2. Nf3 *', 'white');
    expect(isForcedStart(r, r.rootKey)).toBe(true);
    expect(isForcedStart(rep('1. e4 e5 2. Nf3 *', 'black'), r.rootKey)).toBe(false);
    const run = { id: '1', repertoireId: r.id, timed: true };
    await store.addAnswer(run, { ...answer(r.rootKey, 'e4', ['e4']), outcome: 'wrong' });
    expect(await store.cards(r.id)).toEqual([]);
    expect(await store.getStats(r.id)).toEqual({});
    expect((await store.getLog(r.id)).answers).toHaveLength(1);
  });

  it('does not overwrite a scheduled card when enrolling old positions', async () => {
    const store = memoryStore();
    const r = rep(pgn, 'white');
    await store.addAnswer({ id: '1', repertoireId: r.id, timed: true }, answer(r.rootKey, 'e4', ['e4', 'd4']));
    const before = await store.cards(r.id);
    await store.enroll([{ ...before[0], level: -1, due: 0 }]);
    expect(await store.cards(r.id)).toEqual(before);
  });
});
