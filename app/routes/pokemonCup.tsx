import { useState } from 'react';
import { Link, useLoaderData, useRevalidator } from 'react-router';

import { Navbar } from '../components/Navbar.js';
import Footer from '../components/Footer.js';
import Button, { buttonClass } from '~/components/Button';
import { TextAreaField, TextField } from '~/components/Field';
import Notice from '~/components/Notice';
import { getImageUrl } from '~/utils/cdn';
import { entriesOpen, fetchEntries } from '~/utils/pokemonCup/entries.server';
import { buildMeta } from '~/utils/seo';

const REPO = 'https://github.com/trbarron/pokemon-cup-2k27';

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
    <form onSubmit={handleSubmit} className="mx-auto mt-4 space-y-3 px-4 lg:w-11/12">
      <div className="flex flex-col gap-3 sm:flex-row">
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
      <div className="flex justify-center">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Sending…' : 'Enter the cup'}
        </Button>
      </div>
    </form>
  );
}

const PokemonCup = () => {
  const { entries, open } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const [entered, setEntered] = useState<Entered | null>(null);

  return (
    <div className="relative z-10 flex min-h-screen flex-col bg-black bg-fixed">
      <Navbar />
      <main className="flex-grow">
        <section className="article">
          <article className="article-card">
            <header className="article-header">
              <h1 className="article-title">Pokémon Cup 2k27</h1>
            </header>
            <div className="prose">
              <section className="subarticle prose">
                <div className="overflow-hidden bg-white break-words">
                  <picture>
                    <source
                      media="(max-width: 639px)"
                      srcSet={getImageUrl('PokemonCup/poster-phone.png')}
                      width={628}
                      height={3512}
                    />
                    <img
                      src={getImageUrl('PokemonCup/poster.png')}
                      width={1600}
                      height={2593}
                      className="mx-auto h-auto w-full max-w-2xl"
                      alt="Pokémon Cup 2k27. Pick six of 64 Pokémon and write a bot to play them in Gen 3 single battles. Each battle, the bot secretly picks four. Each game, a bot can call one large AI model, a small one three times and Jev five times, choosing Anthropic, OpenAI or Google. Enter by February 14."
                    />
                  </picture>
                  <div className="mt-4 px-4">
                    <Link
                      to="/pokemon-cup/fight"
                      className={buttonClass({ variant: 'primary', size: 'lg', className: 'w-full' })}
                    >
                      Fight a bot
                    </Link>
                  </div>
                  <p>
                    <a href={`${REPO}/blob/main/docs/writing-a-bot.md`}>How to write a bot</a>
                    {' · '}
                    <a href={`${REPO}/blob/main/RULES.md`}>Rules</a>
                    {' · '}
                    <a href={`${REPO}/blob/main/docs/species-pool.md`}>Species pool</a>
                    {' · '}
                    <a href={REPO}>Code</a>
                  </p>
                </div>
              </section>

              <section className="subarticle prose">
                <h3 className="subarticle-title">Enter</h3>
                <div className="overflow-hidden bg-white break-words">
                  {open ? (
                    <p>
                      One entry per person, by February 14, 2027 at 11:59 PM Mountain. You only need Python. Run{' '}
                      <code className="font-mono">python3 cup.py check</code> and{' '}
                      <code className="font-mono">python3 cup.py squad</code> first.
                    </p>
                  ) : (
                    <p>Entries closed on February 14, 2027.</p>
                  )}
                  {entered && (
                    <Notice
                      tone="info"
                      title={`${entered.botName} is ${entered.replaced ? 'replaced' : 'entered'}.`}
                      className="mx-4 mt-4 lg:mx-auto lg:w-11/12"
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
                </div>
              </section>

              <section className="subarticle prose">
                <h3 className="subarticle-title">Entries</h3>
                <div className="overflow-x-auto bg-white px-4">
                  {entries.length === 0 ? (
                    <p>No entries yet.</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-black text-left">
                          <th className="py-2 pr-2">Bot</th>
                          <th className="py-2 pr-2">By</th>
                          <th className="py-2">Sent</th>
                        </tr>
                      </thead>
                      <tbody>
                        {entries.map((entry) => (
                          <tr key={entry.botName} className="border-b border-gray-200">
                            <td className="py-2 pr-2 font-mono break-all">{entry.botName}</td>
                            <td className="py-2 pr-2">{entry.author}</td>
                            <td className="py-2 whitespace-nowrap" suppressHydrationWarning>
                              {new Date(entry.submitted).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            </div>
          </article>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default PokemonCup;
