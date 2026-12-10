import { Link, useLoaderData } from 'react-router';
import type { ClientLoaderFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { buildMeta, SITE_URL } from '~/utils/seo';
import { use } from 'react';
import { Navbar } from '../components/Navbar.js';
import Footer from '../components/Footer.js';
import Giscus from '~/components/Giscus';
import { loadPost } from '~/utils/postModules';

export const loader = async ({ params }: LoaderFunctionArgs) => {
  const slug = params.slug!;
  const { getPostFrontmatter, getAllPostMeta } = await import('~/utils/posts.server');
  const frontmatter = await getPostFrontmatter(slug);
  const body = loadPost(slug);
  if (!frontmatter || !body) {
    throw new Response('Not Found', { status: 404 });
  }
  // Loaded before rendering starts, so the post is in the first HTML the server sends.
  await body;

  // Prev/next within the same bucket (writing vs. project posts), newest first.
  const all = await getAllPostMeta();
  const isProject = frontmatter.type === 'project';
  const siblings = all.filter((p) => (p.type === 'project') === isProject);
  const idx = siblings.findIndex((p) => p.slug === slug);
  const toLink = (p?: { slug: string; title: string }) => (p ? { slug: p.slug, title: p.title } : null);
  const newer = toLink(siblings[idx - 1]);
  const older = toLink(siblings[idx + 1]);

  return { slug, frontmatter, newer, older };
};

// Navigating to a post in the browser: fetch its chunk alongside its data, so
// the page changes once, complete. (Not run for the first, server-rendered load.)
export const clientLoader = async ({ params, serverLoader }: ClientLoaderFunctionArgs) => {
  const [data] = await Promise.all([serverLoader<typeof loader>(), loadPost(params.slug!)]);
  return data;
};

/** The post itself. Suspends only while its chunk is still arriving (first load, before hydration). */
function PostBody({ slug }: { slug: string }) {
  const { default: Post } = use(loadPost(slug)!);
  return <Post />;
}

export const meta: MetaFunction<typeof loader> = ({ data, params }) => {
  if (!data) {
    return buildMeta({ title: 'Post Not Found', noIndex: true });
  }
  const { title, subtitle } = data.frontmatter;
  // Optional `image:` frontmatter wins; otherwise the generated per-post card
  // (`ogImage`, injected at compile time); otherwise buildMeta's default card.
  const image =
    typeof data.frontmatter.image === 'string'
      ? data.frontmatter.image
      : typeof data.frontmatter.ogImage === 'string'
        ? data.frontmatter.ogImage
        : undefined;
  const url = `${SITE_URL}/blog/${params.slug}`;
  return [
    ...buildMeta({
      title,
      description: subtitle ?? `${title} — writing from Barron Wasteland.`,
      path: `/blog/${params.slug}`,
      type: 'article',
      image,
      noIndex: data.frontmatter.unlisted === true,
    }),
    // Article structured data; pairs with the Person schema on the homepage.
    {
      'script:ld+json': {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: title,
        datePublished: data.frontmatter.date,
        url,
        mainEntityOfPage: url,
        ...(image ? { image: /^https?:\/\//.test(image) ? image : `${SITE_URL}${image}` } : {}),
        author: {
          '@type': 'Person',
          name: 'Tyler Barron',
          url: SITE_URL,
        },
      },
    },
  ];
};

interface PostNavCardProps {
  slug: string;
  title: string;
  direction: 'newer' | 'older';
}

function PostNavCard({ slug, title, direction }: PostNavCardProps) {
  const isNewer = direction === 'newer';
  return (
    <Link
      to={`/blog/${slug}`}
      className={`group block border-4 border-black bg-white p-4 no-underline transition-all duration-150 hover:no-underline motion-reduce:transition-none [@media(hover:hover)]:hover:bg-black ${isNewer ? 'text-left' : 'text-right md:col-start-2'}`}
    >
      <div className="font-mono text-[11px] text-neutral-500 uppercase [@media(hover:hover)]:group-hover:text-white/80">
        {isNewer ? '← Newer' : 'Older →'}
      </div>
      <div className="font-neo mt-1 font-extrabold tracking-tight text-black [@media(hover:hover)]:group-hover:text-white">
        {title.toUpperCase()}
      </div>
    </Link>
  );
}

export default function BlogPost() {
  const { slug, frontmatter, newer, older } = useLoaderData<typeof loader>();

  // Comments are on by default; opt out per post with `comments: false` frontmatter.
  const commentsEnabled = frontmatter.comments !== false;
  // `ai: no` frontmatter adds a note under the post. YAML reads a bare `no` as the string "no".
  const writtenWithoutAi = frontmatter.ai === 'no' || frontmatter.ai === false;
  // `wide: true` gives structured posts (like annual goals sheets) a wider container matching /writing.
  const isWide = frontmatter.wide === true || frontmatter.wide === 'true';
  const containerWidth = isWide ? 'max-w-5xl' : 'max-w-4xl';

  return (
    <div className="font-neo relative z-10 flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-grow py-8">
        <article
          className={`mx-auto mb-8 ${containerWidth} bg-white/95 backdrop-blur-sm ${isWide ? 'px-3.5 py-6 sm:px-6 sm:py-8 lg:px-10' : 'px-6 py-8 lg:px-12'}`}
        >
          <header className={isWide ? 'mb-6 pb-2' : 'mb-8 pb-8'}>
            <h1 className="font-neo mb-4 text-center text-4xl leading-none font-extrabold tracking-tight text-black lg:mb-6 lg:text-6xl">
              {frontmatter.title.toUpperCase()}
            </h1>
            <div className="font-neo mb-4 text-center text-lg font-semibold tracking-wide text-black lg:mb-6">
              {new Date(frontmatter.date)
                .toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                  timeZone: 'UTC',
                })
                .toUpperCase()}
            </div>
            <div className="w-full border-t-4 border-black"></div>
          </header>

          <div className="prose mx-auto max-w-none tracking-normal">
            <PostBody slug={slug} />
          </div>
          {writtenWithoutAi && (
            <p className="font-neo mt-12 border-t-2 border-black pt-4 text-base font-medium text-black">
              this was written without AI. not even for grammar. enjoy my thoughts :)
            </p>
          )}
        </article>

        {(newer || older) && (
          <nav
            aria-label="More posts"
            className={`mx-auto mb-8 grid ${containerWidth} grid-cols-1 gap-4 px-6 md:grid-cols-2 lg:px-0`}
          >
            {newer && <PostNavCard {...newer} direction="newer" />}
            {older && <PostNavCard {...older} direction="older" />}
          </nav>
        )}

        {commentsEnabled && (
          <section
            className={`mx-auto mb-8 ${containerWidth} bg-white/95 px-6 py-8 backdrop-blur-sm ${isWide ? 'lg:px-10' : 'lg:px-12'}`}
          >
            <h2 className="font-neo mb-6 border-b-4 border-black pb-2 text-2xl font-extrabold tracking-tight text-black uppercase">
              Comments
            </h2>
            <Giscus term={slug} />
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}

// Same HTML for everyone until the next deploy, so CloudFront may serve it.
export { cachedPageHeaders as headers } from '~/utils/cache';
