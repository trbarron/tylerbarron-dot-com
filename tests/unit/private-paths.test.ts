import { afterEach, describe, expect, it, vi } from 'vitest';
import { loader } from '~/root';
import { isPrivatePath } from '~/utils/private-paths';

const PRIVATE = [
  '/book-club',
  '/Book-Club/room/host',
  '/%62ook-club/room',
  '/multiple-choice-chess/abc123/p_x',
  '/Multiple-Choice-Chess/abc123/p_x/',
  '/%6Dultiple-choice-chess/abc123/p_x',
];
const PUBLIC = [
  '/',
  '/blog/book-club',
  '/book-club-other',
  '/%xx',
  '/multiple-choice-chess',
  '/multiple-choice-chess/abc123',
  '/multiple-choice-chess/abc123/',
  '/collaborative-checkmate/abc123/white',
];

describe('private paths', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('covers book clubs and old chess links, however they are spelled', () => {
    for (const path of PRIVATE) expect(isPrivatePath(path), path).toBe(true);
    for (const path of PUBLIC) expect(isPrivatePath(path), path).toBe(false);
  });

  it('loads analytics everywhere else', async () => {
    vi.stubEnv('GA_TRACKING_ID', 'G-TEST');
    const id = async (path: string) =>
      (await loader({ request: new Request(`https://example.com${path}`) })).gaTrackingId;
    for (const path of PRIVATE) expect(await id(path), path).toBeNull();
    for (const path of PUBLIC) expect(await id(path), path).toBe('G-TEST');
  });
});
