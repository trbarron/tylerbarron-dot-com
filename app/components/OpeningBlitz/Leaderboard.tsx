import { useState, type FormEvent } from 'react';
import Button from '~/components/Button';
import { TextField } from '~/components/Field';
import Panel from '~/components/Panel';
import { claimUsername } from '~/utils/openingBlitz/leaderboard';
import type { Player, Standing, Standings } from '~/utils/openingBlitz/types';

interface LeaderboardProps {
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

function Row({ s, you }: { s: Standing; you: boolean }) {
  return (
    <li className={`flex items-baseline gap-3 px-4 py-2 text-sm ${you ? 'bg-black text-white' : ''}`}>
      <span className="w-8 font-mono">{s.rank}</span>
      <span className="min-w-0 flex-1 truncate font-bold">{s.username}</span>
      <span className="font-mono">{points(s.total)}</span>
    </li>
  );
}

function UsernameForm({ unclaimed, onClaimed }: { unclaimed?: string; onClaimed: () => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await claimUsername(name.trim(), unclaimed);
      onClaimed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save the username.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-2 border-t-2 border-black p-4" onSubmit={submit}>
      <TextField
        label="Username"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={20}
        autoComplete="nickname"
        hint={
          error ??
          (unclaimed
            ? 'Adds this run to your total. Use the same name on other devices.'
            : 'Use the same name on other devices.')
        }
      />
      <Button type="submit" size="sm" disabled={saving || !name.trim()}>
        Save username
      </Button>
    </form>
  );
}

/** The shared leaderboard: all players' points, the top totals, and this browser's username. */
export default function Leaderboard({
  player,
  standings,
  failed,
  posting,
  retry,
  unclaimed,
  onClaimed,
}: LeaderboardProps) {
  const you = standings?.you;
  const youShown = you && standings.top.some((s) => s.rank === you.rank);
  return (
    <Panel
      dark
      title="Leaderboard"
      aside={standings && <span className="font-neo text-xs font-bold">All players: {points(standings.total)}</span>}
    >
      <div className="font-neo text-black">
        {standings ? (
          standings.top.length ? (
            <ol className="divide-y divide-black">
              {standings.top.map((s) => (
                <Row key={s.username} s={s} you={s.username === player?.username} />
              ))}
              {you && !youShown && <Row s={you} you />}
            </ol>
          ) : (
            <p className="p-4 text-sm">No named players yet.</p>
          )
        ) : (
          <p className="p-4 text-sm text-gray-600">{failed ? 'Leaderboard unavailable.' : 'Loading…'}</p>
        )}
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
        ) : player ? (
          <p className="border-t-2 border-black p-4 text-sm">
            Playing as <strong>{player.username}</strong>
          </p>
        ) : (
          <UsernameForm unclaimed={unclaimed} onClaimed={onClaimed} />
        )}
      </div>
    </Panel>
  );
}
