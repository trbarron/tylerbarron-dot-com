import { useId } from 'react';
import { LABEL } from '~/components/Field';
import { MAIA_ELO_RANGE } from '~/utils/chess/maia/build';

interface RatingFieldProps {
  label?: string;
  value: number;
  onChange: (elo: number) => void;
  disabled?: boolean;
}

/** A slider over the ratings Maia can play at. */
export default function RatingField({ label = 'Maia rating', value, onChange, disabled }: RatingFieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label} · <span className="font-mono">{value}</span>
      </label>
      <input
        id={id}
        type="range"
        className="w-full"
        min={MAIA_ELO_RANGE.min}
        max={MAIA_ELO_RANGE.max}
        step={100}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
