import { useCallback, useMemo, useRef, useState } from 'react';
import { usePolling } from '~/hooks/usePolling';
import { useStoredValue } from '~/hooks/useStoredValue';
import { fetchStandings, postRun, parsePlayer, PLAYER_KEY } from '../lib/leaderboard';
import { newId } from '../lib/pgnTree';
import type { Player, RunResult, Standings } from '../lib/types';

interface Submission {
  id: string;
  player: Player | null;
  result: Pick<RunResult, 'score' | 'correct' | 'attempts'>;
  started: number;
}

/** This browser's player, and the shared leaderboard (refreshed every minute, or on `refresh`). */
export function useLeaderboard() {
  const playerRaw = useStoredValue(PLAYER_KEY);
  const player = useMemo(() => parsePlayer(playerRaw), [playerRaw]);
  const [standings, setStandings] = useState<Standings | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const result = await fetchStandings(player?.username ?? null, signal);
        if (signal.aborted) return;
        setStandings(result);
        setFailed(false);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    },
    [player?.username],
  );
  usePolling(load, 60_000, { restartKey: `${player?.username ?? ''}|${version}` });

  const refresh = () => setVersion((v) => v + 1);
  const latest = useRef<string | null>(null);
  const [pending, setPending] = useState(0);
  const [errors, setErrors] = useState<Submission[]>([]);
  const [unclaimed, setUnclaimed] = useState<string>();

  const send = async (submission: Submission) => {
    setPending((n) => n + 1);
    try {
      const posted = await postRun(submission.player, submission.result, submission.id);
      if (latest.current === submission.id) setUnclaimed(posted.unclaimed);
      refresh();
    } catch {
      setErrors((previous) => [...previous, submission]);
    } finally {
      setPending((n) => n - 1);
    }
  };

  const submit = ({ score, correct, attempts }: RunResult) => {
    const id = newId();
    latest.current = id;
    setUnclaimed(undefined);
    void send({ id, player, result: { score, correct, attempts }, started: Date.now() });
  };

  const retry = () => {
    setErrors([]);
    for (const entry of errors) {
      // Stay inside the server's one-hour receipt lifetime.
      if (Date.now() - entry.started < 55 * 60_000) void send(entry);
    }
  };

  const onClaimed = () => {
    setUnclaimed(undefined);
    refresh();
  };
  return {
    player,
    standings,
    failed,
    submit,
    posting: pending > 0,
    retry: errors.length ? retry : undefined,
    unclaimed,
    onClaimed,
  };
}
