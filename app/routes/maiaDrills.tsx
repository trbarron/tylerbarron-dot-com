import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { ClientLoaderFunctionArgs, LinksFunction, ShouldRevalidateFunctionArgs } from 'react-router';
import { Navbar } from '~/components/Navbar';
import Footer from '~/components/Footer';
import AddGames from '~/components/MaiaDrills/AddGames';
import BuildForm from '~/components/MaiaDrills/BuildForm';
import Drill from '~/components/MaiaDrills/Drill';
import { ProgressBar } from '~/components/MaiaDrills/RunProgress';
import { buildMeta } from '~/utils/seo';
import { loadEditToken, loadPending, saveEditToken } from '~/utils/maiaDrills/localStorage';
import { sendCompleted, withPending } from '~/utils/maiaDrills/progress';
import { trackDrillStart, trackFavorite } from '~/utils/maiaDrills/tracking';
import { DEFAULT_SETTINGS, type Deck, type DeckSummary, type GameSource } from '~/utils/maiaDrills/types';

import chessgroundBase from '../styles/chessground.base.css?url';
import chessgroundBrown from '../styles/chessground.brown.css?url';
import chessgroundCburnett from '../styles/chessground.cburnett.css?url';
import Button from '~/components/Button';
import Panel from '~/components/Panel';
import { useCopy } from '~/hooks/useCopy';
import Notice from '~/components/Notice';

// This page's document carries a looser Content-Security-Policy than the rest
// of the site: the Maia engine's WebGPU build needs eval (~/utils/csp.server).
// A policy is fixed when a document loads, so arriving here by client-side
// navigation would keep the previous page's policy and the engine would fail.
// A clientLoader only runs on client-side navigation, so this turns every one
// into a real page load, whatever link started it. The promise never settles:
// the browser is already leaving.
//
// The empty server loader is what keeps this off the first load: a route with
// a clientLoader and no loader runs the clientLoader while hydrating too,
// which here would reload the page forever.
export function loader() {
  return null;
}

export function clientLoader({ request }: ClientLoaderFunctionArgs) {
  window.location.assign(request.url);
  return new Promise<never>(() => {});
}

// Moving around inside the page (?deck=...) must not reload it.
export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname;
}

export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: chessgroundBase },
  { rel: 'stylesheet', href: chessgroundBrown },
  { rel: 'stylesheet', href: chessgroundCburnett },
];

export function meta() {
  return buildMeta({
    title: 'Marginal Maia Mentor',
    description:
      'Flashcards from your own games: the positions where a slightly stronger player would have found a better move.',
    path: '/marginal-maia-mentor',
  });
}

const SOURCE_NAMES: Record<GameSource, string> = {
  lichess: 'Lichess',
  chesscom: 'Chess.com',
};

/** The deck's error threshold: win chance, or cp on decks built before win chance. */
function describeThreshold(settings: Deck['settings']): string {
  return settings.thresholdWin === undefined && settings.thresholdCp !== undefined
    ? `≥${settings.thresholdCp} cp`
    : `≥${settings.thresholdWin ?? DEFAULT_SETTINGS.thresholdWin}% win chance`;
}

/** "thibault’s 13-card deck": a deck's name, on its page and in the favorites list. */
function deckName(username: string, cardCount: number): string {
  return `${username}’s ${cardCount}-card deck`;
}

function settingsParts(settings: Deck['settings']): string[] {
  return [`+${settings.delta} rating`, describeThreshold(settings), `depth ${settings.depth}`];
}

/** The favorite decks, with progress queued in this browser sent up first. */
function useFavoriteDecks() {
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/maiaDrills/decks')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Could not load decks.');
        if (cancelled) return;
        const listed = data.decks as DeckSummary[];
        setDecks(listed);
        // Completions still queued in this browser (offline, or from before
        // progress moved to the server) go up now, so the counts include them.
        for (const d of listed) {
          if (loadPending(d.id).length === 0) continue;
          const ids = await sendCompleted(d.id);
          if (ids && !cancelled) {
            const completed = Math.min(ids.length, d.cardCount);
            setDecks((all) => all?.map((x) => (x.id === d.id ? { ...x, completed } : x)) ?? all);
          }
        }
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not load decks.'));
    return () => {
      cancelled = true;
    };
  }, []);
  return { decks, error };
}

