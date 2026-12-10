// design-allow-file: color — restrained green/amber/red status badges, 4px left stripes, and progress bar echo the 2022–2024 annotated review sheets

import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '~/components/Button';
import LazyLightbox from '~/components/LazyLightbox';

export type GoalStatus = 'done' | 'partial' | 'missed';
type StatusFilter = 'all' | GoalStatus;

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

export const GOAL_YEARS = [
  { year: '2022', href: '/blog/2022GoalsReview', title: '2022 Goals Review', kind: 'review' },
  { year: '2023', href: '/blog/2023GoalsReview', title: '2023 Goals Review', kind: 'review' },
  { year: '2024', href: '/blog/2024GoalsReview', title: '2024 Goals Review', kind: 'review' },
  { year: '2025', href: '/blog/2025GoalsReview', title: '2025 Goals Review', kind: 'review' },
  { year: '2026', href: '/blog/2026Goals', title: '2026 Goals', kind: 'goals' },
] as const;

const INLINE_LINK_CLASS =
  '[&_a]:border-b-2 [&_a]:border-black [&_a]:font-bold [&_a]:text-black [&_a]:no-underline [&_a]:transition-colors [&_a]:duration-100 [&_a]:hover:bg-black [&_a]:hover:text-white';

const STATUS_META: Record<GoalStatus, { label: string; symbol: string; badgeClass: string; accentClass: string }> = {
  done: {
    label: 'DONE',
    symbol: '✓',
    badgeClass: 'bg-green-100 text-green-950 border-green-700',
    accentClass: 'border-l-green-700',
  },
  partial: {
    label: 'PARTIAL',
    symbol: '~',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-700',
    accentClass: 'border-l-amber-600',
  },
  missed: {
    label: 'MISSED',
    symbol: '×',
    badgeClass: 'bg-red-100 text-red-950 border-red-700',
    accentClass: 'border-l-red-700',
  },
};

interface StatusCounts {
  total: number;
  done: number;
  partial: number;
  missed: number;
}

