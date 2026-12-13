import { useId, useState } from 'react';
import Button from '~/components/Button';
import { Checkbox } from '~/components/Field';
import { THEMES, cardsFor, type RecognitionCard } from '~/utils/openingBlitz/recognition';
import type { Repertoire } from '~/utils/openingBlitz/types';

interface Props {
  rep: Repertoire;
  onStart: (cards: RecognitionCard[]) => void;
}

const LABEL = 'font-neo mb-1 block text-xs font-bold tracking-wide uppercase';

export default function RecognitionSettings({ rep, onStart }: Props) {
  const [theme, setTheme] = useState<string | null>(null);
  const [extras, setExtras] = useState(false);
  const themeId = useId();
  const all = cardsFor(rep, null, true).cards;
  const themes = Object.entries(THEMES).filter(([id]) => all.some((c) => c.theme === id));
  const { extra, cards } = cardsFor(rep, theme, extras);

  return (
    <>
      <div>
        <label htmlFor={themeId} className={LABEL}>
          Theme
        </label>
        <select
          id={themeId}
          className="font-neo w-full border-2 border-black bg-white px-3 py-2 text-sm"
          value={theme ?? ''}
          onChange={(e) => setTheme(e.target.value || null)}
        >
          <option value="">All themes</option>
          {themes.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {extra.length > 0 && (
        <Checkbox
          label={`Include positions outside this repertoire (${extra.length})`}
          checked={extras}
          onChange={(e) => setExtras(e.target.checked)}
        />
      )}
      <p aria-live="polite" className="font-neo text-sm">
        {cards.length
          ? `${cards.length} ${cards.length === 1 ? 'position' : 'positions'} · Untimed`
          : extra.length
            ? 'None of these positions are in this repertoire.'
            : 'No recognition positions for this repertoire.'}
      </p>
      <Button variant="primary" size="lg" className="w-full" disabled={!cards.length} onClick={() => onStart(cards)}>
        Start recognition
      </Button>
    </>
  );
}
