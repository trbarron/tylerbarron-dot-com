// Identity is never color (the UI is monochrome): each character keeps one marker
// shape and one line dash everywhere they appear, in the chart, on the map and in tables.

export const SHAPES = ['circle', 'square', 'triangle', 'diamond'] as const;
export const DASHES = ['', '9 5', '2 4', '12 4 2 4'];

interface MarkerProps {
  index: number;
  x: number;
  y: number;
  r: number;
  inverted?: boolean;
  muted?: boolean;
}

export function Marker({ index, x, y, r, inverted = false, muted = false }: MarkerProps) {
  const fill = inverted ? '#fff' : muted ? '#737373' : '#000';
  const stroke = inverted ? '#000' : '#fff';
  const common = { fill, stroke, strokeWidth: inverted ? 2 : 1.5 };
  switch (SHAPES[index % SHAPES.length]) {
    case 'circle':
      return <circle cx={x} cy={y} r={r} {...common} />;
    case 'square':
      return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} {...common} />;
    case 'triangle':
      return (
        <polygon
          points={`${x},${y - r * 1.15} ${x + r * 1.1},${y + r * 0.85} ${x - r * 1.1},${y + r * 0.85}`}
          {...common}
        />
      );
    default:
      return (
        <polygon
          points={`${x},${y - r * 1.25} ${x + r * 1.25},${y} ${x},${y + r * 1.25} ${x - r * 1.25},${y}`}
          {...common}
        />
      );
  }
}

/** A small inline key: the marker, and with `dashed` the line style too. */
export function Swatch({
  index,
  dashed = false,
  inverted = false,
  muted = false,
}: {
  index: number;
  dashed?: boolean;
  inverted?: boolean;
  muted?: boolean;
}) {
  const w = dashed ? 30 : 14;
  return (
    <svg width={w} height={14} viewBox={`0 0 ${w} 14`} aria-hidden="true" className="inline-block shrink-0">
      {dashed && (
        <line x1={1} y1={7} x2={29} y2={7} stroke="#000" strokeWidth={2} strokeDasharray={DASHES[index] || undefined} />
      )}
      <Marker index={index} x={dashed ? 15 : 7} y={7} r={4.5} inverted={inverted} muted={muted} />
    </svg>
  );
}

interface ChartPointProps {
  left: number;
  bottom: number;
  shape: (typeof SHAPES)[number];
  inverted?: boolean;
  muted?: boolean;
  pointerEvents?: 'auto' | 'none';
  label: string;
  title?: string;
  selected: boolean;
  onSelect: () => void;
}

export function ChartPoint({
  left,
  bottom,
  shape,
  inverted,
  muted,
  pointerEvents = 'auto',
  label,
  title,
  selected,
  onSelect,
}: ChartPointProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-pressed={selected}
      onClick={onSelect}
      onFocus={onSelect}
      className={`group absolute grid size-11 -translate-x-1/2 translate-y-1/2 cursor-pointer place-items-center border-0 bg-transparent p-0 outline-none hover:bg-transparent ${pointerEvents === 'none' ? 'pointer-events-none' : ''} ${selected ? 'z-10' : ''}`}
      // eslint-disable-next-line react/forbid-dom-props -- position follows the data axes
      style={{ left: `${left}%`, bottom: `${bottom}%` }}
    >
      <span
        className={`pointer-events-none grid transition-transform duration-100 group-hover:scale-125 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-black ${selected ? 'scale-125 outline-2 outline-offset-1 outline-black' : ''}`}
      >
        <Swatch index={SHAPES.indexOf(shape)} inverted={inverted} muted={muted} />
      </span>
    </button>
  );
}
