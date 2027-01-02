import { useId, type ReactNode } from 'react';
import Modal from '~/components/modal';

export type DialogSize = 'sm' | 'md';

const WIDTHS: Record<DialogSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
};

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  size?: DialogSize;
  children: ReactNode;
}

/**
 * The site's titled modal, as specified in DESIGN.md ("Dialogs").
 *
 * @example
 * <Dialog open={confirming} onClose={() => setConfirming(false)} title="Resign this game?" size="sm">
 *   <div className="grid grid-cols-2 gap-3 p-4">…</div>
 * </Dialog>
 */
export default function Dialog({ open, onClose, title, subtitle, size = 'md', children }: DialogProps) {
  const titleId = useId();

  return (
    <Modal
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      className={`w-[calc(100%-2rem)] ${WIDTHS[size]} backdrop:bg-black/70`}
    >
      <header className="border-b-4 border-black p-5 text-center">
        <h2 id={titleId} className="text-xl font-extrabold uppercase">
          {title}
        </h2>
        {subtitle && <p className="mt-1 text-sm text-gray-600">{subtitle}</p>}
      </header>
      {children}
    </Modal>
  );
}
