/** CDN base is read from env at module load, so we stub `VITE_CDN_URL` before importing. */

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

const CDN = 'https://cdn.test';
let cdn: typeof import('~/utils/cdn');

beforeAll(async () => {
  vi.stubEnv('VITE_CDN_URL', CDN);
  vi.resetModules();
  cdn = await import('~/utils/cdn');
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe('getImageUrl', () => {
  it('composes a CDN /images/ URL', () => {
    expect(cdn.getImageUrl('SSBM/falco1.jpg')).toBe(`${CDN}/images/SSBM/falco1.jpg`);
  });

  it('strips a leading slash from the input path', () => {
    expect(cdn.getImageUrl('/SSBM/falco1.jpg')).toBe(`${CDN}/images/SSBM/falco1.jpg`);
  });
});
