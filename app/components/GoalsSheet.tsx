// design-allow-file: color — restrained green/amber/red status symbols and 4px left stripes echo the 2022–2024 annotated review sheets

import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '~/components/Button';
import LazyLightbox from '~/components/LazyLightbox';

export type GoalStatus = 'done' | 'partial' | 'missed';

export interface ReviewItem {
  text: ReactNode;
  status: GoalStatus;
  notes?: ReactNode | ReactNode[];
}

export interface ReviewGroup {
  title?: string;
  items: ReviewItem[];
  groupNote?: ReactNode | ReactNode[];
  groupImage?: {
    src: string;
    alt: string;
    caption?: string;
  };
}

export interface ReviewCategory {
  title: string;
  groups: ReviewGroup[];
  sectionNotes?: ReactNode[];
}

export interface OriginalImage {
  src: string;
  alt: string;
  caption?: string;
}

export interface GoalsReviewProps {
  year: string;
  intro?: ReactNode;
  originalImage?: OriginalImage;
  originalUrl?: string;
  originalLabel?: string;
  verdict?: ReactNode;
  categories: ReviewCategory[];
  showYearNav?: boolean;
}

export interface BoardItem {
  text: ReactNode;
  children?: ReactNode[];
}

export interface BoardGroup {
  title?: string;
  items: BoardItem[];
}

export interface BoardCategory {
  title: string;
  groups: BoardGroup[];
}

export interface GoalsBoardProps {
  year: string;
  intro?: ReactNode;
  categories: BoardCategory[];
}

interface GoalYear {
  year: string;
  href: string;
  title: string;
  kind: 'review' | 'goals';
  /** Matches the post's `unlisted` frontmatter: linked only from other unlisted goal pages. */
  unlisted?: boolean;
}

export const GOAL_YEARS: readonly GoalYear[] = [
  { year: '2022', href: '/blog/2022GoalsReview', title: '2022 Goals Review', kind: 'review' },
  { year: '2023', href: '/blog/2023GoalsReview', title: '2023 Goals Review', kind: 'review' },
  { year: '2024', href: '/blog/2024GoalsReview', title: '2024 Goals Review', kind: 'review' },
  { year: '2025', href: '/blog/2025GoalsReview', title: '2025 Goals Review', kind: 'review' },
  { year: '2026', href: '/blog/2026Goals', title: '2026 Goals', kind: 'goals' },
  { year: '2026', href: '/blog/2026GoalsReview', title: '2026 Goals Review', kind: 'review' },
  { year: '2027', href: '/blog/2027Goals', title: '2027 Goals', kind: 'goals' },
];

/** The goal pages a page may link to: a public page never links to an unlisted one. */
export function visibleGoalYears(currentHref: string, years: readonly GoalYear[] = GOAL_YEARS): readonly GoalYear[] {
  const current = years.find((entry) => entry.href === currentHref);
  return current?.unlisted ? years : years.filter((entry) => !entry.unlisted);
}

const INLINE_LINK_CLASS =
  '[&_a]:border-b-2 [&_a]:border-black [&_a]:font-bold [&_a]:text-black [&_a]:no-underline [&_a]:transition-colors [&_a]:duration-100 [&_a]:hover:bg-black [&_a]:hover:text-white';

const STATUS_META: Record<GoalStatus, { label: string; symbol: string; badgeClass: string; accentClass: string }> = {
  done: {
    label: 'Accomplished',
    symbol: '✓',
    badgeClass: 'bg-green-100 text-green-900 border-green-700',
    accentClass: 'border-l-green-700',
  },
  partial: {
    label: 'Partially accomplished',
    symbol: '~',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-700',
    accentClass: 'border-l-amber-600',
  },
  missed: {
    label: 'Not accomplished',
    symbol: '×',
    badgeClass: 'bg-red-100 text-red-900 border-red-700',
    accentClass: 'border-l-red-700',
  },
};

