import { useState } from 'react';
import { useScrollLock } from '~/hooks/useScrollLock';
import { useWindowEvent } from '~/hooks/useWindowEvent';
import Button from '~/components/Button';

export interface LightboxSlide {
  src: string;
  alt?: string;
  caption?: string;
}

interface LightboxProps {
  open: boolean;
  close: () => void;
  slides: LightboxSlide[];
  index?: number;
}

function LightboxModal({
  close,
  slides,
  initialIndex,
}: {
  close: () => void;
  slides: LightboxSlide[];
  initialIndex: number;
}) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const multiple = slides.length > 1;
  const current = slides[currentIndex] ?? slides[0];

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
      if (e.key === 'Escape') close();
      else if (multiple && e.key === 'ArrowLeft') goToPrevious();
      else if (multiple && e.key === 'ArrowRight') goToNext();
    },
    { target: 'document' },
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
      onClick={close}
      onKeyDown={(e) => e.key === 'Enter' && close()}
      role="button"
      tabIndex={0}
      aria-label="Close image viewer"
    >
      <div
        className="relative flex max-h-[92vh] max-w-5xl flex-col border-4 border-black bg-white"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={current.alt || 'Image viewer'}
        tabIndex={-1}
      >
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
    </div>
  );
}

export default function Lightbox({ open, close, slides, index = 0 }: LightboxProps) {
  if (!open || slides.length === 0) return null;
  const clampedIndex = Math.min(Math.max(index, 0), slides.length - 1);
  return <LightboxModal key={clampedIndex} close={close} slides={slides} initialIndex={clampedIndex} />;
}
