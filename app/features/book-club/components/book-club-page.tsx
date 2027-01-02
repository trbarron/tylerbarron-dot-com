import { Loading } from '~/components/spinner';
import { Link, useParams } from 'react-router';
import Page from '~/components/page';
import Notice from '~/components/notice';
import Panel from '~/components/panel';
import CreatePoll from './create-poll';
import Ballot from './ballot';
import HostDashboard from './host-dashboard';
import { useBookClub } from '../hooks/use-book-club';

export default function BookClubPage({ host = false }: { host?: boolean }) {
  const { pollId } = useParams();
  return (
    <Page className="mx-auto w-full max-w-3xl space-y-8 px-4 py-10 sm:py-16">
      <header className="space-y-3 border-b-4 border-black pb-6">
        <h1 className="text-4xl font-extrabold tracking-tight uppercase sm:text-6xl">
          <Link to="/book-club">Book club</Link>
        </h1>
        <p className="text-lg">Snazzy voting tool</p>
      </header>
      {pollId ? <ExistingPoll key={`${pollId}:${host}`} id={pollId} host={host} /> : <CreatePoll />}
    </Page>
  );
}
function ExistingPoll({ id, host }: { id: string; host: boolean }) {
  const { poll, token, error, busy, act } = useBookClub(id, host);
  return (
    <div className="space-y-6">
      {error && <Notice>{error}</Notice>}
      {!poll && !error && <Loading className="p-8" />}
      {poll && (
        <>
          <div className="space-y-2">
            <h2 className="text-3xl font-extrabold break-words uppercase">{poll.title}</h2>
          </div>
          {host ? (
            <HostDashboard poll={poll} token={token} busy={busy} act={act} />
          ) : (
            <Ballot poll={poll} busy={busy} act={act} />
          )}
          {poll.closed && poll.results && (
            <Panel title="Results">
              <ol>
                {poll.results.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between gap-4 border-b-2 border-black p-4 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="text-lg font-bold break-words">{b.title}</p>
                      <p className="text-sm text-neutral-600">
                        {b.up} up · {b.down} down
                      </p>
                    </div>
                    <span className="font-mono text-3xl">
                      {b.score > 0 ? '+' : ''}
                      {b.score}
                    </span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
