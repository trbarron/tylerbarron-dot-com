import { useId, useState, type DragEvent } from 'react';
import Button from '~/components/Button';
import { TextField } from '~/components/Field';
import Notice from '~/components/Notice';
import Panel from '~/components/Panel';
import { fetchStudyPgn, parseStudyId, studyName } from '~/utils/openingBlitz/lichessStudy';
import { MAX_PGN_BYTES, PgnError, buildRepertoire, detectSide } from '~/utils/openingBlitz/pgnTree';
import { STARTERS, type Starter } from '~/utils/openingBlitz/starters';
import type { Repertoire, RepertoireSource, Side } from '~/utils/openingBlitz/types';
import Segmented from './Segmented';

export type ImportTab = 'pgn' | 'lichess' | 'starters';
type ColorChoice = 'auto' | Side;

interface ImportPanelProps {
  initialTab?: ImportTab;
  /** A saved repertoire whose PGN the next import replaces (keeping its id and practice history). */
  replacing: Repertoire | null;
  onCancelReplace: () => void;
  onImported: (rep: Repertoire) => Promise<void>;
  /** A starter was picked: load it, or switch to the saved copy. */
  onStarter: (starter: Starter) => Promise<void>;
}

const TABS: { value: ImportTab; label: string }[] = [
  { value: 'pgn', label: 'Import PGN' },
  { value: 'lichess', label: 'Lichess Study' },
  { value: 'starters', label: 'Starters' },
];

const COLORS: { value: ColorChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
];

export default function ImportPanel({
  initialTab = 'pgn',
  replacing,
  onCancelReplace,
  onImported,
  onStarter,
}: ImportPanelProps) {
  const [tab, setImportTab] = useState<ImportTab>(initialTab);
  const [pgn, setPgn] = useState('');
  const [fileName, setFileName] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState<ColorChoice>('auto');
  const [study, setStudy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pasteId = useId();

  const build = async (text: string, fallbackName: string, source: RepertoireSource) => {
    const { parseOffThread } = await import('~/utils/openingBlitz/parseOffThread');
    const parsed = await parseOffThread(text);
    const side = color === 'auto' ? detectSide(parsed) : color;
    const rep = buildRepertoire(parsed, {
      name: name.trim() || (replacing?.name ?? fallbackName),
      side,
      source,
      id: replacing?.id,
    });
    await onImported(rep);
    setPgn('');
    setFileName('');
    setName('');
    setStudy('');
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof PgnError || err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  const readFile = async (file: File) => {
    setError(null);
    if (file.size > MAX_PGN_BYTES) {
      setError('That PGN is over 5 MB.');
      return;
    }
    setPgn(await file.text());
    setFileName(file.name.replace(/\.pgn$/i, ''));
  };

  const onDrop = (e: DragEvent<HTMLTextAreaElement>) => {
    const file = e.dataTransfer.files[0];
    if (!file) return;
    e.preventDefault();
    void readFile(file);
  };

  const importPgn = () =>
    run(async () => {
      if (!pgn.trim()) throw new Error('Paste a PGN or choose a file.');
      await build(pgn, fileName || 'Imported repertoire', 'pgn');
    });

  const importStudy = () =>
    run(async () => {
      const id = parseStudyId(study);
      if (!id) throw new Error('Enter a lichess.org/study link or an 8-character study ID.');
      const text = await fetchStudyPgn(id);
      const event = /\[Event "([^"]*)"\]/.exec(text)?.[1];
      await build(text, studyName(event, id), 'lichess-study');
    });

  return (
    <Panel padded title={replacing ? `Replace PGN: ${replacing.name}` : 'Add a repertoire'}>
      <div className="space-y-4">
        {replacing ? (
          <Notice
            tone="info"
            action={
              <Button size="sm" onClick={onCancelReplace}>
                Cancel
              </Button>
            }
          >
            Practice history is kept for positions still in the new PGN.
          </Notice>
        ) : (
          <Segmented
            label="Import from"
            kind="tabs"
            options={TABS}
            value={tab}
            onChange={setImportTab}
            disabled={busy}
          />
        )}

        {(tab === 'pgn' || tab === 'lichess') && (
          <div className="space-y-2">
            <span className="font-neo block text-xs font-bold tracking-wide text-black uppercase">
              Repertoire color
            </span>
            <Segmented label="Repertoire color" options={COLORS} value={color} onChange={setColor} disabled={busy} />
          </div>
        )}

        {(tab === 'pgn' || replacing) && (
          <>
            <TextField
              label="PGN file"
              type="file"
              accept=".pgn,application/x-chess-pgn,text/plain"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void readFile(file);
              }}
            />
            <div>
              <label htmlFor={pasteId} className="font-neo mb-1 block text-xs font-bold tracking-wide uppercase">
                Or paste PGN
              </label>
              <textarea
                id={pasteId}
                value={pgn}
                rows={6}
                disabled={busy}
                spellCheck={false}
                placeholder="1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *"
                className="w-full font-mono text-sm"
                onChange={(e) => setPgn(e.target.value)}
                onDrop={onDrop}
              />
            </div>
            <TextField
              label="Name"
              value={name}
              disabled={busy}
              placeholder={replacing?.name ?? (fileName || 'My repertoire')}
              onChange={(e) => setName(e.target.value)}
            />
            <Button variant="primary" className="w-full" disabled={busy} onClick={() => void importPgn()}>
              {busy ? 'Importing…' : 'Import PGN'}
            </Button>
          </>
        )}

        {tab === 'lichess' && !replacing && (
          <>
            <TextField
              label="Study URL or ID"
              value={study}
              disabled={busy}
              placeholder="https://lichess.org/study/abcd1234"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setStudy(e.target.value)}
            />
            <Button variant="primary" className="w-full" disabled={busy} onClick={() => void importStudy()}>
              {busy ? 'Importing…' : 'Import study'}
            </Button>
          </>
        )}

        {tab === 'starters' && !replacing && (
          <ul className="space-y-2">
            {STARTERS.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 border-2 border-black p-3">
                <span className="font-neo text-sm">
                  <span className="block font-bold">{s.name}</span>
                  <span className="text-gray-600">
                    {s.side === 'white' ? 'White' : 'Black'} · {s.lines} lines
                  </span>
                </span>
                <Button size="sm" disabled={busy} onClick={() => void run(() => onStarter(s))}>
                  Load
                </Button>
              </li>
            ))}
          </ul>
        )}

        {error && <Notice>{error}</Notice>}
      </div>
    </Panel>
  );
}