function toArray(value?: ReactNode | ReactNode[]): ReactNode[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function StatusSymbol({ status }: { status: GoalStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      role="img"
      aria-label={meta.label}
      title={meta.label}
      className={`font-neo mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center border-2 text-base leading-none font-extrabold select-none ${meta.badgeClass}`}
    >
      {meta.symbol}
    </span>
  );
}

interface GoalsYearNavProps {
  currentHref: string;
  aside?: ReactNode;
}

export function GoalsYearNav({ currentHref, aside }: GoalsYearNavProps) {
  const years = visibleGoalYears(currentHref);
  const reviews = years.filter((entry) => entry.kind === 'review');
  // Only the newest year's goals sit beside the reviews; an older goals page
  // shows its own tab while it is open.
  const plans = years.filter((entry) => entry.kind === 'goals');
  const activePlans = plans.filter((entry, i) => i === plans.length - 1 || entry.href === currentHref);

  const reviewTabClass = 'w-full px-2 sm:w-auto sm:px-3 no-underline';
  const goalsTabClass = 'flex-1 sm:flex-none px-2.5 sm:px-3 whitespace-nowrap no-underline';

  return (
    <nav
      aria-label="Annual goals by year"
      className="not-prose mb-5 flex flex-col gap-1.5 border-2 border-black bg-white p-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2"
    >
      <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5">
        <span className="font-neo hidden px-2 text-xs font-extrabold tracking-wider text-neutral-600 uppercase sm:inline">
          Reviews
        </span>
        <div
          className={`grid ${reviews.length > 4 ? 'grid-cols-5' : 'grid-cols-4'} gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5`}
        >
          {reviews.map((entry) => {
            const active = entry.href === currentHref;
            if (active) {
              return (
                <span
                  key={entry.year}
                  aria-current="page"
                  className={buttonClass({
                    variant: 'primary',
                    size: 'sm',
                    className: `cursor-default ${reviewTabClass}`,
                  })}
                >
                  {entry.year}
                </span>
              );
            }
            return (
              <Link
                key={entry.year}
                to={entry.href}
                className={buttonClass({ variant: 'secondary', size: 'sm', className: reviewTabClass })}
              >
                {entry.year}
              </Link>
            );
          })}
        </div>

        {activePlans.length > 0 && (
          <>
            <span aria-hidden="true" className="mx-1 hidden h-6 w-0.5 bg-neutral-300 sm:inline-block" />
            <div className="flex items-center gap-1.5 sm:contents">
              {activePlans.map((entry) => {
                const active = entry.href === currentHref;
                const label = `${entry.year} Goals`;
                if (active) {
                  return (
                    <span
                      key={entry.year}
                      aria-current="page"
                      className={buttonClass({
                        variant: 'primary',
                        size: 'sm',
                        className: `cursor-default ${goalsTabClass}`,
                      })}
                    >
                      {label}
                    </span>
                  );
                }
                return (
                  <Link
                    key={entry.year}
                    to={entry.href}
                    className={buttonClass({ variant: 'secondary', size: 'sm', className: goalsTabClass })}
                  >
                    {label}
                  </Link>
                );
              })}
              {aside && <div className="flex flex-1 sm:hidden">{aside}</div>}
            </div>
          </>
        )}
      </div>
      {aside && <div className="hidden items-center gap-2 sm:flex">{aside}</div>}
    </nav>
  );
}

export function GoalsSeriesFooter({ currentHref }: { currentHref: string }) {
  const years = visibleGoalYears(currentHref);
  const idx = years.findIndex((entry) => entry.href === currentHref);
  if (idx === -1) return null;
  const prev = years[idx - 1];
  const next = years[idx + 1];
  if (!prev && !next) return null;

  return (
    <nav
      aria-label="Adjacent goal years"
      className="not-prose mt-6 grid grid-cols-1 border-4 border-black bg-white sm:grid-cols-2"
    >
      {prev ? (
        <Link
          to={prev.href}
          className="group flex flex-col justify-center gap-0.5 bg-white px-4 py-3.5 text-left text-black no-underline transition-colors duration-100 hover:bg-black hover:text-white"
        >
          <span className="font-neo text-xs font-bold tracking-wider text-neutral-600 uppercase group-hover:text-neutral-300">
            ← Previous
          </span>
          <span className="font-neo text-base font-extrabold tracking-tight uppercase">{prev.title}</span>
        </Link>
      ) : (
        <div aria-hidden="true" className="hidden bg-neutral-100 sm:block" />
      )}

      {next ? (
        <Link
          to={next.href}
          className="group flex flex-col justify-center gap-0.5 border-t-2 border-black bg-white px-4 py-3.5 text-left text-black no-underline transition-colors duration-100 hover:bg-black hover:text-white sm:border-t-0 sm:border-l-2 sm:text-right"
        >
          <span className="font-neo text-xs font-bold tracking-wider text-neutral-600 uppercase group-hover:text-neutral-300">
            Next →
          </span>
          <span className="font-neo text-base font-extrabold tracking-tight uppercase">{next.title}</span>
        </Link>
      ) : (
        <div aria-hidden="true" className="hidden border-l-2 border-black bg-neutral-100 sm:block" />
      )}
    </nav>
  );
}

function ReviewGroupRows({ group }: { group: ReviewGroup }) {
  const groupNotes = toArray(group.groupNote);
  const hasGroupMargin = groupNotes.length > 0 || Boolean(group.groupImage);

  return (
    <div className="border-b-2 border-black last:border-b-0">
      {group.title && (
        <div className="font-neo border-b-2 border-black bg-neutral-100 px-3 py-1.5 text-xs font-extrabold tracking-wider text-neutral-700 uppercase sm:px-4">
          {group.title}
        </div>
      )}

      {hasGroupMargin ? (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <ul className="divide-y divide-neutral-300 bg-white">
            {group.items.map((item, idx) => {
              const itemNotes = toArray(item.notes);
              return (
                <li
                  key={idx}
                  className={`border-l-4 bg-white py-3 pr-3 pl-2.5 sm:pr-4 sm:pl-3 ${STATUS_META[item.status].accentClass}`}
                >
                  <div className="flex items-start gap-2.5 sm:gap-3">
                    <StatusSymbol status={item.status} />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`font-neo text-[15px] leading-snug font-semibold text-black ${INLINE_LINK_CLASS}`}
                      >
                        {item.text}
                      </div>
                      {itemNotes.length > 0 && (
                        <div
                          className={`mt-2 space-y-1 border-l-2 border-black bg-neutral-100 px-2.5 py-2 text-sm leading-relaxed font-medium text-neutral-800 ${INLINE_LINK_CLASS}`}
                        >
                          {itemNotes.map((n, nIdx) => (
                            <p key={nIdx}>{n}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div
            className={`flex flex-col justify-center gap-2 border-t-2 border-black bg-neutral-100 px-3 py-3 sm:px-4 md:border-t-0 md:border-l-2 ${INLINE_LINK_CLASS}`}
          >
            {groupNotes.map((note, idx) => (
              <p key={idx} className="font-neo text-sm leading-relaxed font-medium text-neutral-900">
                {note}
              </p>
            ))}
            {group.groupImage && (
              <figure className="mt-1">
                <img
                  src={group.groupImage.src}
                  alt={group.groupImage.alt}
                  loading="lazy"
                  className="w-full border-2 border-black object-cover"
                />
                {group.groupImage.caption && (
                  <figcaption className="mt-1 font-mono text-xs text-neutral-600">
                    {group.groupImage.caption}
                  </figcaption>
                )}
              </figure>
            )}
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-neutral-300 bg-white">
          {group.items.map((item, idx) => {
            const notes = toArray(item.notes);
            const hasNotes = notes.length > 0;
            return (
              <li
                key={idx}
                className={`grid grid-cols-1 border-l-4 bg-white md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] ${STATUS_META[item.status].accentClass}`}
              >
                <div className="flex items-start gap-2.5 py-3 pr-3 pl-2.5 sm:gap-3 sm:pr-4 sm:pl-3">
                  <StatusSymbol status={item.status} />
                  <div className="min-w-0 flex-1">
                    <div className={`font-neo text-[15px] leading-snug font-semibold text-black ${INLINE_LINK_CLASS}`}>
                      {item.text}
                    </div>
                  </div>
                </div>

                {hasNotes ? (
                  <div
                    className={`mr-3 mb-3 ml-12 border-l-2 border-black bg-neutral-100 px-3 py-2 md:m-0 md:border-l-2 md:border-neutral-200 md:px-4 md:py-3 ${INLINE_LINK_CLASS}`}
                  >
                    <div className="font-neo space-y-1.5 text-sm leading-relaxed font-medium text-neutral-800">
                      {notes.map((note, nIdx) => (
                        <p key={nIdx}>{note}</p>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="hidden bg-neutral-100 px-4 py-3 md:block md:border-l-2 md:border-neutral-200">
                    <span className="font-mono text-xs text-neutral-400">—</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function GoalsReview({
  year,
  intro,
  originalImage,
  originalUrl,
  originalLabel = 'Original PDF',
  verdict,
  categories,
  showYearNav = true,
}: GoalsReviewProps) {
  const [transcriptOpen, setTranscriptOpen] = useState(!originalImage);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const navAside = originalImage ? (
    <a
      href={originalImage.src}
      className={buttonClass({
        variant: 'secondary',
        size: 'sm',
        className: 'w-full whitespace-nowrap no-underline sm:w-auto',
      })}
    >
      Full-size ↗
    </a>
  ) : originalUrl ? (
    <a
      href={originalUrl}
      className={buttonClass({
        variant: 'secondary',
        size: 'sm',
        className: 'w-full whitespace-nowrap no-underline sm:w-auto',
      })}
    >
      {originalLabel} ↗
    </a>
  ) : undefined;

  return (
    <div className="not-prose font-neo text-black">
      {showYearNav && <GoalsYearNav currentHref={`/blog/${year}GoalsReview`} aside={navAside} />}

      {intro && (
        <p className={`font-neo mb-5 text-base leading-relaxed font-medium text-neutral-800 ${INLINE_LINK_CLASS}`}>
          {intro}
        </p>
      )}

      <div className="border-4 border-black bg-white">
        {originalImage && (
          <div className="border-b-4 border-black bg-neutral-950">
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label={`Inspect ${originalImage.alt} full size`}
              className="block w-full cursor-zoom-in border-0 bg-transparent p-0 hover:bg-transparent"
            >
              <img src={originalImage.src} alt={originalImage.alt} className="block h-auto w-full" />
            </button>
            <div className="flex items-center justify-between gap-2 border-t-2 border-black bg-white px-3 py-2 sm:px-4">
              <span className="font-neo min-w-0 text-xs font-bold tracking-wider text-neutral-700 uppercase">
                {originalImage.caption ?? `Original ${year} sheet`}
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className={buttonClass({ variant: 'secondary', size: 'sm', className: 'shrink-0' })}
              >
                Zoom ↗
              </button>
            </div>
          </div>
        )}

        {originalImage && (
          <button
            type="button"
            aria-expanded={transcriptOpen}
            onClick={() => setTranscriptOpen((open) => !open)}
            className={`font-neo flex min-h-12 w-full items-center justify-between gap-2 border-0 bg-neutral-100 px-3 py-3 text-left text-sm font-extrabold tracking-wider text-black uppercase transition-colors duration-100 hover:bg-black hover:text-white sm:px-4 ${transcriptOpen ? 'border-b-4 border-black' : ''}`}
          >
            <span>{transcriptOpen ? '− Hide transcript' : '+ Read transcript'}</span>
          </button>
        )}

        {transcriptOpen && (
          <>
            {categories.map((cat) => (
              <section key={cat.title} className="border-b-4 border-black last:border-b-0">
                <header className="bg-black px-3 py-2.5 text-white sm:px-4">
                  <h2 className="font-neo text-sm font-extrabold tracking-wider uppercase">{cat.title}</h2>
                </header>

                <div>
                  {cat.groups.map((group, gIdx) => (
                    <ReviewGroupRows key={group.title ?? gIdx} group={group} />
                  ))}
                </div>

                {cat.sectionNotes && cat.sectionNotes.length > 0 && (
                  <div
                    className={`font-neo space-y-2 border-t-2 border-black bg-neutral-100 px-3 py-3 text-sm leading-relaxed font-medium text-neutral-900 sm:px-4 ${INLINE_LINK_CLASS}`}
                  >
                    {cat.sectionNotes.map((note, idx) => (
                      <p key={idx}>{note}</p>
                    ))}
                  </div>
                )}
              </section>
            ))}

            {verdict && (
              <div className="border-t-4 border-black bg-neutral-100 px-3 py-4 sm:px-4">
                <div className="font-neo mb-1 text-xs font-extrabold tracking-wider text-neutral-600 uppercase">
                  Overall Verdict
                </div>
                <p className={`font-neo text-[15px] leading-relaxed font-semibold text-black ${INLINE_LINK_CLASS}`}>
                  {verdict}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      <GoalsSeriesFooter currentHref={`/blog/${year}GoalsReview`} />

      {originalImage && (
        <LazyLightbox
          open={lightboxOpen}
          close={() => setLightboxOpen(false)}
          slides={[{ src: originalImage.src, alt: originalImage.alt }]}
        />
      )}
    </div>
  );
}

export function GoalsBoard({ year, intro, categories }: GoalsBoardProps) {
  return (
    <div className="not-prose font-neo text-black">
      <GoalsYearNav currentHref={`/blog/${year}Goals`} />

      {intro && (
        <p className={`font-neo mb-5 text-base leading-relaxed font-medium text-neutral-800 ${INLINE_LINK_CLASS}`}>
          {intro}
        </p>
      )}

      <div className="border-4 border-black bg-white">
        {categories.map((cat) => (
          <section key={cat.title} className="border-b-4 border-black last:border-b-0">
            <header className="bg-black px-3 py-2.5 text-white sm:px-4">
              <h2 className="font-neo text-sm font-extrabold tracking-wider uppercase">{cat.title}</h2>
            </header>

            {cat.groups.map((group, gIdx) => (
              <div key={group.title ?? gIdx} className="border-b-2 border-black last:border-b-0">
                {group.title && (
                  <div className="font-neo border-b-2 border-black bg-neutral-100 px-3 py-1.5 text-xs font-extrabold tracking-wider text-neutral-700 uppercase sm:px-4">
                    {group.title}
                  </div>
                )}
                <ul className="divide-y divide-neutral-300">
                  {group.items.map((item, iIdx) => (
                    <li key={iIdx} className="flex items-start gap-3 px-3 py-3 sm:px-4">
                      <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 bg-black" />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`font-neo text-[15px] leading-snug font-semibold text-black ${INLINE_LINK_CLASS}`}
                        >
                          {item.text}
                        </div>
                        {item.children && item.children.length > 0 && (
                          <ul className="mt-2 space-y-1.5 border-l-2 border-neutral-400 pl-3">
                            {item.children.map((child, cIdx) => (
                              <li key={cIdx} className="font-neo text-sm leading-relaxed font-medium text-neutral-800">
                                {child}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>

      <GoalsSeriesFooter currentHref={`/blog/${year}Goals`} />
    </div>
  );
}
