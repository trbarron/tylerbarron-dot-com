// design-allow-file: color — subtle green/yellow/red status encoding mirrors the 2022–2024 annotated review sheets

import type { ReactNode } from 'react';
import { Link } from 'react-router';

export type GoalStatus = 'done' | 'partial' | 'missed';

export interface ReviewItem {
  text: ReactNode;
  status: GoalStatus;
  detail?: ReactNode;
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

export interface GoalsReviewProps {
  year: string;
  intro?: ReactNode;
  originalUrl?: string;
  originalLabel?: string;
  grade?: string;
  verdict?: ReactNode;
  nextYearHref?: string;
  nextYearLabel?: string;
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
  prevYearHref?: string;
  prevYearLabel?: string;
  columns: BoardCategory[][];
}

export const GOAL_YEARS = [
  { year: '2022', href: '/blog/2022GoalsReview', kind: 'review' },
  { year: '2023', href: '/blog/2023GoalsReview', kind: 'review' },
  { year: '2024', href: '/blog/2024GoalsReview', kind: 'review' },
  { year: '2025', href: '/blog/2025GoalsReview', kind: 'review' },
  { year: '2026', href: '/blog/2026Goals', kind: 'goals' },
] as const;

const STATUS_META: Record<
  GoalStatus,
  { label: string; symbol: string; badgeClass: string; rowClass: string; barFill: string }
> = {
  done: {
    label: 'DONE',
    symbol: '✓',
    badgeClass: 'bg-green-200 text-green-950 border-green-800',
    rowClass: 'border-l-4 border-l-green-600 bg-green-50',
    barFill: 'fill-green-600',
  },
  partial: {
    label: 'PARTIAL',
    symbol: '~',
    badgeClass: 'bg-yellow-200 text-yellow-950 border-yellow-800',
    rowClass: 'border-l-4 border-l-amber-400 bg-yellow-50',
    barFill: 'fill-amber-400',
  },
  missed: {
    label: 'MISSED',
    symbol: '×',
    badgeClass: 'bg-red-200 text-red-950 border-red-800',
    rowClass: 'border-l-4 border-l-red-600 bg-red-50',
    barFill: 'fill-red-500',
  },
};

function toArray(value?: ReactNode | ReactNode[]): ReactNode[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function countStatuses(categories: ReviewCategory[]) {
  let done = 0;
  let partial = 0;
  let missed = 0;
  for (const cat of categories) {
    for (const group of cat.groups) {
      for (const item of group.items) {
        if (item.status === 'done') done++;
        else if (item.status === 'partial') partial++;
        else missed++;
      }
    }
  }
  return { done, partial, missed, total: done + partial + missed };
}

function StatusBadge({ status }: { status: GoalStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`mt-0.5 inline-flex w-[74px] shrink-0 items-center justify-center gap-1 border px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold tracking-wider uppercase ${meta.badgeClass}`}
    >
      <span aria-hidden="true">{meta.symbol}</span>
      <span>{meta.label}</span>
    </span>
  );
}

function StatusBreakdownBar({ done, partial, missed, total }: ReturnType<typeof countStatuses>) {
  if (total === 0) return null;
  const doneW = (done / total) * 100;
  const partialW = (partial / total) * 100;
  const missedW = 100 - doneW - partialW;
  return (
    <svg
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      role="img"
      aria-label={`${done} done, ${partial} partial, ${missed} missed`}
      className="block h-1.5 w-full border-b-4 border-black bg-white"
    >
      {done > 0 && <rect x={0} y={0} width={doneW} height={4} className={STATUS_META.done.barFill} />}
      {partial > 0 && <rect x={doneW} y={0} width={partialW} height={4} className={STATUS_META.partial.barFill} />}
      {missed > 0 && (
        <rect x={doneW + partialW} y={0} width={missedW} height={4} className={STATUS_META.missed.barFill} />
      )}
    </svg>
  );
}

interface GoalsYearNavProps {
  currentYear: string;
  aside?: ReactNode;
}

export function GoalsYearNav({ currentYear, aside }: GoalsYearNavProps) {
  return (
    <nav
      aria-label="Annual goals by year"
      className="not-prose mb-4 flex flex-wrap items-center justify-between gap-2 border-2 border-black bg-white p-1.5"
    >
      <div className="flex flex-wrap items-center gap-1">
        <span className="px-2 font-mono text-[11px] font-bold tracking-wider text-neutral-600 uppercase">Goals</span>
        {GOAL_YEARS.map((entry) => {
          const active = entry.year === currentYear;
          if (active) {
            return (
              <span
                key={entry.year}
                aria-current="page"
                className="inline-flex min-h-11 items-center border-2 border-black bg-black px-3 font-mono text-xs font-bold tracking-wider text-white uppercase"
              >
                {entry.year}
              </span>
            );
          }
          return (
            <Link
              key={entry.year}
              to={entry.href}
              className="inline-flex min-h-11 items-center border-2 border-black bg-white px-3 font-mono text-xs font-bold tracking-wider text-black uppercase no-underline transition-colors duration-100 hover:bg-black hover:text-white"
            >
              {entry.year}
            </Link>
          );
        })}
      </div>
      {aside && <div className="flex flex-wrap items-center gap-2 px-1">{aside}</div>}
    </nav>
  );
}

function ReviewGroupRows({ group }: { group: ReviewGroup }) {
  const groupNotes = toArray(group.groupNote);
  const hasGroupMargin = groupNotes.length > 0 || Boolean(group.groupImage);

  return (
    <div className="border-b-2 border-black last:border-b-0">
      {group.title && (
        <div className="border-b border-black bg-neutral-100 px-3 py-1 font-mono text-[11px] font-bold tracking-wider text-neutral-700 uppercase">
          {group.title}
        </div>
      )}

      {hasGroupMargin ? (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <ul className="divide-y divide-black/15">
            {group.items.map((item, idx) => {
              const itemNotes = toArray(item.notes);
              return (
                <li key={idx} className={`py-2 pr-3 pl-2.5 ${STATUS_META[item.status].rowClass}`}>
                  <div className="flex items-start gap-2.5">
                    <StatusBadge status={item.status} />
                    <div className="min-w-0 flex-1">
                      <div className="font-neo text-[14px] leading-snug font-semibold text-black">{item.text}</div>
                      {item.detail && (
                        <div className="font-neo mt-0.5 text-[12px] leading-snug font-medium text-neutral-600">
                          {item.detail}
                        </div>
                      )}
                      {itemNotes.length > 0 && (
                        <div className="mt-1.5 space-y-1 border-l-2 border-black bg-white/80 px-2 py-1 text-[12.5px] leading-snug font-medium text-neutral-900">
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

          <div className="flex flex-col justify-center gap-2 border-t-2 border-black bg-neutral-50 px-3 py-2.5 md:border-t-0 md:border-l-4 md:border-black">
            {groupNotes.map((note, idx) => (
              <p key={idx} className="font-neo text-[13px] leading-snug font-medium text-neutral-900">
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
                  <figcaption className="mt-1 font-mono text-[11px] text-neutral-600">
                    {group.groupImage.caption}
                  </figcaption>
                )}
              </figure>
            )}
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-black/15">
          {group.items.map((item, idx) => {
            const notes = toArray(item.notes);
            return (
              <li key={idx} className="grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                <div className={`flex items-start gap-2.5 py-2 pr-3 pl-2.5 ${STATUS_META[item.status].rowClass}`}>
                  <StatusBadge status={item.status} />
                  <div className="min-w-0 flex-1">
                    <div className="font-neo text-[14px] leading-snug font-semibold text-black">{item.text}</div>
                    {item.detail && (
                      <div className="font-neo mt-0.5 text-[12px] leading-snug font-medium text-neutral-600">
                        {item.detail}
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-white px-3 py-1.5 pl-[94px] md:border-l-2 md:border-black/20 md:bg-neutral-50/70 md:py-2 md:pl-3">
                  {notes.length > 0 ? (
                    <div className="font-neo space-y-1 text-[13px] leading-snug font-medium text-neutral-800">
                      {notes.map((note, nIdx) => (
                        <p key={nIdx}>{note}</p>
                      ))}
                    </div>
                  ) : (
                    <span className="hidden font-mono text-[11px] text-neutral-400 md:inline">—</span>
                  )}
                </div>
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
  originalUrl,
  originalLabel = 'Original notes',
  grade,
  verdict,
  nextYearHref,
  nextYearLabel,
  categories,
  showYearNav = true,
}: GoalsReviewProps) {
  const totals = countStatuses(categories);

  return (
    <div className="not-prose font-neo text-black">
      {showYearNav && (
        <GoalsYearNav
          currentYear={year}
          aside={
            <>
              {originalUrl && (
                <a
                  href={originalUrl}
                  className="inline-flex min-h-11 items-center border-2 border-black bg-white px-3 font-mono text-xs font-bold tracking-wider text-black uppercase no-underline transition-colors duration-100 hover:bg-black hover:text-white"
                >
                  {originalLabel} ↗
                </a>
              )}
              {nextYearHref && nextYearLabel && (
                <Link
                  to={nextYearHref}
                  className="inline-flex min-h-11 items-center border-2 border-black bg-black px-3 font-mono text-xs font-bold tracking-wider text-white uppercase no-underline transition-colors duration-100 hover:bg-white hover:text-black"
                >
                  {nextYearLabel} →
                </Link>
              )}
            </>
          }
        />
      )}

      {intro && <p className="font-neo mb-4 text-sm leading-snug font-medium text-neutral-800">{intro}</p>}

      <div className="border-4 border-black bg-white">
        {/* Scorecard summary strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black bg-neutral-100 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold uppercase">
            <span className="text-black">{year} SCORECARD</span>
            <span className="text-neutral-400">·</span>
            <span className={`border px-1.5 py-0.5 text-[11px] ${STATUS_META.done.badgeClass}`}>
              ✓ {totals.done} DONE
            </span>
            <span className={`border px-1.5 py-0.5 text-[11px] ${STATUS_META.partial.badgeClass}`}>
              ~ {totals.partial} PARTIAL
            </span>
            <span className={`border px-1.5 py-0.5 text-[11px] ${STATUS_META.missed.badgeClass}`}>
              × {totals.missed} MISSED
            </span>
          </div>
          {grade && (
            <div className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase">
              <span className="text-neutral-600">GRADE</span>
              <span className="border-2 border-black bg-black px-2 py-0.5 text-sm leading-none text-white">
                {grade}
              </span>
            </div>
          )}
        </div>
        <StatusBreakdownBar {...totals} />

        {/* Column labels (desktop) */}
        <div className="hidden grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] border-b-2 border-black bg-white font-mono text-[10px] font-bold tracking-wider text-neutral-500 uppercase md:grid">
          <div className="px-3 py-1">Goal</div>
          <div className="border-l-2 border-black/20 px-3 py-1">Review Notes</div>
        </div>

        {/* Categories */}
        {categories.map((cat) => {
          const catTotals = countStatuses([cat]);
          return (
            <section key={cat.title} className="border-b-4 border-black last:border-b-0">
              <header className="flex items-center justify-between bg-black px-3 py-1.5 text-white">
                <h2 className="font-neo text-xs font-extrabold tracking-wider uppercase">{cat.title}</h2>
                <span className="font-mono text-[11px] font-bold tracking-wider text-white/85 uppercase">
                  {catTotals.done}✓ {catTotals.partial}~ {catTotals.missed}×
                </span>
              </header>

              <div>
                {cat.groups.map((group, gIdx) => (
                  <ReviewGroupRows key={group.title ?? gIdx} group={group} />
                ))}
              </div>

              {cat.sectionNotes && cat.sectionNotes.length > 0 && (
                <div className="border-t-2 border-black bg-neutral-100 px-3 py-2.5">
                  <div className="mb-1 font-mono text-[10px] font-bold tracking-wider text-neutral-600 uppercase">
                    {cat.title} Reflection
                  </div>
                  <div className="font-neo space-y-1.5 text-[13px] leading-snug font-medium text-neutral-900">
                    {cat.sectionNotes.map((note, idx) => (
                      <p key={idx}>{note}</p>
                    ))}
                  </div>
                </div>
              )}
            </section>
          );
        })}

        {/* Overall verdict footer */}
        {(verdict || nextYearHref) && (
          <div className="flex flex-col justify-between gap-3 border-t-4 border-black bg-neutral-100 px-3 py-3 md:flex-row md:items-center">
            <div className="flex items-start gap-3">
              {grade && (
                <span className="mt-0.5 inline-flex shrink-0 items-center justify-center border-2 border-black bg-black px-2.5 py-1 font-mono text-base leading-none font-bold text-white">
                  {grade}
                </span>
              )}
              {verdict && <p className="font-neo text-[13.5px] leading-snug font-semibold text-black">{verdict}</p>}
            </div>
            {nextYearHref && nextYearLabel && (
              <Link
                to={nextYearHref}
                className="inline-flex min-h-11 shrink-0 items-center justify-center border-2 border-black bg-white px-3 font-mono text-xs font-bold tracking-wider text-black uppercase no-underline transition-colors duration-100 hover:bg-black hover:text-white"
              >
                {nextYearLabel} →
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function GoalsBoard({ year, intro, prevYearHref, prevYearLabel, columns }: GoalsBoardProps) {
  const totalGoals = columns.reduce(
    (sum, col) => sum + col.reduce((cSum, cat) => cSum + cat.groups.reduce((gSum, g) => gSum + g.items.length, 0), 0),
    0,
  );

  return (
    <div className="not-prose font-neo text-black">
      <GoalsYearNav
        currentYear={year}
        aside={
          <>
            <span className="font-mono text-xs font-bold tracking-wider text-neutral-600 uppercase">
              {totalGoals} GOALS
            </span>
            {prevYearHref && prevYearLabel && (
              <Link
                to={prevYearHref}
                className="inline-flex min-h-11 items-center border-2 border-black bg-white px-3 font-mono text-xs font-bold tracking-wider text-black uppercase no-underline transition-colors duration-100 hover:bg-black hover:text-white"
              >
                ← {prevYearLabel}
              </Link>
            )}
          </>
        }
      />

      {intro && <p className="font-neo mb-4 text-sm leading-snug font-medium text-neutral-800">{intro}</p>}

      <div className="grid grid-cols-1 border-4 border-black bg-white md:grid-cols-2">
        {columns.map((colCategories, colIdx) => (
          <div
            key={colIdx}
            className={colIdx > 0 ? 'border-t-4 border-black md:border-t-0 md:border-l-4 md:border-black' : ''}
          >
            {colCategories.map((cat, catIdx) => {
              const catCount = cat.groups.reduce((s, g) => s + g.items.length, 0);
              return (
                <section key={cat.title} className={catIdx > 0 ? 'border-t-4 border-black' : ''}>
                  <header className="flex items-center justify-between bg-black px-3 py-1.5 text-white">
                    <h2 className="font-neo text-xs font-extrabold tracking-wider uppercase">{cat.title}</h2>
                    <span className="font-mono text-[11px] font-bold text-white/80 uppercase">{catCount}</span>
                  </header>

                  {cat.groups.map((group, gIdx) => (
                    <div key={group.title ?? gIdx} className="border-b-2 border-black last:border-b-0">
                      {group.title && (
                        <div className="border-b border-black bg-neutral-100 px-3 py-1 font-mono text-[11px] font-bold tracking-wider text-neutral-700 uppercase">
                          {group.title}
                        </div>
                      )}
                      <ul className="divide-y divide-black/15">
                        {group.items.map((item, iIdx) => (
                          <li key={iIdx} className="px-3 py-2">
                            <div className="flex items-start gap-2.5">
                              <span
                                aria-hidden="true"
                                className="mt-1 inline-block h-3 w-3 shrink-0 border-2 border-black bg-white"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-neo text-[14px] leading-snug font-semibold text-black [&_a]:border-b-2 [&_a]:border-black [&_a]:font-bold [&_a]:text-black [&_a]:no-underline [&_a]:hover:bg-black [&_a]:hover:text-white">
                                  {item.text}
                                </div>
                                {item.children && item.children.length > 0 && (
                                  <ul className="mt-1.5 space-y-1 border-l-2 border-black/30 pl-2.5">
                                    {item.children.map((child, cIdx) => (
                                      <li
                                        key={cIdx}
                                        className="font-neo text-[13px] leading-snug font-medium text-neutral-800"
                                      >
                                        {child}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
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
        ))}
      </div>
    </div>
  );
}
