import { useState } from 'react';
import Button from '~/components/Button';
import { TextAreaField, TextField } from '~/components/Field';
import Notice from '~/components/Notice';
import { useCopy } from '~/hooks/useCopy';
import { getImageUrl } from '~/utils/cdn';
import { RULES } from '~/utils/pokemonCup/rules';

const SQUAD_PREVIEW = ['venusaur', 'charizard', 'blastoise', 'haunter', 'scyther', 'aggron'] as const;

interface Entered {
  botName: string;
  code: string;
  replaced: boolean;
}

interface EnterCardProps {
  open: boolean;
  onSubmitted: () => void;
}

function EntryForm({ onEntered }: { onEntered: (entered: Entered) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = new FormData(form);
    const botName = String(body.get('botName') ?? '').trim();
    const author = String(body.get('author') ?? '').trim();
    const squad = String(body.get('squad') ?? '').trim();
    const file = body.get('file');
    if (!botName) {
      setError('Enter a bot name.');
      return;
    }
    if (!author) {
      setError('Enter your name.');
      return;
    }
    if (!(file instanceof File) || file.size === 0) {
      setError('Attach your bot as a .py file.');
      return;
    }
    if (!squad) {
      setError('Paste your squad.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/pokemonCup/submit', { method: 'POST', body });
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
    <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row">
        <TextField label="Bot name" className="flex-1" name="botName" maxLength={40} />
        <TextField label="Your name" className="flex-1" name="author" maxLength={60} />
      </div>
      <TextField label="Bot file (.py, max 512 KB)" name="file" type="file" accept=".py" />
      <TextAreaField
        label="Squad (Showdown export)"
        name="squad"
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
        hint="Only to replace an earlier entry."
      />
      {error && <Notice>{error}</Notice>}
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
        {busy ? 'Sending…' : 'Enter the cup'}
      </Button>
    </form>
  );
}

export default function EnterCard({ open, onSubmitted }: EnterCardProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [entered, setEntered] = useState<Entered | null>(null);
  const { state: copyState, copy } = useCopy();

  return (
    <section className="border-4 border-black bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b-4 border-black bg-black px-4 py-3 text-white">
        <h2 className="m-0 text-sm font-extrabold tracking-wider uppercase">Enter</h2>
        {open && (
          <span className="font-mono text-xs tracking-wider text-white/80 uppercase">
            Rules v{RULES.version} · Due Feb 14
          </span>
        )}
      </header>

      <div className="pc-entry-stage" aria-hidden="true">
        <div className="flex w-full max-w-[176px] flex-col justify-self-center border-2 border-black bg-white">
          <div className="bg-black px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-white uppercase">
            bot.py
          </div>
          <div className="flex flex-1 flex-col justify-center px-2.5 py-2 font-mono text-[11px] leading-relaxed text-black">
            <div>class MyBot:</div>
            <div className="pl-2">def move(g):</div>
            <div className="pl-4 text-neutral-600">return best</div>
          </div>
        </div>

        <span className="self-center border-2 border-black bg-black px-2.5 py-1 font-mono text-xs font-bold tracking-widest text-white uppercase">
          +
        </span>

        <div className="flex w-full max-w-[176px] flex-col justify-self-center border-2 border-black bg-white">
          <div className="bg-black px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-white uppercase">
            6 Pokémon
          </div>
          <div className="grid grid-cols-3 gap-0.5 p-1">
            {SQUAD_PREVIEW.map((slug) => (
              <img
                key={slug}
                src={getImageUrl(`PokemonFight/${slug}.png`)}
                alt=""
                width={32}
                height={32}
                className="m-0 aspect-square w-full max-w-10 justify-self-center object-contain [image-rendering:pixelated]"
              />
            ))}
          </div>
        </div>
      </div>

      <div className="border-t-4 border-black bg-white p-5">
        {open ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="m-0 text-sm leading-relaxed font-medium text-neutral-800">
              Submit your Python bot and six-Pokémon squad
            </p>
            <Button
              variant={formOpen ? 'secondary' : 'primary'}
              size="lg"
              className="w-full shrink-0 sm:w-auto"
              aria-expanded={formOpen}
              aria-controls="pokemon-cup-entry-form"
              onClick={() => setFormOpen((prev) => !prev)}
            >
              {formOpen ? 'Close' : 'Enter a bot'}
            </Button>
          </div>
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

        {open && formOpen && (
          <div id="pokemon-cup-entry-form" className="mt-5 border-t-2 border-black pt-5">
            <p className="m-0 text-sm leading-relaxed text-neutral-800">
              One entry per person, by February 14, 2027 at 11:59 PM Mountain. You only need Python. Run{' '}
              <code className="bg-neutral-100 px-1.5 py-0.5 font-mono text-xs">python3 cup.py check</code> and{' '}
              <code className="bg-neutral-100 px-1.5 py-0.5 font-mono text-xs">python3 cup.py squad</code> first.
            </p>
            <EntryForm
              onEntered={(result) => {
                setEntered(result);
                setFormOpen(false);
                onSubmitted();
              }}
            />
          </div>
        )}
      </div>
    </section>
  );
}
