import type { HeadToHeadRows } from '~/utils/camelUpCup/strength';

interface HeadToHeadTableProps {
  table: HeadToHeadRows;
}

/** Darker the more often the row's bot finishes ahead. */
const SHADES: [upTo: number, className: string][] = [
  [35, 'bg-white'],
  [45, 'bg-neutral-100'],
  [50, 'bg-neutral-200'],
  [55, 'bg-neutral-300'],
  [65, 'bg-neutral-400'],
  [75, 'bg-neutral-600 text-white'],
  [100, 'bg-black text-white'],
];

function shade(pct: number): string {
  return (SHADES.find(([upTo]) => pct < upTo) ?? SHADES[SHADES.length - 1])[1];
}

/** How often each bot finishes with more coins than each other bot when they share a table. */
export default function HeadToHeadTable({ table }: HeadToHeadTableProps) {
  const { names, cells } = table;
  return (
    <div className="not-prose font-neo bg-white px-4 text-black">
      <p className="mb-2 text-sm">
        How often the bot on the left finishes with more coins than the bot above, in games they both played (%).
      </p>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr>
              <td className="sticky left-0 border-0 bg-black p-0" />
              {names.map((name) => (
                <th
                  key={name}
                  scope="col"
                  className="h-36 min-w-8 border-0 p-0 pt-2 pb-1 text-center align-bottom font-mono font-normal tracking-normal normal-case"
                >
                  <span className="inline-block rotate-180 whitespace-nowrap [writing-mode:vertical-rl]">{name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {names.map((name, row) => (
              <tr key={name}>
                <th
                  scope="row"
                  className="sticky left-0 border-0 px-2 py-0 font-mono font-normal tracking-normal whitespace-nowrap normal-case"
                >
                  {name}
                </th>
                {cells[row].map((cell, col) => (
                  <td
                    key={names[col]}
                    className={`h-7 min-w-8 border border-white p-0 text-center tabular-nums ${cell ? shade(cell.pct) : 'text-gray-400'}`}
                    title={
                      cell
                        ? `${name} finished ahead of ${names[col]} in ${cell.pct.toFixed(1)}% of ${cell.games.toLocaleString('en-US')} games`
                        : undefined
                    }
                  >
                    {cell ? Math.round(cell.pct) : row === col ? '' : '–'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
