/** A renamed post's old URL, comments and feed entry all carry over (`formerSlug` frontmatter). */

import { describe, expect, it, vi } from 'vitest';
import { loader as blogLoader } from '~/routes/blog.$slug';
import { loader as feedLoader } from '~/routes/feed[.]xml';
import { getAllPostMeta } from '~/utils/posts.server';

vi.mock('~/components/footer', () => ({ default: () => null }));

const open = (slug: string) =>
  blogLoader({ params: { slug } } as unknown as Parameters<typeof blogLoader>[0]).catch((thrown: Response) => thrown);

describe('renamed posts', () => {
  it('redirects every former URL to the current one', async () => {
    const renamed = (await getAllPostMeta({ includeUnlisted: true })).filter((post) => post.formerSlug);
    expect(renamed.length).toBeGreaterThan(20);
    for (const { slug, formerSlug } of renamed) {
      const response = (await open(formerSlug!)) as Response;
      expect(response.status, formerSlug).toBe(301);
      expect(response.headers.get('Location')).toBe(`/blog/${slug}`);
    }
  });

  it('still answers 404 for a post that never existed', async () => {
    expect(((await open('no-such-post')) as Response).status).toBe(404);
  });

  it('keeps the first id in the feed and links to the current URL', async () => {
    const feed = await (await feedLoader()).text();
    expect(feed).toContain('<link>https://tylerbarron.com/blog/barron-squares</link>');
    expect(feed).toContain('<guid isPermaLink="true">https://tylerbarron.com/blog/barronSquares</guid>');
    expect(feed).toContain('<guid isPermaLink="true">https://tylerbarron.com/blog/triple-bypass</guid>');
  });
});
