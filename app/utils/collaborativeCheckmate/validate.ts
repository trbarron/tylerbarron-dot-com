import { PlayerAction, gameCode, playerName } from '~/contracts/collaborativeCheckmate';

const GAME_CODE = gameCode();
const PLAYER_NAME = playerName();

/** Game codes are typed by players; they're matched case-insensitively. */
export const parseGameId = (raw: unknown): string | null => GAME_CODE.safeParse(raw).data ?? null;

export const parsePlayerId = (raw: unknown): string | null => PLAYER_NAME.safeParse(raw).data ?? null;

export const parseAction = (raw: unknown): PlayerAction | null => PlayerAction.safeParse(raw).data ?? null;
