import Panel from '~/components/panel';
import { Loading } from '~/components/spinner';
import { timeAgo } from '~/utils/time-ago';

export interface OpenGame {
  id: string;
  openedAt: number;
  /** Small print before the age, e.g. seats taken. */
  detail?: string;
}

interface OpenGamesProps {
  /** Undefined until they load. */
  games: OpenGame[] | undefined;
  /** When `games` were fetched: ages are as of then. */
  fetchedAt?: number;
  failed?: boolean;
  disabled?: boolean;
  onJoin: (id: string) => void;
}

/** A lobby's list of games to join. Each row is one button. */
export default function OpenGames({ games, fetchedAt = 0, failed = false, disabled = false, onJoin }: OpenGamesProps) {
  return (
    <Panel title="Open Games" className="w-full max-w-xl">
      {games?.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-4">
          {games.map(({ id, openedAt, detail }) => (
            <li key={id} className="m-0">
              <button
                type="button"
                onClick={() => onJoin(id)}
                disabled={disabled}
                className="group flex min-h-11 w-full items-center justify-between gap-3 border-2 border-black px-3 py-2 text-left hover:bg-black hover:text-white disabled:opacity-50"
              >
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                  <span className="font-bold break-all">{id}</span>{' '}
                  <span className="text-sm text-gray-600 group-hover:text-white/70">
                    {detail && `${detail} · `}
                    {timeAgo(openedAt, fetchedAt)}
                  </span>
                </span>{' '}
                <span className="shrink-0 text-sm font-extrabold tracking-wide uppercase">Join</span>
              </button>
            </li>
          ))}
        </ul>
      ) : games ? (
        <div className="p-8 text-center text-sm font-bold">No open games yet</div>
      ) : failed ? (
        <div className="p-8 text-center text-sm font-bold">Open games unavailable.</div>
      ) : (
        <Loading className="p-8" />
      )}
    </Panel>
  );
}
