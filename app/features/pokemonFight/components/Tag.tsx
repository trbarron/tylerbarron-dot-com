import { STATUS } from '../lib/labels';

/** Colors are keyed by `data-tone` in app/styles/pokemon-fight.css. */
export default function Tag({ tone, children }: { tone?: string; children?: string }) {
  return (
    <span className="pf-tag" data-tone={tone}>
      {children ?? STATUS[tone ?? ''] ?? tone}
    </span>
  );
}
