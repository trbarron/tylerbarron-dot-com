interface StatProps {
  label: string;
  value: string;
}

/** A labelled number in a box. Lay several out in a grid. */
export default function Stat({ label, value }: StatProps) {
  return (
    <div className="border-2 border-black bg-white p-3">
      <div className="text-xs font-bold tracking-wide text-gray-600 uppercase">{label}</div>
      <div className="font-mono text-2xl">{value}</div>
    </div>
  );
}
