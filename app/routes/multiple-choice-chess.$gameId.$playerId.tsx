import { replace, type ClientLoaderFunctionArgs } from 'react-router';
import Page from '~/components/page';
import { Loading } from '~/components/spinner';
import { saveSeat } from '~/features/multiple-choice-chess/lib/seat';
import { buildMeta } from '~/utils/seo';

export function meta() {
  return buildMeta({ title: 'Multiple Choice Chess', noIndex: true });
}

// A game's address used to end in the player's id. Save the id, then go to the
// game's own address in place of this one, so the id doesn't stay in the tab's
// history. With no server loader, this runs on the first load too.
export function clientLoader({ params }: ClientLoaderFunctionArgs) {
  const gameId = (params.gameId ?? '').toLowerCase();
  const playerId = params.playerId ?? '';
  if (playerId.startsWith('p_')) saveSeat({ gameId, playerId });
  throw replace(`/multiple-choice-chess/${gameId}`);
}

export function HydrateFallback() {
  return (
    <Page>
      <Loading className="p-8">Loading game…</Loading>
    </Page>
  );
}

// Never shown: the loader always leaves. Without it, React Router serves no page here.
export default HydrateFallback;
