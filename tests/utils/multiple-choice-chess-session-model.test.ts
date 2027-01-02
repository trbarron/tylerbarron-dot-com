/**
 * One player's page against a server, over a network that loses, delays and
 * reorders answers. However a game goes, one fresh answer must put the page
 * right, and the page must be asking for one.
 */

import { Chess } from 'chess.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { PublicGame } from '~/contracts/multiple-choice-chess';
import {
  choicesReady,
  NEW_SESSION,
  pollInterval,
  receive,
  refused,
  saved,
  submit,
  type Session,
} from '~/utils/multiple-choice-chess/session';

type Color = 'white' | 'black';
const CLAIM_MS = 90_000;
/** Browsers run a hidden tab's timers at most this often. */
const HIDDEN_TAB_MS = 60_000;

function newGame(you: Color): PublicGame {
  const ranks = { rank_1: 0, rank_2: 0, rank_4: 0, rank_6: 0 };
  const side = (color: Color) => Object.fromEntries(Object.entries(ranks).map(([k, v]) => [`${color}_${k}`, v]));
  return {
    fen: new Chess().fen(),
    turn: 'white',
    white_score: 0,
    black_score: 0,
    white_moves: 0,
    black_moves: 0,
    ...side('white'),
    ...side('black'),
    status: 'waiting',
    result: '',
    result_reason: '',
    last_move: '',
    last_move_rank: 0,
    last_move_choices: '[]',
    created_at: 1,
    last_updated: 1,
    white_last_seen: 1,
    black_last_seen: 0,
    you,
  } as PublicGame;
}

/** The server's rules, as far as a page can tell. Every write gets a later `last_updated`. */
class Server {
  game: PublicGame;
  moves: string[] = [];
  private clock = 1;
  constructor(readonly you: Color) {
    this.game = newGame(you);
  }
  private write(change: Partial<PublicGame>) {
    this.game = { ...this.game, ...change, last_updated: ++this.clock };
  }
  join() {
    if (this.game.status === 'waiting') this.write({ status: 'active' });
  }
  legal(pick: number) {
    const moves = new Chess(this.game.fen).moves({ verbose: true });
    const m = moves[pick % moves.length];
    return { uci: `${m.from}${m.to}${m.promotion ?? ''}`, san: m.san, rank: 1 };
  }
  move(by: Color, { uci, san }: { uci: string; san: string }): boolean {
    if (this.game.status !== 'active' || this.game.turn !== by) return false;
    const chess = new Chess(this.game.fen);
    chess.move(san);
    this.moves.push(san);
    this.write({
      fen: chess.fen(),
      turn: by === 'white' ? 'black' : 'white',
      last_move: uci,
      last_move_rank: 1,
      ...(chess.isGameOver() ? { status: 'complete' as const, result: by } : {}),
    });
    return true;
  }
  resign(by: Color) {
    if (this.game.status === 'active')
      this.write({ status: 'complete', result: by === 'white' ? 'black' : 'white', result_reason: 'resignation' });
  }
  seen(by: Color) {
    this.game = { ...this.game, [`${by}_last_seen`]: ++this.clock };
  }
}

const pick = fc.nat(40);
const event = fc.oneof(
  { weight: 1, arbitrary: fc.record({ type: fc.constant('join' as const) }) },
  { weight: 5, arbitrary: fc.record({ type: fc.constant('poll' as const) }) },
  // An answer from up to six writes ago, overtaken on the way.
  { weight: 2, arbitrary: fc.record({ type: fc.constant('late poll' as const), ago: fc.integer({ min: 1, max: 6 }) }) },
  { weight: 4, arbitrary: fc.record({ type: fc.constant('choices' as const), stale: fc.boolean() }) },
  {
    weight: 6,
    arbitrary: fc.record({
      type: fc.constant('pick' as const),
      pick,
      // What the page hears: the answer, or nothing, whether or not the move was saved.
      answer: fc.constantFrom('heard', 'heard', 'lost after saving', 'lost before saving'),
      // The opponent can answer before the page hears its own move was saved.
      reply: fc.option(pick, { nil: null }),
    }),
  },
  { weight: 5, arbitrary: fc.record({ type: fc.constant('opponent moves' as const), pick }) },
  { weight: 2, arbitrary: fc.record({ type: fc.constant('opponent polls' as const) }) },
  { weight: 1, arbitrary: fc.record({ type: fc.constant('opponent resigns' as const) }) },
);
type Event = typeof event extends fc.Arbitrary<infer T> ? T : never;

