import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { isExternal, PROJECTS, type Project, type ProjectCategory } from '~/utils/projects';
import DirectoryPage from '~/components/DirectoryPage';

/** A site path renders a router link; an external project a plain anchor. */
function ProjectAnchor({ url, className, children }: { url: string; className: string; children: ReactNode }) {
  if (isExternal(url)) {
    return (
      <a href={url} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link to={url} className={className}>
      {children}
    </Link>
  );
}

function ProjectRow({ url, title, description }: Project) {
  return (
    <li className="border-b border-black/10 last:border-b-0">
      <ProjectAnchor
        url={url}
        className="group grid grid-cols-[1fr_24px] items-center gap-5 px-3 py-3 no-underline transition-all duration-150 hover:no-underline motion-reduce:transition-none [@media(hover:hover)]:hover:bg-black [@media(hover:hover)]:hover:pl-6"
      >
        <span className="flex flex-col gap-1 md:grid md:grid-cols-[17rem_1fr] md:items-baseline md:gap-5">
          <span className="font-neo text-base font-black tracking-tight text-black md:text-lg [@media(hover:hover)]:group-hover:text-white">
            {title}
          </span>
          <span className="font-neo text-sm text-neutral-600 [@media(hover:hover)]:group-hover:text-white/80">
            {description}
          </span>
        </span>
        <span aria-hidden="true" className="text-right text-black/40 [@media(hover:hover)]:group-hover:text-white">
          {isExternal(url) ? '↗' : '→'}
        </span>
      </ProjectAnchor>
    </li>
  );
}

interface DirectoryProps {
  title: string;
  children: ReactNode;
  categories: readonly { id: ProjectCategory; label: string }[];
}

export default function ProjectDirectory({ title, categories, children }: DirectoryProps) {
  return (
    <DirectoryPage title={title}>
      <div className="w-full space-y-10">
        {categories.map(({ id, label }) => {
          const entries = PROJECTS.filter((p) => p.category === id);
          if (!entries.length) return null;
          return (
            <section key={id} id={id} className="scroll-mt-8">
              <h2 className="border-b-[2.5px] border-black pb-2 text-2xl font-black tracking-tight text-black uppercase md:text-3xl">
                {label}
              </h2>
              <ul>
                {entries.map((p) => (
                  <ProjectRow key={p.url} {...p} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <div className="mt-10 font-bold text-black">{children}</div>
    </DirectoryPage>
  );
}
