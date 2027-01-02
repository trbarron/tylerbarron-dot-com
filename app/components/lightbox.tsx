import { useState } from 'react';
import { useScrollLock } from '~/hooks/use-scroll-lock';
import { useWindowEvent } from '~/hooks/use-window-event';
import Button from '~/components/button';
import Modal from '~/components/modal';

export interface LightboxSlide {
  src: string;
  alt?: string;
  caption?: string;
}

interface LightboxProps {
  open: boolean;
  close: () => void;
  slides: LightboxSlide[];
  /** The slide it opens on. */
  index?: number;
}

function Viewer({ close, slides, index = 0 }: Omit<LightboxProps, 'open'>) {
  const [currentIndex, setCurrentIndex] = useState(index);
  const multiple = slides.length > 1;
  const current = slides[currentIndex];

  const goToPrevious = () => {
    setCurrentIndex((i) => (i > 0 ? i - 1 : slides.length - 1));
  };

  const goToNext = () => {
    setCurrentIndex((i) => (i < slides.length - 1 ? i + 1 : 0));
  };

  useScrollLock(true);
  useWindowEvent(
    'keydown',
    (e) => {
      if (e.key === 'ArrowLeft') goToPrevious();
      else if (e.key === 'ArrowRight') goToNext();
    },
    { enabled: multiple },
  );

  return (
    <div className="flex max-h-[92vh] flex-col">
      <div className="flex items-center justify-between gap-4 border-b-4 border-black bg-white px-4 py-3">
        <div className="font-neo text-sm font-extrabold tracking-wide text-black uppercase">
          {multiple ? `${currentIndex + 1} of ${slides.length}` : current.alt || ''}
        </div>
        <Button size="sm" onClick={close} aria-label="Close">
          ×
        </Button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-white p-4">
        <img
          src={current.src}
          alt={current.alt ?? ''}
          className="max-h-[70vh] max-w-full border-2 border-black object-contain"
        />

        {multiple && (
          <>
            <Button
              className="absolute top-1/2 left-6 -translate-y-1/2"
              onClick={goToPrevious}
              aria-label="Previous photo"
            >
              ←
            </Button>
            <Button className="absolute top-1/2 right-6 -translate-y-1/2" onClick={goToNext} aria-label="Next photo">
              →
            </Button>
          </>
        )}
      </div>

      {current.caption && (
        <div className="border-t-4 border-black bg-white px-4 py-3">
          <p className="font-neo text-center text-sm font-semibold tracking-wide text-black uppercase">
            {current.caption}
          </p>
        </div>
      )}

      {multiple && (
        <div className="flex justify-center gap-2 overflow-x-auto border-t-4 border-black bg-white p-3">
          {slides.map((slide, idx) => (
            <button
              type="button"
              key={slide.src + idx}
              onClick={() => setCurrentIndex(idx)}
              aria-label={slide.alt || `Photo ${idx + 1}`}
              aria-current={idx === currentIndex ? 'true' : undefined}
              className={`h-14 w-14 shrink-0 overflow-hidden p-0 ${
                idx === currentIndex
                  ? 'border-4 border-black opacity-100'
                  : 'border-2 border-black opacity-60 hover:opacity-100'
              }`}
            >
              <img src={slide.src} alt={slide.alt ?? ''} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Full-screen image viewer. Arrow keys move between slides. */
export default function Lightbox({ open, close, slides, index }: LightboxProps) {
  return (
    <Modal
      open={open}
      onClose={close}
      aria-label="Image viewer"
      className="not-prose max-h-none max-w-[min(64rem,calc(100%-2rem))] backdrop:bg-black/85"
    >
      {open && <Viewer close={close} slides={slides} index={index} />}
    </Modal>
  );
}
