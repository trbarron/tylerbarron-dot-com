import { useState, useSyncExternalStore } from 'react';
import { Link, useLoaderData, useRevalidator, type LinksFunction } from 'react-router';

import { Navbar } from '../components/Navbar.js';
import Footer from '../components/Footer.js';
import Button, { buttonClass } from '~/components/Button';
import { TextAreaField, TextField } from '~/components/Field';
import Notice from '~/components/Notice';
import Panel from '~/components/Panel';
import { useCopy } from '~/hooks/useCopy';
import { getImageUrl } from '~/utils/cdn';
import { entriesOpen, fetchEntries } from '~/utils/pokemonCup/entries.server';
import { pickEncounter, type Encounter } from '~/utils/pokemonCup/intro';
import { buildMeta } from '~/utils/seo';

import cupStyles from '../styles/pokemon-cup.css?url';

const REPO = 'https://github.com/trbarron/pokemon-cup-2k27';
const SPIRAL_TILES = Array.from({ length: 64 }, (_, i) => i);
const STRIPE_BARS = Array.from({ length: 16 }, (_, i) => i);

const RESOURCES = [
  { label: 'Write a bot', href: `${REPO}/blob/main/docs/writing-a-bot.md` },
  { label: 'Rules', href: `${REPO}/blob/main/RULES.md` },
  { label: 'Species pool', href: `${REPO}/blob/main/docs/species-pool.md` },
  { label: 'Code', href: REPO },
];

export const links: LinksFunction = () => [{ rel: 'stylesheet', href: cupStyles }];

export function meta() {
  return buildMeta({
    title: 'Pokémon Cup 2k27',
    description: 'A Gen 3 Pokémon tournament for bots. Build a squad, write a bot and enter by February 14.',
    path: '/pokemon-cup',
    noIndex: true, // unlisted for now; also add it to app/utils/projects.ts to launch it
  });
}

export async function loader() {
  return { entries: await fetchEntries(), open: entriesOpen() };
}

interface Entered {
  botName: string;
  code: string;
  replaced: boolean;
}

let cachedEncounter: { search: string; value: Encounter | null } | null = null;
const encounterListeners = new Set<() => void>();

function resolveEncounter(): Encounter | null {
  const search = window.location.search;
  if (cachedEncounter && cachedEncounter.search === search) return cachedEncounter.value;
  const value = pickEncounter({
    search,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    storage: window.localStorage,
  });
  cachedEncounter = { search, value };
  return value;
}

function dismissEncounter() {
  cachedEncounter = { search: window.location.search, value: null };
  for (const listener of encounterListeners) listener();
}

function subscribeEncounter(onChange: () => void) {
  encounterListeners.add(onChange);
  return () => {
    encounterListeners.delete(onChange);
  };
}

/** Shows one random Gen 1 encounter wipe on the browser's first visit to /pokemon-cup. */
function useGen1Encounter(): Encounter | null {
  return useSyncExternalStore(subscribeEncounter, resolveEncounter, () => null);
}

/** Gen 1-style black-to-transparent encounter reveal over the cup page. */
function Gen1Intro() {
  const encounter = useGen1Encounter();
  if (!encounter) return null;
  return (
    <div
      key={encounter}
      className={`pc-intro pc-intro-${encounter}`}
      aria-hidden="true"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) dismissEncounter();
      }}
    >
      {encounter === 'spiral' && SPIRAL_TILES.map((i) => <span key={i} className="pc-tile" />)}
      {encounter === 'stripes' && STRIPE_BARS.map((i) => <span key={i} className="pc-stripe" />)}
      {encounter === 'shrink' && (
        <>
          <span className="pc-shrink-layer pc-shrink-echo" />
          <span className="pc-shrink-layer pc-shrink-trail" />
          <span className="pc-shrink-layer pc-shrink-core" />
        </>
      )}
    </div>
  );
}

function EntryForm({ onEntered }: { onEntered: (entered: Entered) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/pokemonCup/submit', { method: 'POST', body: new FormData(form) });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Your entry was not saved.');
        return;
      }
      form.reset();
      onEntered(data);
    } catch {
      setError('Your entry was not saved. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row">
        <TextField
          label="Bot name"
          className="flex-1"
          name="botName"
          required
          pattern="[A-Za-z][A-Za-z0-9_\-]{2,23}"
          title="3–24 characters: letters, digits, underscores, or dashes; starts with a letter"
        />
        <TextField label="Your name" className="flex-1" name="author" required maxLength={40} />
      </div>
      <TextField label="Bot file (.py, max 512 KB)" name="file" type="file" accept=".py" required />
      <TextAreaField
        label="Squad (Showdown export)"
        name="squad"
        required
        rows={10}
        maxLength={6000}
        spellCheck={false}
        placeholder={
          'Raichu @ Magnet\nAbility: Static\nEVs: 4 HP / 252 SpA / 252 Spe\nTimid Nature\n- Thunderbolt\n- Thunder Wave\n- Toxic\n- Brick Break'
        }
      />
      <TextField
        label="Replacement code"
        name="code"
        autoComplete="off"
        spellCheck={false}
        pattern="[0-9a-f]{32}"
        title="The 32-character code from your earlier entry"
        hint="Only to replace an earlier entry."
      />
      {error && <Notice>{error}</Notice>}
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
        {busy ? 'Sending…' : 'Enter the cup'}
      </Button>
    </form>
  );
}

