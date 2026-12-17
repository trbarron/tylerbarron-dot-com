/**
 * SSR render tests for GoalsSheet (GoalsReview and GoalsBoard).
 * Verifies collapsed-by-default transcript drawers for image-first years,
 * symbol-only status markers without summary counts, and prev/next series navigation.
 */

import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { ReactElement } from 'react';

import { GoalsBoard, GoalsReview, visibleGoalYears } from '~/components/GoalsSheet';

const render = (el: ReactElement) => renderToString(<MemoryRouter>{el}</MemoryRouter>).replace(/<!-- -->/g, '');

const sampleCategories = [
  {
    title: 'Personal',
    groups: [
      {
        title: 'Projects',
        items: [
          { text: 'Ship a cool project', status: 'done' as const, notes: 'Shipped it' },
          { text: 'Guest on a podcast', status: 'missed' as const },
        ],
      },
    ],
  },
  {
    title: 'Physical',
    groups: [
      {
        title: 'Diet',
        items: [{ text: 'Make perfect Pad See Ew', status: 'partial' as const, notes: 'Close enough' }],
      },
    ],
  },
];

describe('GoalsReview', () => {
  it('renders original image first with a collapsed transcript drawer and no status sums', () => {
    const html = render(
      <GoalsReview
        year="2024"
        originalImage={{
          src: '/images/posts/2024GoalsReview/2024-review.webp',
          alt: 'Original annotated 2024 goals review',
        }}
        categories={sampleCategories}
      />,
    );

    expect(html).toContain('/images/posts/2024GoalsReview/2024-review.webp');
    expect(html).toContain('Full-size ↗');
    expect(html).toContain('+ Read transcript');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('GOALS ·');
    // Transcript body stays collapsed on initial render
    expect(html).not.toContain('Ship a cool project');
    // Series footer links adjacent years
    expect(html).toContain('2023 Goals Review');
    expect(html).toContain('2025 Goals Review');
  });

  it('renders symbol-only status markers, PDF link, and verdict without top summary counts', () => {
    const html = render(
      <GoalsReview
        year="2025"
        originalUrl="/images/posts/2025GoalsReview/2025-review.pdf"
        originalLabel="Original PDF"
        verdict="Solid B year."
        categories={sampleCategories}
      />,
    );

    expect(html).toContain('Original PDF ↗');
    expect(html).toContain('Ship a cool project');
    expect(html).toContain('Solid B year.');
    expect(html).toContain('aria-label="Accomplished"');
    expect(html).toContain('aria-label="Partially accomplished"');
    expect(html).toContain('aria-label="Not accomplished"');
    expect(html).not.toContain('DONE');
    expect(html).not.toContain('PARTIAL');
    expect(html).not.toContain('MISSED');
    expect(html).toContain('2024 Goals Review');
    expect(html).toContain('2026 Goals');
  });
});

describe('GoalsBoard', () => {
  it('renders forward-looking goals as a static list without checkboxes or LIVE labels', () => {
    const html = render(
      <GoalsBoard
        year="2026"
        categories={[
          {
            title: 'Personal',
            groups: [
              {
                title: 'Projects',
                items: [{ text: 'Learn to DJ', children: ['Record a 30 minute set'] }],
              },
            ],
          },
        ]}
      />,
    );

    expect(html).toContain('2026 Goals');
    expect(html).not.toContain('LIVE');
    expect(html).toContain('Learn to DJ');
    expect(html).toContain('Record a 30 minute set');
    expect(html).toContain('2025 Goals Review');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it('links 2026 Goals forward to 2026 Goals Review and 2027 Goals', () => {
    const html = render(<GoalsBoard year="2026" categories={[]} />);

    expect(html).toContain('/blog/2026GoalsReview');
    expect(html).toContain('/blog/2027Goals');
    expect(html).toContain('Next →');
  });

  it('links 2027 Goals back to 2026 Goals Review with no Next link', () => {
    const html = render(<GoalsBoard year="2027" categories={[]} />);

    expect(html).toContain('/blog/2026GoalsReview');
    expect(html).toContain('/blog/2026Goals');
    expect(html).toContain('← Previous');
    expect(html).not.toContain('Next →');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it('keeps unlisted goal pages out of public nav while linking unlisted pages together', () => {
    const sample = [
      { year: '2027', href: '/blog/2027Goals', title: '2027 Goals', kind: 'goals' as const },
      {
        year: '2027',
        href: '/blog/2027GoalsReview',
        title: '2027 Goals Review',
        kind: 'review' as const,
        unlisted: true,
      },
      { year: '2028', href: '/blog/2028Goals', title: '2028 Goals', kind: 'goals' as const, unlisted: true },
    ];

    expect(visibleGoalYears('/blog/2027Goals', sample).map((y) => y.href)).toEqual(['/blog/2027Goals']);
    expect(visibleGoalYears('/blog/2028Goals', sample).map((y) => y.href)).toEqual([
      '/blog/2027Goals',
      '/blog/2027GoalsReview',
      '/blog/2028Goals',
    ]);
  });
});
