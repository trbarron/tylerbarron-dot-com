import { STATUS } from '../lib/labels';

/** A type or status label. Its color is in app/styles/pokemon-fight.css. */
export default function Tag({ tone, children }: { tone?: string; children?: string }) {
  return (
    <span className="pf-tag" data-tone={tone}>
      {children ?? STATUS[tone ?? ''] ?? tone}
    </span>
  );
}
