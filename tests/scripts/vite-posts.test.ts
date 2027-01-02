import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { buildPostsIndex, containsMath, mdxPosts, readFrontmatter } from '../../scripts/lib/vite-posts.mjs';

type MdxTransform = (source: string, id: string) => Promise<{ code: string } | undefined>;

function hasTransform(plugin: object): plugin is { transform: MdxTransform } {
  return 'transform' in plugin && typeof plugin.transform === 'function';
}

function compileMdx(source: string, id: string) {
  const plugin = mdxPosts();
  if (!hasTransform(plugin)) {
    throw new Error('mdxPosts() did not expose a transform hook');
  }
  return plugin.transform(source, id);
}

describe('mdxPosts', () => {
  it('adds dimensions to local Markdown images and leaves remote images alone', async () => {
    const source = [
      '![Local](/images/posts/fastball-mph-difference/bb-01-contact-pct.png)',
      '',
      '![Remote](https://example.com/image.png)',
    ].join('\n');
    const compiled = await compileMdx(source, 'image-test.mdx');

    expect(compiled?.code).toMatch(/alt: "Local",\s*width: "1791",\s*height: "1128"/);
    expect(compiled?.code).toMatch(/alt: "Remote"\s*}/);
  });

  it('adds unique id slugs and anchor links to h2–h4 headings and wraps tables', async () => {
    const source = [
      '## The Problem',
      '',
      '### Details',
      '',
      '## The Problem',
      '',
      '| A | B |',
      '|---|---|',
      '| 1 | 2 |',
    ].join('\n');
    const compiled = await compileMdx(source, 'anchors-test.mdx');

    expect(compiled?.code).toContain('id: "the-problem"');
    expect(compiled?.code).toContain('id: "details"');
    expect(compiled?.code).toContain('id: "the-problem-2"');
    expect(compiled?.code).toContain('href: "#the-problem"');
    expect(compiled?.code).toContain('className: "heading-anchor"');
    expect(compiled?.code).toContain('className: "prose-table-wrap"');
  });
});

describe('readFrontmatter', () => {
  it('reads the YAML block at the top of a post', () => {
    expect(readFrontmatter('---\ntitle: "Hello"\ntype: project\n---\n# Body')).toEqual({
      title: 'Hello',
      type: 'project',
    });
  });

  it('is empty for a post without one', () => {
    expect(readFrontmatter('# Just a heading')).toEqual({});
  });

  it('reads a bare `no` as false, as the posts were written against', () => {
    expect(readFrontmatter('---\nai: no\ncomments: false\n---\n')).toEqual({ ai: false, comments: false });
  });
});

describe('buildPostsIndex', () => {
  it('indexes frontmatter by slug, with ISO dates and an ogImage only when the card exists', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posts-'));
    const posts = path.join(dir, 'posts');
    const og = path.join(dir, 'public', 'images', 'og');
    fs.mkdirSync(posts);
    fs.mkdirSync(og, { recursive: true });
    fs.writeFileSync(path.join(posts, 'a.mdx'), '---\ntitle: A\ndate: 2025-12-31\n---\nbody');
    fs.writeFileSync(path.join(posts, 'b.mdx'), '---\ntitle: B\ndate: 2024-01-02\nunlisted: true\n---\nbody');
    fs.writeFileSync(path.join(posts, 'notes.txt'), 'ignored');
    fs.writeFileSync(path.join(og, 'a.png'), '');

    expect(buildPostsIndex(posts, path.join(dir, 'public'))).toEqual({
      a: { title: 'A', date: '2025-12-31T00:00:00.000Z', readingMinutes: 1, ogImage: '/images/og/a.png' },
      b: { title: 'B', date: '2024-01-02T00:00:00.000Z', unlisted: true, readingMinutes: 1 },
    });
  });

  it('gives every real post a title and a parseable date, and never a body', () => {
    const index = buildPostsIndex();
    const slugs = fs.readdirSync('posts').filter((f) => f.endsWith('.mdx'));
    expect(Object.keys(index)).toHaveLength(slugs.length);
    for (const [slug, frontmatter] of Object.entries(index) as [string, Record<string, unknown>][]) {
      expect(typeof frontmatter.title, slug).toBe('string');
      expect(Number.isNaN(new Date(frontmatter.date as string).getTime()), slug).toBe(false);
    }
    // The whole index stays small: it is what the homepage, feed and sitemap load.
    expect(JSON.stringify(index).length).toBeLessThan(slugs.length * 600);
  });

  it('gives every listed post from 2027 on a one-line subtitle for its link preview', () => {
    const missing = Object.entries(buildPostsIndex() as Record<string, Record<string, unknown>>)
      .filter(([, { date, unlisted }]) => (date as string) >= '2027' && !unlisted)
      .filter(([, { subtitle }]) => typeof subtitle !== 'string' || !subtitle.trim() || subtitle.includes('\n'));
    expect(missing.map(([slug]) => slug)).toEqual([]);
  });

  it('gives every renamed post a former slug no other post uses', () => {
    const index = buildPostsIndex() as Record<string, { formerSlug?: string }>;
    const former = Object.values(index).flatMap(({ formerSlug }) => formerSlug ?? []);
    expect(former).toContain('barronSquares');
    expect(new Set(former).size).toBe(former.length);
    expect(former.filter((slug) => slug in index)).toEqual([]);
  });

  it('flags only posts that contain math syntax', () => {
    expect(containsMath('---\ntitle: Math\n---\n$$x^2 + 1$$')).toBe(true);
    expect(containsMath('---\ntitle: Inline\n---\nFor $n$ students')).toBe(true);
    expect(containsMath('---\ntitle: Price\n---\nCosts $300 and $400')).toBe(false);
    expect(containsMath('---\ntitle: Code\n---\n```\n$x$\n```\n`$y$`')).toBe(false);
    const index = buildPostsIndex();
    const mathSlugs = Object.entries(index)
      .filter(([, fm]) => (fm as Record<string, unknown>).hasMath)
      .map(([slug]) => slug);
    expect(mathSlugs).toEqual(['high-schoolers-puzzle']);
  });
});
