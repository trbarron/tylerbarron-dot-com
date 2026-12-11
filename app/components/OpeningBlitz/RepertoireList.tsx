import { useState } from 'react';
import Button from '~/components/Button';
import Dialog from '~/components/Dialog';
import { TextField } from '~/components/Field';
import Panel from '~/components/Panel';
import type { Repertoire } from '~/utils/openingBlitz/types';

interface RepertoireListProps {
  repertoires: Repertoire[];
  activeId: string | null;
  best: Record<string, number>;
  onSelect: (id: string) => void;
  onRename: (id: string, name: string) => Promise<void>;
  onReplace: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
}

/** A square in the repertoire's color: the side the player has. */
function ColorBadge({ side }: { side: Repertoire['side'] }) {
  return (
    <span className="font-neo inline-flex items-center gap-1 text-xs font-bold tracking-wide uppercase">
      <span
        aria-hidden
        className={`inline-block h-3 w-3 border-2 border-black ${side === 'white' ? 'bg-white' : 'bg-black'}`}
      />
      {side}
    </span>
  );
}

export default function RepertoireList({
  repertoires,
  activeId,
  best,
  onSelect,
  onRename,
  onReplace,
  onDelete,
}: RepertoireListProps) {
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Repertoire | null>(null);

  return (
    <Panel title="Repertoires" aside={<span className="font-mono text-xs">{repertoires.length}</span>}>
      <ul className="divide-y-2 divide-black">
        {repertoires.map((rep) => {
          const active = rep.id === activeId;
          return (
            <li key={rep.id} className={`space-y-2 p-4 ${active ? 'bg-neutral-100' : ''}`}>
              {renaming?.id === rep.id ? (
                <form
                  className="flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void onRename(rep.id, renaming.name).then(() => setRenaming(null));
                  }}
                >
                  <TextField
                    label="Name"
                    className="min-w-0 flex-1"
                    value={renaming.name}
                    onChange={(e) => setRenaming({ id: rep.id, name: e.target.value })}
                  />
                  <Button size="sm" type="submit">
                    Save
                  </Button>
                  <Button size="sm" onClick={() => setRenaming(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-neo font-bold break-words">{rep.name}</p>
                    <p className="font-neo flex flex-wrap items-center gap-x-3 text-sm text-gray-700">
                      <ColorBadge side={rep.side} />
                      <span>
                        {rep.stats.lineCount.toLocaleString()} lines · {rep.stats.positionCount.toLocaleString()}{' '}
                        positions
                      </span>
                      {best[rep.id] !== undefined && <span>Best {best[rep.id]}</span>}
                    </p>
                  </div>
                  {active ? (
                    <span className="font-neo px-2 py-1 text-xs font-bold tracking-wide uppercase">Selected</span>
                  ) : (
                    <Button size="sm" variant="primary" onClick={() => onSelect(rep.id)}>
                      Select
                    </Button>
                  )}
                </div>
              )}
              {renaming?.id !== rep.id && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setRenaming({ id: rep.id, name: rep.name })}>
                    Rename
                  </Button>
                  <Button size="sm" onClick={() => onReplace(rep.id)}>
                    Replace PGN
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setDeleting(rep)}>
                    Delete
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete repertoire?"
        subtitle={deleting?.name}
        size="sm"
      >
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button
            variant="danger"
            onClick={() => {
              const id = deleting?.id;
              setDeleting(null);
              if (id) void onDelete(id);
            }}
          >
            Delete
          </Button>
        </div>
      </Dialog>
    </Panel>
  );
}
