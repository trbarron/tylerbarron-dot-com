import Notice from '~/components/notice';
import { Loading } from '~/components/spinner';
import React, { Suspense } from 'react';

import Stat from '~/components/stat';
import { useJson } from '~/hooks/use-json';
import type { CatDetailedData } from '~/types/cat-tracker';
import { CAT_TRACKER_API, unwrap } from '~/utils/cat-tracker';

const WorkTimeChart = React.lazy(() => import('./work-time-chart'));

interface CatSplitBarProps {
  label: string;
  tuni: number;
  checo: number;
  other: number;
}

// `other` is pre-model data that can't be attributed to either cat — kept separate rather than folded in.
function CatSplitBar({ label, tuni, checo, other }: CatSplitBarProps) {
  const total = tuni + checo + other;
  if (total <= 0) return null;

  const pct = (v: number) => (v / total) * 100;
  const segments = [
    { key: 'checo', value: checo, className: 'bg-black text-white' },
    { key: 'tuni', value: tuni, className: 'border-l-2 border-black bg-white text-black' },
    { key: 'other', value: other, className: 'border-l-2 border-black bg-gray-400 text-black' },
  ].filter((s) => s.value > 0);

  return (
    <div className="mb-4">
      <div className="mb-1 flex justify-between text-xs text-gray-600">
        <span className="font-semibold">{label}</span>
        <span>{hours(total)}</span>
      </div>
      <div className="flex h-8 border-2 border-black">
        {/* eslint-disable react/forbid-dom-props */}
        {segments.map((s) => (
          <div
            key={s.key}
            className={`flex items-center justify-center text-sm font-bold ${s.className}`}
            style={{ width: `${pct(s.value)}%` }}
          >
            {pct(s.value) > 12 && `${pct(s.value).toFixed(0)}%`}
          </div>
        ))}
        {/* eslint-enable react/forbid-dom-props */}
      </div>
    </div>
  );
}

function parseDetails(answer: unknown): CatDetailedData {
  const data = unwrap<CatDetailedData>(answer);
  const totals = [data.last_week_work_time, data.thirty_days_work_time, data.lifetime_work_time];
  if (!totals.every((total) => typeof total === 'number') || !Array.isArray(data.work_time_histogram))
    throw new Error('Invalid data format received');
  return data;
}

const hours = (value: number) => `${value.toFixed(1)} h`;

export default function DetailedStats() {
  const { data, loading } = useJson(`${CAT_TRACKER_API}/details`, parseDetails);

  if (loading) return <Loading className="mt-8" />;
  if (!data) return <Notice className="mt-8 text-left">Couldn’t load the details.</Notice>;
  return <CatDetails data={data} />;
}

export function CatDetails({ data }: { data: CatDetailedData }) {
  return (
    <div className="mt-8">
      <div className="mx-auto mb-8 grid max-w-xl gap-3 sm:grid-cols-3">
        <Stat label="Last Week" value={hours(data.last_week_work_time)} />
        <Stat label="Last 30 Days" value={hours(data.thirty_days_work_time)} />
        <Stat label="Lifetime" value={hours(data.lifetime_work_time)} />
      </div>

      {data.per_cat_work_time && (
        <div className="mx-auto mb-8 max-w-3xl">
          <h3 className="mt-8 mb-4 text-2xl font-bold">Who Did the Work?</h3>
          <div className="mb-3 flex justify-center gap-6 text-xs text-gray-600">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 bg-black" /> Checo
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 border-2 border-black bg-white" /> Tuni
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 bg-gray-400" /> Unknown
            </span>
          </div>
          <CatSplitBar
            label="Last Week"
            tuni={data.per_cat_work_time.tuni.last_week_hours}
            checo={data.per_cat_work_time.checo.last_week_hours}
            other={data.per_cat_work_time.other.last_week_hours}
          />
          <CatSplitBar
            label="Last 30 Days"
            tuni={data.per_cat_work_time.tuni.thirty_days_hours}
            checo={data.per_cat_work_time.checo.thirty_days_hours}
            other={data.per_cat_work_time.other.thirty_days_hours}
          />
          <CatSplitBar
            label="Lifetime"
            tuni={data.per_cat_work_time.tuni.lifetime_hours}
            checo={data.per_cat_work_time.checo.lifetime_hours}
            other={data.per_cat_work_time.other.lifetime_hours}
          />
        </div>
      )}

      <h3 className="mt-8 mb-4 text-2xl font-bold">Work Time Distribution (Last 30 Days)</h3>
      {data.work_time_histogram && data.work_time_histogram.length > 0 ? (
        <Suspense fallback={<Loading className="h-[400px]" />}>
          <WorkTimeChart data={data.work_time_histogram} />
        </Suspense>
      ) : (
        <p className="text-xl text-gray-500">No histogram data available</p>
      )}
    </div>
  );
}
