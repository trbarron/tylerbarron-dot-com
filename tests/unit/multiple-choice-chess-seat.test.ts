import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientLoaderFunctionArgs } from 'react-router';
import { addSeat, parseSeats } from '~/features/multiple-choice-chess/lib/seat';

const KEY = 'multipleChoiceChess:seats';
// The old link's page imports the site footer, which shows the build's version.
vi.mock('~/components/page', () => ({ default: () => null }));

const white = { gameId: 'abc123', playerId: 'p_white' };
const black = { gameId: 'abc123', playerId: 'p_black' };

function fakeStorage(blocked = false) {
  const store = new Map<string, string>();
  const refuse = () => {
    if (blocked) throw new Error('SecurityError');
  };
  return {
    getItem: (key: string) => (refuse(), store.get(key) ?? null),
    setItem: (key: string, value: string) => (refuse(), void store.set(key, value)),
    removeItem: (key: string) => (refuse(), void store.delete(key)),
  };
}

/** A page load: the module starts again, in `tab` of `browser`. */
async function load(browser = fakeStorage(), tab = fakeStorage()) {
  vi.resetModules();
  vi.stubGlobal('localStorage', browser);
  vi.stubGlobal('sessionStorage', tab);
  return import('~/features/multiple-choice-chess/lib/seat');
}

afterEach(() => vi.unstubAllGlobals());

describe('the list of seats', () => {
  it('puts the newest first, one per game, and drops the oldest', () => {
    expect(addSeat([{ gameId: 'other', playerId: 'p_1' }, white], black)).toEqual([
      black,
      { gameId: 'other', playerId: 'p_1' },
    ]);
    let seats = [white];
    for (let i = 0; i < 20; i++) seats = addSeat(seats, { gameId: String(i), playerId: 'p' });
    expect(seats).toHaveLength(20);
    expect(seats[0].gameId).toBe('19');
    expect(seats).not.toContainEqual(white);
  });

  it('leaves out anything unreadable', () => {
    for (const raw of [null, '', 'not json', 'null', '{}', '"p_white"']) expect(parseSeats(raw)).toEqual([]);
    expect(parseSeats(JSON.stringify([null, 3, { gameId: 'x' }, white]))).toEqual([white]);
  });
});

describe('a saved seat', () => {
  it('is found again after a reload, and in a new tab', async () => {
    const browser = fakeStorage();
    const tab = fakeStorage();
    (await load(browser, tab)).saveSeat(white);
    expect((await load(browser, tab)).findPlayerId('abc123')).toBe('p_white');
    expect((await load(browser, tab)).findPlayerId('ABC123')).toBe('p_white');
    expect((await load(browser)).findPlayerId('abc123')).toBe('p_white');
  });

  it('belongs to one game and one browser', async () => {
    const browser = fakeStorage();
    (await load(browser)).saveSeat(white);
    expect((await load(browser)).findPlayerId('zzz999')).toBeNull();
    expect((await load()).findPlayerId('abc123')).toBeNull();
  });

  it('stays with its tab when another tab takes the other side', async () => {
    const browser = fakeStorage();
    const [first, second] = [fakeStorage(), fakeStorage()];
    (await load(browser, first)).saveSeat(white);
    (await load(browser, second)).saveSeat(black);
    expect((await load(browser, first)).findPlayerId('abc123')).toBe('p_white');
    expect((await load(browser, second)).findPlayerId('abc123')).toBe('p_black');
  });

  it('lasts until the page reloads when the browser blocks storage', async () => {
    const blocked = fakeStorage(true);
    const seat = await load(blocked, blocked);
    expect(seat.findPlayerId('abc123')).toBeNull();
    seat.saveSeat(white);
    expect(seat.findPlayerId('abc123')).toBe('p_white');
  });

  it('keeps only the game and player ids of what the server sent', async () => {
    const browser = fakeStorage();
    const seat = await load(browser);
    seat.saveSeat({ ...white, state: {} } as typeof white);
    expect(JSON.parse(browser.getItem(KEY)!)).toEqual([white]);
  });
});

describe('an old link, ending in a player id', () => {
  let browser: ReturnType<typeof fakeStorage>;
  beforeEach(() => void (browser = fakeStorage()));

  const open = async (gameId: string, playerId: string) => {
    const { findPlayerId } = await load(browser);
    const { clientLoader } = await import('~/routes/multiple-choice-chess.$gameId.$playerId');
    let thrown: unknown;
    try {
      clientLoader({ params: { gameId, playerId } } as unknown as ClientLoaderFunctionArgs);
    } catch (response) {
      thrown = response;
    }
    return { response: thrown as Response, playerId: findPlayerId(gameId) };
  };

  it('saves the seat and replaces the address with the game’s own', async () => {
    const { response, playerId } = await open('ABC123', 'p_white');
    expect(response.headers.get('Location')).toBe('/multiple-choice-chess/abc123');
    expect(response.headers.get('X-Remix-Replace')).toBe('true');
    expect(playerId).toBe('p_white');
  });

  it('keeps the saved seat when the link ends in something else', async () => {
    (await load(browser)).saveSeat(white);
    const { response, playerId } = await open('abc123', 'board');
    expect(response.headers.get('Location')).toBe('/multiple-choice-chess/abc123');
    expect(playerId).toBe('p_white');
  });
});
