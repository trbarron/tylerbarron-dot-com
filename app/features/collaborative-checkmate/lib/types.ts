// Shared by the Collaborative Checkmate server and client. Rules: docs/collaborative-checkmate.md.

import type { PlayerAction, PublicGame } from '~/contracts/collaborative-checkmate';

export const GamePhase = {
  SETUP: 'setup',
  TEAM1_SELECTION: 'team1_selection',
  TEAM1_COMPUTING: 'team1_computing',
  TEAM2_SELECTION: 'team2_selection',
  TEAM2_COMPUTING: 'team2_computing',
  COOLDOWN: 'cooldown',
} as const;

export type GamePhaseType = (typeof GamePhase)[keyof typeof GamePhase];

export const SEATS = ['t1p1', 't1p2', 't2p1', 't2p2'] as const;
export type SeatKey = (typeof SEATS)[number];
export type Team = 1 | 2;

/** The seats people can take. Against Maia, Black's stay empty. */
export const seatsIn = (game: { elo: number | null }): readonly SeatKey[] =>
  game.elo ? SEATS.filter((s) => teamOf(s) === 1) : SEATS;

export const SELECTION_MS = 15_000;
export const POLL_MS = 500;
/** A seated player who hasn't polled for this long gives up their seat. */
export const SEAT_TIMEOUT_MS = 30_000;

export const GAME_ID_RE = /^[a-z0-9_-]{1,32}$/;
export const PLAYER_ID_RE = /^[A-Za-z0-9_.-]{1,24}$/;

export type { PlayerAction, PublicGame };
export type LogEntry = PublicGame['log'][number];

export type GameResult = NonNullable<PublicGame['result']>;

export function teamOf(seat: SeatKey): Team {
  return seat.startsWith('t1') ? 1 : 2;
}

export function selectionPhase(team: Team): GamePhaseType {
  return team === 1 ? GamePhase.TEAM1_SELECTION : GamePhase.TEAM2_SELECTION;
}
