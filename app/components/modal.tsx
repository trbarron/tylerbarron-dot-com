import { useEffect, useRef, type ComponentProps, type RefObject } from 'react';

interface ModalProps extends Omit<ComponentProps<'dialog'>, 'open' | 'onClose' | 'onCancel' | 'ref'> {
  open: boolean;
  onClose: () => void;
}

function useModal(ref: RefObject<HTMLDialogElement | null>, open: boolean) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [ref, open]);
}

/**
 * What every modal shares. showModal() moves focus in, keeps it there, makes the
 * page behind inert, and gives focus back on close, so keep this rendered while
 * closed. For a titled box, use Dialog.
 */
export default function Modal({ open, onClose, className = '', children, ...props }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);

  useModal(ref, open);

  return (
    <dialog
      {...props}
      ref={ref}
      // Escape fires `cancel`; let the parent decide, so `open` stays the source of truth.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // The dialog element itself (not its content) is the backdrop. Both ends of
      // the click must land there, so a text selection dragged out of an input
      // doesn't close it.
      onMouseDown={(e) => (pressedBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) onClose();
      }}
      className={`font-neo m-auto border-4 border-black bg-white p-0 text-black ${className}`}
    >
      {children}
    </dialog>
  );
}
