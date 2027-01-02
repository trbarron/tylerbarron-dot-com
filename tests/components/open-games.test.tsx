import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import OpenGames from '~/components/open-games';
import { timeAgo } from '~/utils/time-ago';

const NOW = 1_800_000_000_000;
const html = (props: Partial<Parameters<typeof OpenGames>[0]>) =>
  renderToStaticMarkup(<OpenGames games={[]} fetchedAt={NOW} onJoin={() => {}} {...props} />);
const games = [{ id: 'my-game', openedAt: NOW - 90_000, detail: '1/4 players' }];

describe('OpenGames', () => {
  it('lists each game with its detail and age', () => {
    const page = html({ games });
    expect(page).toContain('my-game');
    expect(page).toContain('1/4 players · 1m ago');
    expect(page).not.toContain('No open games yet');
  });

  it('says when it is loading, empty or unavailable, and keeps old games if a refresh fails', () => {
    expect(html({ games: undefined })).toContain('role="status"');
    expect(html({})).toContain('No open games yet');
    expect(html({ games: undefined, failed: true })).toContain('Open games unavailable.');
    expect(html({ games, failed: true })).toContain('my-game');
  });
});

it.each([
  [-5_000, '0s ago'], // the server's clock can run ahead of the browser's
  [59_999, '59s ago'],
  [60_000, '1m ago'],
  [3_599_999, '59m ago'],
  [3_600_000, '1h ago'],
])('timeAgo: %i ms is %s', (elapsed, text) => {
  expect(timeAgo(NOW - elapsed, NOW)).toBe(text);
});