function FavoritesList() {
  const { decks, error } = useFavoriteDecks();

  if (error) return <Notice>{error}</Notice>;
  if (!decks) return <p className="font-neo text-sm text-gray-600">Loading…</p>;
  if (decks.length === 0) {
    return <p className="font-neo text-sm text-gray-600">No favorite decks yet.</p>;
  }

  return (
    <ul className="space-y-2">
      {decks.map((d) => (
        <li key={d.id}>
          <Link
            to={`?deck=${d.id}`}
            className="group flex items-center justify-between gap-3 border-2 border-black p-3 hover:bg-black hover:text-white"
          >
            <span className="font-neo min-w-0">
              <span className="block truncate font-bold">★ {deckName(d.username, d.cardCount)}</span>
              {!!d.completed && (
                <span className="block text-sm font-bold">
                  {d.completed}/{d.cardCount} solved
                </span>
              )}
              {[
                SOURCE_NAMES[d.source],
                ...settingsParts(d.settings),
                `${d.stats.games} games`,
                new Date(d.createdAt).toLocaleDateString(),
              ].map((detail) => (
                <span key={detail} className="block text-sm text-gray-600 group-hover:text-white/70">
                  {detail}
                </span>
              ))}
            </span>
            <span className="font-neo shrink-0 text-sm font-extrabold uppercase">Open →</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function DeckView({
  deckId,
  deck,
  solved,
  onDrill,
  onFavoriteChange,
  onUpdated,
}: {
  deckId: string;
  deck: Deck;
  /** Cards completed, by every device drilling this deck. */
  solved: number;
  onDrill: () => void;
  onFavoriteChange: (favorite: boolean) => void;
  onUpdated: () => void;
}) {
  // Only rendered once the deck has loaded in the browser, and keyed by deck, so storage is readable here.
  const [token] = useState(() => loadEditToken(deckId));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { state: copyState, copy } = useCopy();

  const toggleFavorite = async () => {
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/maiaDrills/decks', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: deckId,
          editToken: token,
          favorite: !deck.favorite,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not update the deck.');
      onFavoriteChange(data.favorite);
      trackFavorite(data.favorite);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the deck.');
    } finally {
      setSaving(false);
    }
  };

  const { stats } = deck;

  return (
    <div className="font-neo space-y-5 text-black">
      <div>
        <h2 className="text-3xl font-extrabold break-words">{deckName(deck.username, deck.cards.length)}</h2>
        {[`${SOURCE_NAMES[deck.source]} games`, ...settingsParts(deck.settings)].map((detail) => (
          <p key={detail} className="text-sm text-gray-700">
            {detail}
          </p>
        ))}
        <p className="mt-2 text-sm text-gray-700">
          {stats.positions.toLocaleString()} moves from {stats.games} games. Maia disagreed on{' '}
          {stats.disagreements.toLocaleString()} and {deck.cards.length} of those cost{' '}
          {describeThreshold(deck.settings)}.
          {stats.lost ? ` ${stats.lost.toLocaleString()} from already-lost positions were skipped.` : ''}
        </p>
        <div className="mt-3">
          <ProgressBar
            label={solved === deck.cards.length ? 'Solved · deck cleared' : 'Solved'}
            value={solved}
            max={deck.cards.length}
          />
        </div>
      </div>

      {error && <Notice>{error}</Notice>}

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="lg" className="flex-1" onClick={onDrill}>
          Start drilling
        </Button>
        {token ? (
          <Button onClick={toggleFavorite} disabled={saving} aria-pressed={!!deck.favorite}>
            {deck.favorite ? '★ Favorited' : '☆ Favorite'}
          </Button>
        ) : (
          deck.favorite && <span className="self-center px-2 font-bold">★ Favorite</span>
        )}
        {/* If the clipboard is blocked, the URL bar has the link anyway. */}
        <Button onClick={() => copy(window.location.href)}>{copyState === 'copied' ? 'Copied' : 'Copy link'}</Button>
      </div>
      {token && !deck.favorite && (
        <p className="text-xs text-gray-600">
          Unfavorited decks are kept for 30 days. Favorite it to keep it and add it to the favorites list on the
          Marginal Maia Mentor page, where anyone can open it.
        </p>
      )}
      {/* Favorites are communal: anyone can add newer games to one. */}
      {(token || deck.favorite) && <AddGames deckId={deckId} deck={deck} editToken={token} onUpdated={onUpdated} />}
    </div>
  );
}

/** Load the deck named in the URL, with its progress (sending up any queued in this browser). */
function useDeck(deckId: string | null) {
  // Kept with the id they belong to, so opening another deck shows it loading, not the last one.
  const [loaded, setLoaded] = useState<{ id: string; deck: Deck } | null>(null);
  const deck = loaded && loaded.id === deckId ? loaded.deck : null;
  /** The deck's completed card ids: the server's, plus any this browser hasn't sent yet. */
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  const loadError = failed && failed.id === deckId ? failed.message : null;
  /** Bumped to refetch the deck after new games were added to it. */
  const [reloads, setReloads] = useState(0);
  const reload = () => setReloads((n) => n + 1);

  useEffect(() => {
    if (!deckId) return;
    let cancelled = false;
    fetch(`/api/maiaDrills/decks?id=${encodeURIComponent(deckId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Could not load the deck.');
        if (cancelled) return;
        setFailed(null);
        setLoaded({ id: deckId, deck: data.deck });
        setCompleted(withPending(deckId, data.completed ?? []));
        // Anything queued here (offline answers, pre-server progress) goes up now.
        const sent = await sendCompleted(deckId);
        if (sent && !cancelled) setCompleted(withPending(deckId, sent));
      })
      .catch(
        (err) =>
          !cancelled &&
          setFailed({ id: deckId, message: err instanceof Error ? err.message : 'Could not load the deck.' }),
      );
    return () => {
      cancelled = true;
    };
  }, [deckId, reloads]);

  return { deck, loadError, completed, setCompleted, setLoaded, reload };
}

export default function MaiaDrills() {
  const [searchParams, setSearchParams] = useSearchParams();
  const deckId = searchParams.get('deck');
  const { deck, loadError, completed, setCompleted, setLoaded, reload } = useDeck(deckId);
  /** The deck being drilled: opening another deck ends the drill. */
  const [drillingId, setDrillingId] = useState<string | null>(null);
  const drilling = drillingId !== null && drillingId === deckId;

  const handleBuilt = async (built: Omit<Deck, 'createdAt'>) => {
    const res = await fetch('/api/maiaDrills/decks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(built),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Could not save the deck.');
    saveEditToken(data.id, data.editToken);
    setSearchParams({ deck: data.id });
  };

  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto flex w-full max-w-2xl flex-grow flex-col gap-6 p-4">
        <div className="border-4 border-black bg-white">
          <div className={`bg-black px-6 py-5 text-white ${deckId ? '' : 'border-b-4 border-black'}`}>
            {/* Back to building a deck from anywhere: a deck, a drill, or the page itself. */}
            <Link to="/marginal-maia-mentor" className="block hover:opacity-80">
              <h1 className="font-neo text-3xl leading-none font-extrabold tracking-tight uppercase md:text-4xl">
                Marginal Maia Mentor
              </h1>
            </Link>
          </div>
          {/* Only on the build page: on a deck or a drill it would push the board below the fold on a phone. */}
          {!deckId && (
            <div className="font-neo space-y-3 p-6 text-black">
              <p>
                <a href="https://www.maiachess.com/" className="underline" target="_blank" rel="noopener noreferrer">
                  Maia
                </a>{' '}
                predicts what a slightly stronger player would have played. When that is different from your move and
                Stockfish says it was clearly better the position becomes a flashcard for you to practice.
              </p>
              <p className="text-sm text-gray-600">Runs in your browser after a one-time ~44 MB download.</p>
            </div>
          )}
        </div>

        {deckId ? (
          loadError ? (
            <Panel padded className="w-full">
              <Notice>{loadError}</Notice>
              <Link to="/marginal-maia-mentor" className="font-neo mt-3 inline-block text-sm underline">
                Build a new deck
              </Link>
            </Panel>
          ) : !deck ? (
            <Panel padded className="w-full">
              <p className="font-neo text-sm text-gray-600">Loading…</p>
            </Panel>
          ) : drilling ? (
            <Drill
              key={deckId}
              deckId={deckId}
              deck={deck}
              completed={completed}
              setCompleted={setCompleted}
              onExit={() => setDrillingId(null)}
            />
          ) : (
            // No title bar: the deck's own heading leads it, and the page title
            // above already links back to building a new deck.
            <Panel padded className="w-full">
              <DeckView
                key={deckId}
                deckId={deckId}
                deck={deck}
                solved={deck.cards.filter((c) => completed.has(c.id)).length}
                onDrill={() => {
                  trackDrillStart({ deckCards: deck.cards.length });
                  setDrillingId(deckId);
                }}
                onFavoriteChange={(favorite) => setLoaded({ id: deckId, deck: { ...deck, favorite } })}
                onUpdated={reload}
              />
            </Panel>
          )
        ) : (
          <>
            <Panel padded className="w-full" title="Build a deck">
              <BuildForm onBuilt={handleBuilt} />
            </Panel>
            <Panel padded className="w-full" title="Favorite decks">
              <FavoritesList />
            </Panel>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
