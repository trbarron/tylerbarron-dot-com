/**
 * SSR render tests for GoalsSheet (GoalsReview and GoalsBoard).
 * Verifies collapsed-by-default transcript drawers for image-first years,
 * symbol-only status markers without summary counts, and prev/next series navigation.
 */

import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { ReactElement } from 'react';

import { GoalsBoard, GoalsReview } from '~/components/GoalsSheet';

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

  it('keeps unlisted goal pages out of the nav on public pages', () => {
    const html = render(<GoalsBoard year="2026" categories={[]} />);

    expect(html).not.toContain('/blog/2026GoalsReview');
    expect(html).not.toContain('/blog/2027Goals');
    expect(html).not.toContain('Next →');
  });

  it('links unlisted goal pages to each other', () => {
    const html = render(<GoalsBoard year="2027" categories={[]} />);

    expect(html).toContain('/blog/2026GoalsReview');
    expect(html).toContain('/blog/2026Goals');
    expect(html).toContain('← Previous');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });
});