const PokemonCup = () => {
  const { entries, open } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const [entered, setEntered] = useState<Entered | null>(null);
  const { state: copyState, copy } = useCopy();

  return (
    <div className="relative z-10 flex min-h-screen flex-col bg-white">
      <Gen1Intro />
      <Navbar />
      <main className="font-neo mx-auto flex w-full max-w-2xl flex-grow flex-col gap-6 px-4 py-6 text-black sm:py-8">
        <h1 className="sr-only">Pokémon Cup 2k27</h1>

        <picture className="block bg-white">
          <source
            media="(max-width: 639px)"
            srcSet={getImageUrl('PokemonCup/poster-phone.png')}
            width={780}
            height={4104}
          />
          <img
            src={getImageUrl('PokemonCup/poster.png')}
            width={1600}
            height={2570}
            className="block h-auto w-full"
            alt="Pokémon Cup 2k27. Pick six of 64 Pokémon and write a bot to play them in Gen 3 single battles. Each battle, the bot secretly picks four. Each game, a bot can call one large AI model, a small one three times and Jev five times, choosing Anthropic, OpenAI or Google. Enter by February 14."
          />
        </picture>

        <section className="border-4 border-black bg-white">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b-4 border-black bg-black px-4 py-3 text-white">
            <h2 className="m-0 text-sm font-extrabold tracking-wider uppercase">Sample fight</h2>
            <span className="font-mono text-xs tracking-wider text-white/80 uppercase">Gen 3 · Bring 6, pick 4</span>
          </header>
          <div className="pc-arena" aria-hidden="true">
            <div className="pc-fighter">
              <div className="pc-ground" />
              <img
                src={getImageUrl('PokemonFight/raichu.png')}
                alt=""
                width={64}
                height={64}
                className="pc-sprite -scale-x-100"
              />
              <span className="mt-1 border-2 border-black bg-white px-2 py-0.5 font-mono text-xs font-bold tracking-wider uppercase">
                Raichu
              </span>
            </div>
            <span className="border-2 border-black bg-black px-2.5 py-1 font-mono text-xs font-bold tracking-widest text-white uppercase">
              VS
            </span>
            <div className="pc-fighter">
              <div className="pc-ground" />
              <img src={getImageUrl('PokemonFight/lapras.png')} alt="" width={64} height={64} className="pc-sprite" />
              <span className="mt-1 border-2 border-black bg-white px-2 py-0.5 font-mono text-xs font-bold tracking-wider uppercase">
                Lapras
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-4 border-t-4 border-black bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="m-0 text-sm leading-relaxed font-medium text-neutral-800">
              Play a battle against Max Damage Max, Heuristic Hank or Search Sage in your browser.
            </p>
            <Link
              to="/pokemon-cup/fight"
              className={buttonClass({ variant: 'primary', size: 'lg', className: 'w-full shrink-0 sm:w-auto' })}
            >
              Fight a bot
            </Link>
          </div>
        </section>

        <nav
          aria-label="Cup documentation"
          className="grid grid-cols-2 gap-0.5 border-4 border-black bg-black sm:grid-cols-4"
        >
          {RESOURCES.map(({ label, href }) => (
            <a
              key={label}
              href={href}
              className="flex min-h-12 items-center justify-center bg-white px-3 py-2.5 text-center text-xs font-bold tracking-wider text-black uppercase no-underline hover:bg-black hover:text-white"
            >
              {label}
            </a>
          ))}
        </nav>

        <Panel
          title="Enter"
          aside={open ? <span className="font-mono text-xs uppercase">Due Feb 14</span> : undefined}
          padded
        >
          {open ? (
            <p className="m-0 text-sm leading-relaxed text-neutral-800">
              One entry per person, by February 14, 2027 at 11:59 PM Mountain. You only need Python. Run{' '}
              <code className="bg-neutral-100 px-1.5 py-0.5 font-mono text-xs">python3 cup.py check</code> and{' '}
              <code className="bg-neutral-100 px-1.5 py-0.5 font-mono text-xs">python3 cup.py squad</code> first.
            </p>
          ) : (
            <p className="m-0 text-sm text-neutral-800">Entries closed on February 14, 2027.</p>
          )}
          {entered && (
            <Notice
              tone="info"
              title={`${entered.botName} is ${entered.replaced ? 'replaced' : 'entered'}.`}
              action={
                <Button size="sm" onClick={() => void copy(entered.code)}>
                  {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy code'}
                </Button>
              }
              className="mt-4"
            >
              Save this code. You need it to replace your entry:{' '}
              <code className="font-mono break-all">{entered.code}</code>
            </Notice>
          )}
          {open && (
            <EntryForm
              onEntered={(result) => {
                setEntered(result);
                void revalidator.revalidate();
              }}
            />
          )}
        </Panel>

        <Panel
          title="Entries"
          aside={entries.length > 0 ? <span className="font-mono text-xs">{entries.length}</span> : undefined}
        >
          {entries.length === 0 ? (
            <p className="m-0 p-6 text-sm text-neutral-600">No entries yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-0 text-sm">
                <thead>
                  <tr>
                    <th className="border-t-0 border-l-0">Bot</th>
                    <th className="border-t-0">By</th>
                    <th className="border-t-0 border-r-0">Sent</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.botName}>
                      <td className="border-b-0 border-l-0 font-mono break-all">{entry.botName}</td>
                      <td className="border-b-0">{entry.author}</td>
                      <td className="border-r-0 border-b-0 whitespace-nowrap" suppressHydrationWarning>
                        {new Date(entry.submitted).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </main>
      <Footer />
    </div>
  );
};

export default PokemonCup;
