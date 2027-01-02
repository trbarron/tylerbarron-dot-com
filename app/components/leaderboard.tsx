import type { ReactNode } from 'react';
import Panel from '~/components/panel';
import { Loading } from '~/components/spinner';

export interface LeaderboardRow {
  rank: number;
  username: string;
  score: number;
  /** Small print beside the score. */
  detail?: ReactNode;
}

interface LeaderboardProps {
  title?: string;
  aside?: ReactNode;
  /** One line above the rows, e.g. how scores work. */
  note?: ReactNode;
  /** Undefined until they load. */
  rows: LeaderboardRow[] | undefined;
  /** This player's row, added below when it isn't among `rows`. */
  you?: LeaderboardRow | null;
  username?: string;
  failed?: boolean;
  empty: string;
  children?: ReactNode;
}

function Row({ row, you }: { row: LeaderboardRow; you: boolean }) {
  return (
    <li className={`m-0 flex min-h-11 items-center gap-3 px-4 py-2 ${you ? 'bg-black text-white' : ''}`}>
      <span className="w-8 shrink-0 font-mono text-sm">{row.rank}</span>
      <span className="min-w-0 flex-1 truncate font-bold">
        {row.username}
        {you && ' (you)'}
      </span>
      {row.detail && <span className="shrink-0 text-xs">{row.detail}</span>}
      <span className="min-w-12 shrink-0 text-right font-mono font-bold">{row.score.toLocaleString('en-US')}</span>
    </li>
  );
}

/** Ranked players in a panel, with this browser's player inverted. `children` go below the rows. */
export default function Leaderboard({
  title = 'Leaderboard',
  aside,
  note,
  rows,
  you,
  username,
  failed = false,
  empty,
  children,
}: LeaderboardProps) {
  const youAreListed = rows?.some((row) => row.username === username);
  return (
    <Panel dark title={title} aside={aside}>
      {note && <div className="border-b-2 border-black px-4 py-2 text-xs text-gray-700">{note}</div>}
      {rows?.length ? (
        // not-prose: the daily games show this inside an article.
        <ol className="not-prose m-0 max-h-[500px] list-none divide-y divide-black overflow-y-auto p-0">
          {rows.map((row) => (
            <Row key={row.username} row={row} you={row.username === username} />
          ))}
          {you && !youAreListed && <Row row={you} you />}
        </ol>
      ) : rows ? (
        <div className="p-8 text-center text-sm font-bold">{empty}</div>
      ) : failed ? (
        <div className="p-8 text-center text-sm font-bold">Leaderboard unavailable.</div>
      ) : (
        <Loading className="p-8" />
      )}
      {children}
    </Panel>
  );
}
