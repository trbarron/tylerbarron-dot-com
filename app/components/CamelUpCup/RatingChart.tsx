import type { RatingRanges } from '~/utils/camelUpCup/strength';

interface RatingChartProps {
  ratings: RatingRanges;
}

/** The chart sits between the name and the rating, or under them on a phone. */
const ROW = 'grid grid-cols-[1fr_auto] items-center gap-x-4 sm:grid-cols-[10rem_1fr_4.5rem]';
const CHART = 'order-last col-span-2 px-3 sm:order-none sm:col-span-1';

/** Each bot's Elo as a dot on its 95% range, best first. */
export default function RatingChart({ ratings }: RatingChartProps) {
  const { bots, min, max, ticks } = ratings;
  const x = (elo: number) => `${((elo - min) / (max - min)) * 100}%`;
  return (
    <div className="not-prose font-neo bg-white px-4 text-sm text-black">
      <ol className="m-0 list-none border-4 border-black p-0">
        {bots.map((bot) => (
          <li key={bot.name} className={`${ROW} border-b border-neutral-200 px-3 py-1 sm:py-0`}>
            <span className="font-mono text-xs">{bot.name}</span>
            <span className={CHART}>
              <svg className="block h-7 w-full overflow-visible" aria-hidden="true">
                {ticks.map((tick) => (
                  <line key={tick} x1={x(tick)} x2={x(tick)} y1={0} y2={28} stroke="#e5e5e5" />
                ))}
                <line x1={x(bot.low)} x2={x(bot.high)} y1={14} y2={14} stroke="#000" strokeWidth={2} />
                <line x1={x(bot.low)} x2={x(bot.low)} y1={9} y2={19} stroke="#000" strokeWidth={2} />
                <line x1={x(bot.high)} x2={x(bot.high)} y1={9} y2={19} stroke="#000" strokeWidth={2} />
                <circle cx={x(bot.elo)} cy={14} r={3.5} fill="#000" stroke="#fff" />
              </svg>
            </span>
            <span
              className="text-right whitespace-nowrap tabular-nums"
              title={`${bot.low.toFixed(1)} to ${bot.high.toFixed(1)}`}
            >
              {Math.round(bot.elo)}{' '}
              <span className="text-gray-500">±{Math.max(1, Math.round((bot.high - bot.low) / 2))}</span>
            </span>
          </li>
        ))}
        <li className={`${ROW} px-3`} aria-hidden="true">
          <span className={`${CHART} sm:col-start-2`}>
            <svg className="block h-6 w-full overflow-visible">
              {ticks.map((tick) => (
                <text key={tick} x={x(tick)} y={16} textAnchor="middle" fontSize={11} fill="#525252">
                  {tick}
                </text>
              ))}
            </svg>
          </span>
        </li>
      </ol>
      <p className="mt-2 text-xs text-gray-500">Elo with its 95% range. Overlapping ranges are too close to call.</p>
    </div>
  );
}