function run(you: Color, events: Event[]) {
  const opponent: Color = you === 'white' ? 'black' : 'white';
  const server = new Server(you);
  const sent = [server.game];
  let session: Session = receive(NEW_SESSION, server.game);

  for (const e of events) {
    const before = session;
    switch (e.type) {
      case 'join':
        server.join();
        break;
      case 'poll':
        if (pollInterval(session.phase) !== null) session = receive(session, server.game);
        break;
      case 'late poll':
        session = receive(session, sent[Math.max(0, sent.length - 1 - e.ago)]);
        expect(session.lastUpdated).toBeGreaterThanOrEqual(before.lastUpdated);
        break;
      case 'choices':
        session = choicesReady(session, e.stale ? 'some other position' : (session.game?.fen ?? ''));
        if (e.stale) expect(session).toBe(before);
        break;
      case 'pick': {
        if (session.phase !== 'my_choosing') break;
        const chess = new Chess(session.game!.fen);
        const moves = chess.moves({ verbose: true });
        const m = moves[e.pick % moves.length];
        const move = { uci: `${m.from}${m.to}${m.promotion ?? ''}`, san: m.san, rank: 1 };
        session = submit(session, move);
        expect(session.phase).toBe('submitting');
        // Nothing heard while sending can interrupt it.
        expect(receive(session, server.game)).toBe(session);
        const arrived = e.answer !== 'lost before saving' && server.game.fen === before.game!.fen;
        const accepted = arrived && server.move(you, move);
        if (accepted && e.reply !== null)
          server.move(opponent, server.game.status === 'active' ? server.legal(e.reply) : move);
        session = accepted && e.answer === 'heard' ? saved(session) : refused(session, before);
        break;
      }
      case 'opponent moves':
        if (server.game.status === 'active' && server.game.turn === opponent)
          server.move(opponent, server.legal(e.pick));
        break;
      case 'opponent polls':
        server.seen(opponent);
        break;
      case 'opponent resigns':
        server.resign(opponent);
        break;
    }
    sent.push(server.game);
    if (before.phase === 'game_over') expect(session).toBe(before);
    // Never stuck: whenever the game is still on, the page is asking about it.
    if (session.phase !== 'game_over') expect(pollInterval(session.phase)).not.toBeNull();
  }
  return { session, server };
}

/** What the page should show, given only the server's state. */
const expected = ({ status, turn, you }: PublicGame) =>
  status === 'complete'
    ? ['game_over']
    : status === 'waiting'
      ? ['waiting_opponent']
      : turn === you
        ? ['my_thinking', 'my_choosing']
        : ['opp_turn'];

describe('a Multiple Choice Chess page', () => {
  it('is right after one fresh answer, whatever was lost before it', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom<Color>('white', 'black'),
        fc.array(event, { minLength: 5, maxLength: 60 }),
        (you, events) => {
          const { session, server } = run(you, [{ type: 'join' }, ...events]);
          const after = receive(session, server.game);
          expect(expected(server.game)).toContain(after.phase);
          expect(after.game?.fen).toBe(server.game.fen);
          if (after.phase !== 'game_over') {
            // The inactivity banner reads these.
            expect(after.game?.white_last_seen).toBe(server.game.white_last_seen);
            expect(after.game?.black_last_seen).toBe(server.game.black_last_seen);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('writes down every move once and in order, when no two moves pass between answers', async () => {
    const reliable = event.map((e): Event[] =>
      e.type === 'pick'
        ? [{ ...e, reply: null }, { type: 'poll' }]
        : e.type === 'late poll'
          ? [e]
          : [e, { type: 'poll' }, { type: 'choices', stale: false }],
    );
    await fc.assert(
      fc.property(
        fc.constantFrom<Color>('white', 'black'),
        fc.array(reliable, { minLength: 5, maxLength: 60 }),
        (you, events) => {
          const { session, server } = run(you, [{ type: 'join' }, { type: 'poll' }, ...events.flat()]);
          expect(session.history.map((m) => m.san)).toEqual(server.moves);
          session.history.forEach((m, i) => expect(m.color).toBe(i % 2 === 0 ? 'white' : 'black'));
        },
      ),
      { numRuns: 300 },
    );
  });

  it('is heard from often enough that a thinking player never looks gone', () => {
    for (const phase of ['my_thinking', 'my_choosing', 'opp_turn'] as const)
      expect(Math.max(pollInterval(phase)!, HIDDEN_TAB_MS)).toBeLessThan(CLAIM_MS);
  });

  it('shows a mating move it only hears about once the game is over', () => {
    const server = new Server('white');
    server.join();
    let session = receive(NEW_SESSION, server.game);
    for (const [mine, theirs] of [
      ['f2f3 f3', 'e7e5 e5'],
      ['g2g4 g4', 'd8h4 Qh4#'],
    ]) {
      session = choicesReady(session, server.game.fen);
      const [uci, san] = mine.split(' ');
      session = submit(session, { uci, san, rank: 1 });
      server.move('white', { uci, san });
      session = saved(session);
      const [replyUci, replySan] = theirs.split(' ');
      server.move('black', { uci: replyUci, san: replySan });
      session = receive(session, server.game);
    }
    expect(session.phase).toBe('game_over');
    expect(session.history.map((m) => m.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
  });
});
