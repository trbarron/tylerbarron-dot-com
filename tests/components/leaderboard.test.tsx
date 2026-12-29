import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Leaderboard, { type LeaderboardRow } from '~/components/Leaderboard';

const rows: LeaderboardRow[] = [
  { rank: 1, username: 'Ann', score: 1200 },
  { rank: 2, username: 'bo', score: -30, detail: '1✓ 2✗' },
];
const html = (props: Partial<Parameters<typeof Leaderboard>[0]>) =>
  renderToStaticMarkup(<Leaderboard rows={rows} empty="No scores yet today" {...props} />);
const count = (text: string, part: string) => text.split(part).length - 1;

describe('Leaderboard', () => {
  it('lists players as they spell their names, with scores and details', () => {
    const page = html({});
    expect(page).toContain('Ann');
    expect(page).toContain('1,200');
    expect(page).toContain('-30');
    expect(page).toContain('1✓ 2✗');
    expect(page).not.toContain('(you)');
  });

  it('marks this player once, whether or not they are in the top rows', () => {
    expect(count(html({ username: 'bo', you: rows[1] }), '(you)')).toBe(1);
    const outside = html({ username: 'cy', you: { rank: 71, username: 'cy', score: 5 } });
    expect(count(outside, '(you)')).toBe(1);
    expect(outside).toContain('71');
  });

  it('says when it is loading, empty or unavailable, and keeps old rows if a refresh fails', () => {
    expect(html({ rows: undefined })).toContain('role="status"');
    expect(html({ rows: [] })).toContain('No scores yet today');
    expect(html({ rows: undefined, failed: true })).toContain('Leaderboard unavailable.');
    expect(html({ failed: true })).toContain('Ann');
  });
});
