import { renderToString } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { PROJECT_PATHS, PROJECTS } from '~/utils/projects';
import Home, { loader as homeLoader } from '~/routes/_index';
import Projects from '~/routes/projects';
import Chess from '~/routes/chess';
import Writing, { loader as writingLoader } from '~/routes/writing';

vi.mock('~/components/Footer', () => ({ default: () => null }));
vi.mock('~/utils/posts.server', () => ({
  getAllPostMeta: async () =>
    Array.from({ length: 6 }, (_, i) => ({
      title: 'Post ' + i,
      date: '2026-01-0' + (6 - i),
      slug: 'post-' + i,
      type: i === 0 ? 'project' : undefined,
    })),
}));

function links(Component: () => React.ReactElement, data = {}) {
  const router = createMemoryRouter([{ id: 'page', path: '/', Component }], {
    hydrationData: { loaderData: { page: data } },
  });
  const html = renderToString(<RouterProvider router={router} />);
  return Array.from(html.matchAll(/href="([^"]+)"/g), (match) => match[1]);
}

it('keeps the homepage curated and links through to experiments and individual chess tools', async () => {
  const home = links(Home, await homeLoader());
  const projects = links(Projects);
  const chess = links(Chess);
  expect(home).toEqual(expect.arrayContaining(['/projects', '/writing', '/cat-tracker', '/chess']));
  for (const dashboard of ['/runescape-rascals', '/vampire-survivors']) {
    expect(home).not.toContain(dashboard);
    expect(projects).toContain(dashboard);
  }
  expect(projects).toContain('/chess');
  for (const tool of ['/marginal-maia-mentor', '/multiple-choice-chess', '/blunder-watch']) {
    expect(home).not.toContain(tool);
    expect(projects).not.toContain(tool);
    expect(chess).toContain(tool);
  }
});

it('leaves the unlisted opening tools out of the directories and the sitemap', () => {
  const listed = [...links(Projects), ...links(Chess), ...PROJECT_PATHS];
  expect(listed).not.toContain('/opening-blitz');
  expect(listed).not.toContain('/beyond-the-book');
});

it('includes project write-ups in recent writing and keeps older posts in the archive', async () => {
  const home = links(Home, await homeLoader());
  const writing = links(Writing, await writingLoader());
  const posts = writing.filter((href) => href.startsWith('/blog/'));
  expect(posts).toHaveLength(6);
  expect(posts[0]).toBe('/blog/post-0');
  expect(home.filter((href) => href.startsWith('/blog/'))).toEqual(posts.slice(0, 5));
});

it('leaves article-only dashboards out of both directories', () => {
  PROJECTS.push({ category: 'article', article: '/blog/post-0', title: 'Demo', description: 'Results', url: '/demo' });
  try {
    expect(links(Projects)).not.toContain('/demo');
    expect(links(Chess)).not.toContain('/demo');
  } finally {
    PROJECTS.pop();
  }
});
