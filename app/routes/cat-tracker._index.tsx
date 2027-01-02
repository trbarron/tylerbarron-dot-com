import { Loading } from '~/components/spinner';
import { useState, Suspense, lazy } from 'react';
import { Link, useLoaderData, useRevalidator } from 'react-router';

import Page from '~/components/page';
import ImageDisplay from '~/features/cat-tracker/components/cat-image';
import { CatSummaryData as CatSummaryDataSchema } from '~/contracts/cat-tracker';
import type { CatSummaryData } from '~/types/cat-tracker';
import { CAT_TRACKER_API } from '~/features/cat-tracker/lib/cat-tracker';
import { readStored } from '~/utils/contract.server';
import { buildMeta } from '~/utils/seo';
import Button from '~/components/button';
import Notice from '~/components/notice';
import { useNow } from '~/hooks/use-now';
import { usePolling } from '~/hooks/use-polling';

export function meta() {
  return buildMeta({
    title: 'Cat Tracker',
    description: 'A live dashboard for my cat: camera feed, activity stats, and history.',
    path: '/cat-tracker',
  });
}

const DetailedStats = lazy(() => import('~/features/cat-tracker/components/detailed-stats'));

const REFRESH_MS = 240_000;

export const loader = async () => {
  try {
    const basicResponse = await fetch(CAT_TRACKER_API, { signal: AbortSignal.timeout(5000) });
    const data = (await basicResponse.json()) as { body?: string };
    const basicData = readStored(CatSummaryDataSchema, data.body, 'catTracker: summary response');
    if (!basicData) {
      return Response.json({ error: 'Failed to load data' }, { status: 500 });
    }

    return Response.json({ basicData, fetchedAt: Date.now() });
  } catch (error) {
    console.error('Error fetching data:', error);
    return Response.json({ error: 'Failed to load data' }, { status: 500 });
  }
};

/** Seconds in an `H:MM:SS` duration, or 0 if it isn't one. */
function toSeconds(duration = ''): number {
  const [hours, minutes, seconds] = duration.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds || 0;
}

const toClock = (total: number) =>
  [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');

export default function ChecoLiveTracker() {
  const loaderData = useLoaderData<{
    basicData: CatSummaryData | undefined;
    fetchedAt?: number;
  }>();
  const basicData = loaderData.basicData;
  const [showDetails, setShowDetails] = useState(false);
  const fetchedAt = loaderData.fetchedAt ?? 0;
  const present = Boolean(basicData?.is_present);
  const now = useNow(present ? 1000 : null, fetchedAt);
  const elapsedSeconds = present && fetchedAt ? Math.max(0, Math.floor((now - fetchedAt) / 1000)) : 0;

  const checo = toSeconds(basicData?.checo_time);
  const tuni = toSeconds(basicData?.tuni_time);
  const checoPercent = checo + tuni > 0 ? (100 * checo) / (checo + tuni) : 50;
  const tuniPercent = 100 - checoPercent;

  let contribution = 'Both cats worked equally today';
  if (checo + tuni === 0) contribution = 'No work time recorded today';
  else if (checo > tuni) contribution = `Checo contributed ${checoPercent.toFixed(0)}% of today's time`;
  else if (tuni > checo) contribution = `Tuni contributed ${tuniPercent.toFixed(0)}% of today's time`;

  // The first poll runs at once, when the loader's answer is still fresh.
  const { revalidate } = useRevalidator();
  usePolling(() => (Date.now() - fetchedAt > REFRESH_MS / 2 ? revalidate() : undefined), REFRESH_MS);

  return (
    <Page>
      <section className="article">
        <article className="article-card">
          <header className="article-header">
            <h1 className="article-title">Cat Work Tracker</h1>
          </header>
          <div className="prose">
            <div className="text-center">
              {!basicData ? (
                <Notice title="Error loading data" className="mx-auto my-8 max-w-2xl text-left" />
              ) : (
                <>
                  <div className="mx-auto my-8 max-w-2xl px-4">
                    {/* Main Info Card */}
                    <div className="mb-8 text-center">
                      {/* Total Time - Hero Element */}
                      <div className="mb-3 text-sm text-black">Today</div>
                      <div className="mb-1 font-mono text-5xl font-bold text-black">
                        {toClock(toSeconds(basicData.work_time) + elapsedSeconds)}
                      </div>

                      {/* Currently Working - Subtle */}
                      <div className="my-2 text-sm text-black">
                        Currently Working:{' '}
                        <span
                          className={`px-2 py-1 text-sm font-bold ${
                            basicData.is_present
                              ? basicData.cat === 'Tuni'
                                ? 'border-2 border-black bg-white text-black'
                                : 'border-2 border-black bg-black text-white'
                              : 'text-gray-700'
                          }`}
                        >
                          {basicData.is_present ? basicData.cat : 'None'}
                        </span>
                      </div>
                    </div>

                    {/* Horizontal Percentage Bar with integrated legend */}
                    <div>
                      <div className="mb-2 flex justify-between px-1 text-xs text-black">
                        <span>Checo</span>
                        <span>Tuni</span>
                      </div>

                      <div className="flex h-10 border-2 border-black">
                        {/* eslint-disable react/forbid-dom-props */}
                        <div
                          className="flex items-center justify-center bg-black text-xl font-bold text-white transition-all duration-100"
                          style={{ width: `${checoPercent}%` }}
                        >
                          {checoPercent > 15 && `${checoPercent.toFixed(0)}%`}
                        </div>
                        <div
                          className="flex items-center justify-center border-l-2 border-black bg-white text-xl font-bold text-black transition-all duration-100"
                          style={{ width: `${tuniPercent}%` }}
                        >
                          {tuniPercent > 15 && `${tuniPercent.toFixed(0)}%`}
                        </div>
                        {/* eslint-enable react/forbid-dom-props */}
                      </div>

                      {/* Explanation Text */}
                      <div className="mt-3 text-center text-xs text-gray-700">{contribution}</div>
                    </div>
                  </div>
                  <ImageDisplay />

                  <Button onClick={() => setShowDetails(!showDetails)}>
                    {showDetails ? 'Hide Details' : 'Show Details'}
                  </Button>

                  {showDetails && (
                    <Suspense fallback={<Loading className="mt-8" />}>
                      <DetailedStats />
                    </Suspense>
                  )}
                </>
              )}
              <Link
                to="/cat-tracker/blog"
                className="hover:bg-accent hover:border-accent mx-auto mt-8 mb-8 block w-fit border-b-[3px] border-black pb-0.5 font-semibold text-black transition-all duration-100 hover:text-white"
              >
                Learn more about the Cat Tracker project
              </Link>
            </div>
          </div>
        </article>
      </section>
    </Page>
  );
}
