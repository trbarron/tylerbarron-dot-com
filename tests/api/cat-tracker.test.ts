import { afterEach, describe, expect, it, vi } from 'vitest';
import { loader } from '~/routes/cat-tracker._index';

// The footer reads constants that only a build defines.
vi.mock('~/components/footer', () => ({ default: () => null }));

const answer = (body: object) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ statusCode: 200, body: JSON.stringify(body), isBase64Encoded: false })),
  );

// Captured from the live API.
const AWAY = {
  work_time: '6:21:42',
  is_present: false,
  tuni_time: '4:10:50',
  checo_time: '2:10:52',
  cat: null,
};

describe('cat tracker loader', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['neither cat is there', AWAY],
    ['a cat is there', { ...AWAY, is_present: true, cat: 'Tuni' }],
  ])('loads when %s', async (_, body) => {
    answer(body);
    const result = await loader();
    expect(result).toMatchObject({ basicData: body });
  });

  it('answers 500 when the API returns something else', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answer({ message: 'Internal server error' });
    const result = await loader();
    expect('init' in result ? result.init?.status : undefined).toBe(500);
  });
});
