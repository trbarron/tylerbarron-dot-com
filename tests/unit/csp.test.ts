import { describe, it, expect, afterEach, vi } from 'vitest';
import { allowsEval, contentSecurityPolicy } from '~/utils/csp.server';

const scriptSrc = (path: string) =>
  contentSecurityPolicy(path)
    .split('; ')
    .find((d) => d.startsWith('script-src'))!;

describe('contentSecurityPolicy', () => {
  it('lets pages compile WASM but not eval', () => {
    for (const path of ['/', '/blog/anything', '/multiple-choice-chess/abc123/p_x', '/chesser-guesser']) {
      expect(scriptSrc(path), path).toContain("'wasm-unsafe-eval'");
      expect(scriptSrc(path), path).not.toContain("'unsafe-eval'");
    }
  });

  it('allows eval on the Maia pages only, however their URLs are spelled', () => {
    for (const path of [
      '/marginal-maia-mentor',
      '/marginal-maia-mentor/',
      '/Marginal-Maia-Mentor',
      '/opening-blitz',
      '/Opening-Blitz/',
      '/beyond-the-book',
    ]) {
      expect(scriptSrc(path), path).toContain("'unsafe-eval'");
    }
    // Not a prefix match: nothing under or beside it inherits the grant.
    expect(allowsEval('/marginal-maia-mentor/x')).toBe(false);
    expect(allowsEval('/marginal-maia-mentor-2')).toBe(false);
    expect(allowsEval('/blog/marginal-maia-mentor')).toBe(false);
    expect(allowsEval('/opening-blitz/x')).toBe(false);
  });

  it('is otherwise the same policy on every page', () => {
    const strip = (p: string) => contentSecurityPolicy(p).replace(/'(wasm-)?unsafe-eval'/, 'EVAL');
    expect(strip('/marginal-maia-mentor')).toBe(strip('/'));
    expect(contentSecurityPolicy('/')).toContain("frame-ancestors 'none'");
  });

  describe('image CDN', () => {
    afterEach(() => vi.unstubAllEnvs());
    const directive = (name: string) =>
      contentSecurityPolicy('/')
        .split('; ')
        .find((d) => d.startsWith(name))!;

    it('allows images and media from the configured CDN origin', () => {
      vi.stubEnv('VITE_CDN_URL', 'https://cdn.example.com/images/');
      expect(directive('img-src')).toContain(' https://cdn.example.com ');
      expect(directive('media-src')).toBe("media-src 'self' https://cdn.example.com");
    });

    it('adds nothing when no CDN is configured or the value is not a URL', () => {
      for (const value of ['', 'not a url']) {
        vi.stubEnv('VITE_CDN_URL', value);
        expect(directive('img-src')).toBe(
          "img-src 'self' data: blob: https://www.googletagmanager.com https://*.google-analytics.com",
        );
        expect(directive('media-src')).toBe("media-src 'self'");
      }
    });
  });
});
