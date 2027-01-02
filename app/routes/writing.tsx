import { useLoaderData } from 'react-router';
import DirectoryPage from '~/components/directory-page';
import { PostsByYear } from '~/components/post-list';
import { buildMeta } from '~/utils/seo';

export function meta() {
  return buildMeta({ title: 'Writing', description: 'Every post, by year.', path: '/writing' });
}

export async function loader() {
  const { getAllPostMeta } = await import('~/utils/posts.server');
  const posts = await getAllPostMeta();
  return { posts: posts.map(({ slug, title, date, logo }) => ({ slug, title, date, logo })) };
}

export default function Writing() {
  const { posts } = useLoaderData<typeof loader>();
  return (
    <DirectoryPage title="Writing">
      <PostsByYear posts={posts} />
    </DirectoryPage>
  );
}

export { cachedPageHeaders as headers } from '~/utils/cache';
