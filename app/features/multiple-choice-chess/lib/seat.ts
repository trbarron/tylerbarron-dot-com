// Which side this browser plays in each game: the player id the server gave it
// for creating or joining. Anyone with the id can move for that side, so it's
// saved here and never put in a URL.
//
// It's saved twice. The tab's own copy is read first, so two tabs can hold the
// two sides of one game; the browser's copy is for coming back in a new tab.

import { parseJson, readStorage, writeJson } from '~/utils/browser-storage';

export interface Seat {
  gameId: string;
  playerId: string;
}

const KEY = 'multipleChoiceChess:seats';
/** More than anyone has going at once: a game expires a day after its last move. */
const KEPT = 20;

/** The saved seats, newest first. Anything unreadable is left out. */
export function parseSeats(raw: string | null): Seat[] {
  const saved = parseJson(raw);
  if (!Array.isArray(saved)) return [];
  return saved.filter((seat) => typeof seat?.gameId === 'string' && typeof seat?.playerId === 'string');
}

export const addSeat = (seats: Seat[], seat: Seat): Seat[] =>
  [seat, ...seats.filter(({ gameId }) => gameId !== seat.gameId)].slice(0, KEPT);

/** This tab's seats. In memory too, so a game can be played with storage blocked, until the page reloads. */
let tab: Seat[] | undefined;

function tabSeats(): Seat[] {
  try {
    tab ??= parseSeats(sessionStorage.getItem(KEY));
  } catch {
    tab = [];
  }
  return tab;
}

export function saveSeat({ gameId, playerId }: Seat) {
  const seat = { gameId, playerId };
  tab = addSeat(tabSeats(), seat);
  try {
    sessionStorage.setItem(KEY, JSON.stringify(tab));
  } catch {
    // Blocked or full.
  }
  writeJson(KEY, addSeat(parseSeats(readStorage(KEY)), seat));
}

/** This browser's player id in a game, or null when it isn't playing. */
export function findPlayerId(gameId: string): string | null {
  const isGame = (seat: Seat) => seat.gameId === gameId.toLowerCase();
  return (tabSeats().find(isGame) ?? parseSeats(readStorage(KEY)).find(isGame))?.playerId ?? null;
}
