// A row of mutually exclusive options with the selected one filled black (see
// DESIGN.md, "Not buttons"): import tabs and the drill's settings.

interface SegmentedProps<T extends string | number> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Tabs switch what's shown below; a radio group picks a setting. */
  kind?: 'tabs' | 'radio';
  disabled?: boolean;
}

export default function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  kind = 'radio',
  disabled,
}: SegmentedProps<T>) {
  return (
    <div className="flex border-2 border-black" role={kind === 'tabs' ? 'tablist' : 'radiogroup'} aria-label={label}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role={kind === 'tabs' ? 'tab' : 'radio'}
            aria-selected={kind === 'tabs' ? selected : undefined}
            aria-checked={kind === 'radio' ? selected : undefined}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={`font-neo min-h-11 flex-1 px-3 py-2 text-sm font-bold tracking-wide uppercase disabled:cursor-not-allowed ${
              selected ? 'bg-black text-white' : 'bg-white text-black hover:bg-gray-100'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