function toArray(value?: ReactNode | ReactNode[]): ReactNode[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function countItems(groups: ReviewGroup[]): StatusCounts {
  const counts: StatusCounts = { total: 0, done: 0, partial: 0, missed: 0 };
  for (const group of groups) {
    for (const item of group.items) {
      counts.total += 1;
      counts[item.status] += 1;
    }
  }
  return counts;
}

function countCategories(categories: ReviewCategory[]): StatusCounts {
  return countItems(categories.flatMap((c) => c.groups));
}

function formatCategoryTally(counts: StatusCounts): string {
  const parts: string[] = [];
  if (counts.done > 0) parts.push(`${counts.done} DONE`);
  if (counts.partial > 0) parts.push(`${counts.partial} PARTIAL`);
  if (counts.missed > 0) parts.push(`${counts.missed} MISSED`);
  return parts.join(' · ');
}

function categoryAnchorId(year: string, title: string): string {
  return `goals-${year}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

function StatusBadge({ status }: { status: GoalStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`font-neo mt-0.5 inline-flex w-[84px] shrink-0 items-center justify-center gap-1 border-2 px-1.5 py-1 text-[11px] leading-none font-extrabold tracking-wider uppercase ${meta.badgeClass}`}
    >
      <span aria-hidden="true">{meta.symbol}</span>
      <span>{meta.label}</span>
    </span>
  );
}

function StatusProgressBar({ counts }: { counts: StatusCounts }) {
  if (counts.total === 0) return null;
  const doneWidth = (counts.done / counts.total) * 100;
  const partialWidth = (counts.partial / counts.total) * 100;
  const missedWidth = (counts.missed / counts.total) * 100;

  return (
    <svg
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="block h-1.5 w-full border-t-2 border-black"
    >
      {doneWidth > 0 && <rect x="0" y="0" width={doneWidth} height="4" className="fill-green-700" />}
      {partialWidth > 0 && <rect x={doneWidth} y="0" width={partialWidth} height="4" className="fill-amber-600" />}
      {missedWidth > 0 && (
        <rect x={doneWidth + partialWidth} y="0" width={missedWidth} height="4" className="fill-red-700" />
      )}
    </svg>
  );
}

interface GoalsYearNavProps {
  currentYear: string;
  aside?: ReactNode;
}

export function GoalsYearNav({ currentYear, aside }: GoalsYearNavProps) {
  const reviews = GOAL_YEARS.filter((entry) => entry.kind === 'review');
  const activePlans = GOAL_YEARS.filter((entry) => entry.kind === 'goals');

  return (
    <nav
      aria-label="Annual goals by year"
      className="not-prose mb-5 flex flex-wrap items-center justify-between gap-2 border-2 border-black bg-white p-1.5"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-neo px-2 text-xs font-extrabold tracking-wider text-neutral-600 uppercase">Reviews</span>
        {reviews.map((entry) => {
          const active = entry.year === currentYear;
          if (active) {
            return (
              <span
                key={entry.year}
                aria-current="page"
                className={buttonClass({ variant: 'primary', size: 'sm', className: 'cursor-default no-underline' })}
              >
                {entry.year}
              </span>
            );
          }
          return (
            <Link
              key={entry.year}
              to={entry.href}
              className={buttonClass({ variant: 'secondary', size: 'sm', className: 'no-underline' })}
            >
              {entry.year}
            </Link>
          );
        })}

        {activePlans.length > 0 && (
          <>
            <span aria-hidden="true" className="mx-1 hidden h-6 w-0.5 bg-neutral-300 sm:inline-block" />
            {activePlans.map((entry) => {
              const active = entry.year === currentYear;
              const label = (
                <>
                  <span>{entry.year}</span>
                  <span className="border border-current px-1 py-0.5 font-mono text-[10px] leading-none font-bold">
                    LIVE
                  </span>
                </>
              );
              if (active) {
                return (
                  <span
                    key={entry.year}
                    aria-current="page"
                    className={buttonClass({
                      variant: 'primary',
                      size: 'sm',
                      className: 'cursor-default no-underline',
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
                  className={buttonClass({ variant: 'secondary', size: 'sm', className: 'no-underline' })}
                >
                  {label}
                </Link>
              );
            })}
          </>
        )}
      </div>
      {aside && <div className="flex flex-wrap items-center gap-2">{aside}</div>}
    </nav>
  );
}

function GoalsSeriesFooter({ currentYear }: { currentYear: string }) {
  const idx = GOAL_YEARS.findIndex((entry) => entry.year === currentYear);
  if (idx === -1) return null;
  const prev = GOAL_YEARS[idx - 1];
  const next = GOAL_YEARS[idx + 1];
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
            ← Previous Year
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
            Next Year →
          </span>
          <span className="font-neo text-base font-extrabold tracking-tight uppercase">{next.title}</span>
        </Link>
      ) : (
        <div aria-hidden="true" className="hidden border-l-2 border-black bg-neutral-100 sm:block" />
      )}
    </nav>
  );
}

function ReviewGroupRows({ group, filter }: { group: ReviewGroup; filter: StatusFilter }) {
  const visibleItems = filter === 'all' ? group.items : group.items.filter((item) => item.status === filter);
  if (visibleItems.length === 0) return null;

  const groupNotes = toArray(group.groupNote);
  const hasGroupMargin = groupNotes.length > 0 || Boolean(group.groupImage);

  return (
    <div className="border-b-2 border-black last:border-b-0">
      {group.title && (
        <div className="font-neo border-b-2 border-black bg-neutral-100 px-4 py-1.5 text-xs font-extrabold tracking-wider text-neutral-700 uppercase">
          {group.title}
        </div>
      )}

      {hasGroupMargin ? (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <ul className="divide-y divide-neutral-300 bg-white">
            {visibleItems.map((item, idx) => {
              const itemNotes = toArray(item.notes);
              return (
                <li key={idx} className={`border-l-4 bg-white py-3 pr-4 pl-3 ${STATUS_META[item.status].accentClass}`}>
                  <div className="flex items-start gap-3">
                    <StatusBadge status={item.status} />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`font-neo text-[15px] leading-snug font-semibold text-black ${INLINE_LINK_CLASS}`}
                      >
                        {item.text}
                      </div>
                      {itemNotes.length > 0 && (
                        <div
                          className={`mt-2 space-y-1 border-l-2 border-black bg-neutral-100 px-3 py-2 text-sm leading-relaxed font-medium text-neutral-800 ${INLINE_LINK_CLASS}`}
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
            className={`flex flex-col justify-center gap-2 border-t-2 border-black bg-neutral-100 px-4 py-3 md:border-t-0 md:border-l-2 ${INLINE_LINK_CLASS}`}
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
          {visibleItems.map((item, idx) => {
            const notes = toArray(item.notes);
            const hasNotes = notes.length > 0;
            return (
              <li key={idx} className="grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                <div
                  className={`flex items-start gap-3 border-l-4 bg-white py-3 pr-4 pl-3 ${STATUS_META[item.status].accentClass}`}
                >
                  <StatusBadge status={item.status} />
                  <div className="min-w-0 flex-1">
                    <div className={`font-neo text-[15px] leading-snug font-semibold text-black ${INLINE_LINK_CLASS}`}>
                      {item.text}
                    </div>
                  </div>
                </div>

                {hasNotes ? (
                  <div
                    className={`mx-3 mb-3 border-l-4 border-black bg-neutral-100 px-3 py-2 md:m-0 md:border-l-2 md:border-neutral-200 md:px-4 md:py-3 ${INLINE_LINK_CLASS}`}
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
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [transcriptOpen, setTranscriptOpen] = useState(!originalImage);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const counts = countCategories(categories);
  const summaryLine = `${counts.total} GOALS · ${counts.done} DONE · ${counts.partial} PARTIAL · ${counts.missed} MISSED`;

  const navAside = originalImage ? (
    <a
      href={originalImage.src}
      className={buttonClass({ variant: 'secondary', size: 'sm', className: 'no-underline' })}
    >
      Full-size image ↗
    </a>
  ) : originalUrl ? (
    <a href={originalUrl} className={buttonClass({ variant: 'secondary', size: 'sm', className: 'no-underline' })}>
      {originalLabel} ↗
    </a>
  ) : undefined;

  const filterButtons: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.total },
    { id: 'done', label: '✓ Done', count: counts.done },
    { id: 'partial', label: '~ Partial', count: counts.partial },
    { id: 'missed', label: '× Missed', count: counts.missed },
  ];

  return (
    <div className="not-prose font-neo text-black">
      {showYearNav && <GoalsYearNav currentYear={year} aside={navAside} />}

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
            <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-black bg-white px-4 py-2.5">
              <span className="font-neo text-xs font-bold tracking-wider text-neutral-700 uppercase">
                {originalImage.caption ?? `Original ${year} review sheet · Click image to inspect full size`}
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className={buttonClass({ variant: 'secondary', size: 'sm' })}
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
            className={`font-neo flex min-h-12 w-full flex-wrap items-center justify-between gap-2 border-0 bg-neutral-100 px-4 py-3 text-left text-sm font-extrabold tracking-wider text-black uppercase transition-colors duration-100 hover:bg-black hover:text-white ${transcriptOpen ? 'border-b-4 border-black' : ''}`}
          >
            <span>{transcriptOpen ? '− Hide transcript' : '+ Read transcript'}</span>
            <span className="font-mono text-xs font-bold tracking-normal">{summaryLine}</span>
          </button>
        )}

        {transcriptOpen && (
          <>
            <div className="border-b-4 border-black bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter goals by status">
                  {filterButtons.map((btn) => {
                    const active = filter === btn.id;
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFilter(btn.id)}
                        className={buttonClass({ variant: active ? 'primary' : 'secondary', size: 'sm' })}
                      >
                        <span>{btn.label}</span>
                        <span className="font-mono text-xs font-bold">{btn.count}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3 px-1">
                  {categories.map((cat) => (
                    <a
                      key={cat.title}
                      href={`#${categoryAnchorId(year, cat.title)}`}
                      className="font-neo border-b-2 border-transparent text-xs font-extrabold tracking-wider text-neutral-700 uppercase no-underline transition-colors duration-100 hover:border-black hover:text-black"
                    >
                      {cat.title}
                    </a>
                  ))}
                </div>
              </div>
              <StatusProgressBar counts={counts} />
            </div>

            {categories.map((cat) => {
              const catCounts = countItems(cat.groups);
              const hasVisibleItems =
                filter === 'all' || cat.groups.some((g) => g.items.some((item) => item.status === filter));
              if (!hasVisibleItems) return null;

              return (
                <section
                  key={cat.title}
                  id={categoryAnchorId(year, cat.title)}
                  className="scroll-mt-20 border-b-4 border-black last:border-b-0"
                >
                  <header className="flex flex-wrap items-center justify-between gap-2 bg-black px-4 py-2.5 text-white">
                    <h2 className="font-neo text-sm font-extrabold tracking-wider uppercase">{cat.title}</h2>
                    <span className="font-mono text-xs font-bold text-neutral-300">
                      {formatCategoryTally(catCounts)}
                    </span>
                  </header>

                  <div>
                    {cat.groups.map((group, gIdx) => (
                      <ReviewGroupRows key={group.title ?? gIdx} group={group} filter={filter} />
                    ))}
                  </div>

                  {filter === 'all' && cat.sectionNotes && cat.sectionNotes.length > 0 && (
                    <div
                      className={`font-neo space-y-2 border-t-2 border-black bg-neutral-100 px-4 py-3 text-sm leading-relaxed font-medium text-neutral-900 ${INLINE_LINK_CLASS}`}
                    >
                      {cat.sectionNotes.map((note, idx) => (
                        <p key={idx}>{note}</p>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}

            {verdict && (
              <div className="border-t-4 border-black bg-neutral-100 px-4 py-4">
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

      <GoalsSeriesFooter currentYear={year} />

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
      <GoalsYearNav currentYear={year} />

      {intro && (
        <p className={`font-neo mb-5 text-base leading-relaxed font-medium text-neutral-800 ${INLINE_LINK_CLASS}`}>
          {intro}
        </p>
      )}

      <div className="border-4 border-black bg-white">
        {categories.map((cat) => {
          const itemCount = cat.groups.reduce((sum, g) => sum + g.items.length, 0);
          return (
            <section key={cat.title} className="border-b-4 border-black last:border-b-0">
              <header className="flex flex-wrap items-center justify-between gap-2 bg-black px-4 py-2.5 text-white">
                <h2 className="font-neo text-sm font-extrabold tracking-wider uppercase">{cat.title}</h2>
                <span className="font-mono text-xs font-bold text-neutral-300">
                  {itemCount} {itemCount === 1 ? 'GOAL' : 'GOALS'}
                </span>
              </header>

              {cat.groups.map((group, gIdx) => (
                <div key={group.title ?? gIdx} className="border-b-2 border-black last:border-b-0">
                  {group.title && (
                    <div className="font-neo border-b-2 border-black bg-neutral-100 px-4 py-1.5 text-xs font-extrabold tracking-wider text-neutral-700 uppercase">
                      {group.title}
                    </div>
                  )}
                  <ul className="divide-y divide-neutral-300">
                    {group.items.map((item, iIdx) => (
                      <li key={iIdx} className="flex items-start gap-3 px-4 py-3">
                        <span aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 border-2 border-black bg-white" />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`font-neo text-[15px] leading-snug font-semibold text-black ${INLINE_LINK_CLASS}`}
                          >
                            {item.text}
                          </div>
                          {item.children && item.children.length > 0 && (
                            <ul className="mt-2 space-y-1.5 border-l-2 border-neutral-400 pl-3">
                              {item.children.map((child, cIdx) => (
                                <li
                                  key={cIdx}
                                  className="font-neo text-sm leading-relaxed font-medium text-neutral-800"
                                >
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
          );
        })}
      </div>

      <GoalsSeriesFooter currentYear={year} />
    </div>
  );
}
