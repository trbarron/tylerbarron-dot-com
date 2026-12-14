import Footer from '~/components/Footer';
import { Link, useLoaderData } from 'react-router';
import { buildMeta } from '~/utils/seo';
import { FEATURED_PROJECTS, type Project } from '~/utils/projects';
import { PostRows } from '~/components/PostList';

export function meta() {
  return [
    ...buildMeta({ path: '/' }),
    // Person structured data so search engines connect the site to its author.
    {
      'script:ld+json': {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: 'Tyler Barron',
        url: 'https://tylerbarron.com',
        sameAs: ['https://github.com/trbarron', 'https://www.linkedin.com/in/tyler-barron-61972855/'],
      },
    },
  ];
}

export async function loader() {
  const { getAllPostMeta } = await import('~/utils/posts.server');
  const posts = await getAllPostMeta();
  return { posts: posts.slice(0, 5).map(({ slug, title, date, logo }) => ({ slug, title, date, logo })) };
}

function ProjectCard({ url, title, description }: Project) {
  return (
    // design-allow: shadow — a hard, offset, unblurred shadow: the "lift" DESIGN.md allows on interactive cards.
    <div className="border-4 border-black bg-white/90 backdrop-blur-sm transition-transform duration-150 ease-out motion-reduce:transition-none [@media(hover:hover)]:hover:-translate-x-[3px] [@media(hover:hover)]:hover:-translate-y-[3px] [@media(hover:hover)]:hover:shadow-[6px_6px_0_0_#111]">
      <Link to={url} className="block h-full p-4 no-underline hover:no-underline sm:p-5">
        <div className="font-neo text-base font-bold tracking-wide text-black uppercase sm:text-lg">{title}</div>
        <div className="font-neo mt-2 text-sm font-medium text-black opacity-75">{description}</div>
      </Link>
    </div>
  );
}

function SectionHeading({ title, to, label }: { title: string; to: string; label: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
      <h2 className="border-b-4 border-black pb-1 text-2xl font-extrabold tracking-tighter text-black uppercase sm:text-4xl">
        {title}
      </h2>
      <Link
        to={to}
        className="py-3 text-xs font-bold tracking-wide text-black uppercase no-underline hover:underline sm:text-sm"
      >
        {label} →
      </Link>
    </div>
  );
}

export default function Index() {
  const { posts } = useLoaderData<typeof loader>();
  return (
    <main className="font-neo relative z-10 min-h-screen">
      <section className="top-0 z-10 flex w-full items-center justify-center border-b-4 border-black bg-white/95 py-10 backdrop-blur-sm sm:py-14">
        <div className="px-4 text-center">
          <h1 className="font-neo text-5xl font-extrabold tracking-tighter text-black md:text-7xl xl:text-8xl">
            BARRON WASTELAND
          </h1>
          <p className="font-neo mt-4 text-xl font-semibold tracking-wide text-black uppercase opacity-80 xl:text-2xl">
            A SERIES OF FLAT CIRCLES
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-12 bg-white px-4 py-10 sm:px-8 sm:py-12">
        <section id="projects">
          <SectionHeading title="Projects" to="/projects" label="All projects" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
            {FEATURED_PROJECTS.map((p) => (
              <ProjectCard key={p.url} {...p} />
            ))}
          </div>
        </section>
        <section id="writing">
          <SectionHeading title="Recent writing" to="/writing" label="All writing" />
          <PostRows posts={posts} />
        </section>
      </div>
      <Footer />
    </main>
  );
}

// Same HTML for everyone until the next deploy, so CloudFront may serve it.
export { cachedPageHeaders as headers } from '~/utils/cache';
