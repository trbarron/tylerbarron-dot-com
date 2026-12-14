import { Link } from 'react-router';

export interface PostListItem {
  slug: string;
  title: string;
  date: string;
  logo?: string;
}

function pad2(n: number) {
  return n.toString().padStart(2, '0');
}

function formatPostDate(iso: string) {
  return new Date(iso)
    .toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .toUpperCase();
}

const newestFirst = (a: PostListItem, b: PostListItem) => new Date(b.date).getTime() - new Date(a.date).getTime();

/** Date | title | → rows that invert on hover. */
export function PostRows({ posts }: { posts: PostListItem[] }) {
  return (
    <ul className="bg-white/90 backdrop-blur-sm">
      {posts.map((post) => (
        <li key={post.slug} className="border-b border-black/10 last:border-b-0">
          <Link
            to={`/blog/${post.slug}`}
            className="group grid grid-cols-[1fr_24px] items-center gap-x-3 gap-y-1 px-1 py-3 no-underline transition-all duration-150 hover:no-underline motion-reduce:transition-none sm:grid-cols-[140px_1fr_24px] sm:gap-5 sm:px-3 [@media(hover:hover)]:hover:bg-black [@media(hover:hover)]:hover:pl-6"
          >
            <span className="font-mono text-xs text-neutral-500 uppercase [@media(hover:hover)]:group-hover:text-white/80">
              {formatPostDate(post.date)}
            </span>
            <span className="font-neo flex items-center gap-1 text-base font-black tracking-tight text-black md:text-lg [@media(hover:hover)]:group-hover:text-white">
              <span className={post.logo ? 'text-balance' : undefined}>{post.title}</span>
              {post.logo && (
                <img
                  src={post.logo}
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 shrink-0 [@media(hover:hover)]:group-hover:invert"
                />
              )}
            </span>
            <span
              aria-hidden="true"
              className="col-start-2 row-span-2 row-start-1 text-right text-black/40 sm:col-auto sm:row-auto [@media(hover:hover)]:group-hover:text-white"
            >
              →
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Every post under a year heading with its count, newest year first. */
export function PostsByYear({ posts }: { posts: PostListItem[] }) {
  const groups = new Map<number, PostListItem[]>();
  for (const p of posts.slice().sort(newestFirst)) {
    const year = new Date(p.date).getUTCFullYear();
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year)!.push(p);
  }
  return (
    <div className="w-full space-y-12">
      {Array.from(groups.entries()).map(([year, items]) => (
        <div key={year}>
          <div className="flex items-baseline border-b-[2.5px] border-black pb-2">
            <h2 className="font-neo text-2xl font-black tracking-tight text-black md:text-3xl">{year}</h2>
            <span className="ml-auto font-mono text-[11px] text-neutral-500 uppercase">
              {pad2(items.length)} {items.length === 1 ? 'POST' : 'POSTS'}
            </span>
          </div>
          <PostRows posts={items} />
        </div>
      ))}
    </div>
  );
}
