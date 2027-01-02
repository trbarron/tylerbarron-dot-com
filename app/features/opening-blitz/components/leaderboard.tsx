import { useState, type FormEvent } from 'react';
import type { usePracticeSync } from '../hooks/use-practice-sync';
import Button from '~/components/button';
import SharedLeaderboard, { type LeaderboardRow } from '~/components/leaderboard';
import UsernameField from '~/components/username-field';
import { useUsername } from '~/hooks/use-username';
import { USERNAME_RE, USERNAME_RULE } from '~/utils/username';
import { errorMessage } from '~/utils/request';
import { claimUsername } from '../lib/leaderboard';
import type { Player, Standing, Standings } from '../lib/types';

interface LeaderboardProps {
  sync: ReturnType<typeof usePracticeSync>;
  player: Player | null;
  standings: Standings | null;
  failed: boolean;
  posting: boolean;
  retry?: () => void;
  /** A run posted before this browser had a username, to credit to the name chosen here. */
  unclaimed?: string;
  onClaimed: () => void;
}

const points = (n: number) => n.toLocaleString('en-US');
const toRow = ({ rank, username, total }: Standing): LeaderboardRow => ({ rank, username, score: total });

function UsernameForm({ unclaimed, onClaimed }: { unclaimed?: string; onClaimed: () => void }) {
  const saved = useUsername();
  const [typed, setTyped] = useState<string>();
  const name = (typed ?? saved).trim();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!USERNAME_RE.test(name)) return setError(USERNAME_RULE);
    setSaving(true);
    setError(null);
    try {
      await claimUsername(name, unclaimed);
      onClaimed();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-2 p-4" onSubmit={submit}>
      <UsernameField
        value={typed ?? saved}
        onChange={(value) => {
          setTyped(value);
          setError(null);
        }}
        error={error}
        hint={
          unclaimed
            ? 'Adds this run to your total. Use the same name on other devices.'
            : 'Use the same name on other devices.'
        }
      />
      <Button type="submit" size="sm" disabled={saving || !name}>
        Save username
      </Button>
    </form>
  );
}

/** The shared leaderboard: all players' points, the top totals, and this browser's username. */
export default function Leaderboard({
  sync,
  player,
  standings,
  failed,
  posting,
  retry,
  unclaimed,
  onClaimed,
}: LeaderboardProps) {
  const [changing, setChanging] = useState(false);
  return (
    <SharedLeaderboard
      aside={standings && <span className="shrink-0 text-xs font-bold">All players: {points(standings.total)}</span>}
      rows={standings?.top.map(toRow)}
      you={standings?.you && toRow(standings.you)}
      username={player?.username}
      failed={failed}
      empty="No named players yet"
    >
      <div className="border-t-2 border-black">
        {posting ? (
          <p role="status" className="p-4 text-sm">
            Posting score…
          </p>
        ) : retry ? (
          <div role="alert" className="space-y-2 p-4 text-sm">
            <p>Couldn’t post score.</p>
            <Button size="sm" onClick={retry}>
              Retry
            </Button>
          </div>
        ) : player && !changing ? (
          <div className="space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Playing as <strong className="break-all">{player.username}</strong>
              </span>
              <Button size="sm" onClick={() => setChanging(true)}>
                Change username
              </Button>
            </div>
            {sync.enabled ? (
              <>
                <p role="status">
                  {sync.status === 'synced'
                    ? 'Practice synced'
                    : sync.status === 'failed'
                      ? 'Practice saved locally. Sync will retry.'
                      : 'Syncing practice…'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {sync.status === 'failed' && (
                    <Button size="sm" onClick={sync.retry}>
                      Retry sync
                    </Button>
                  )}
                  <Button size="sm" disabled={sync.exporting || sync.status !== 'synced'} onClick={sync.download}>
                    {sync.exporting ? 'Downloading…' : 'Download combined log'}
                  </Button>
                  <Button size="sm" onClick={sync.toggle}>
                    Pause sync
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p>
                  Include past and future practice from this browser. Anyone using this username can download the log.
                </p>
                <Button size="sm" onClick={sync.toggle}>
                  Sync practice
                </Button>
              </>
            )}
            {sync.error && <p role="alert">{sync.error}</p>}
          </div>
        ) : (
          <>
            <UsernameForm
              unclaimed={unclaimed}
              onClaimed={() => {
                setChanging(false);
                onClaimed();
              }}
            />
            {player && (
              <div className="px-4 pb-4">
                <Button size="sm" onClick={() => setChanging(false)}>
                  Cancel
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </SharedLeaderboard>
  );
}
