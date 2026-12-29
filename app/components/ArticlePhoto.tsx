import { useState } from 'react';
import Lightbox, { type LightboxSlide } from '~/components/Lightbox';

interface ArticlePhotoProps {
  /** All of the page's photos: the viewer this one opens pages through them. */
  photos: LightboxSlide[];
  index: number;
  layout?: 'start' | 'center' | 'narrow';
}

const FRAME = {
  start: 'my-5',
  center: 'my-5 text-center',
  narrow: 'mx-auto my-5 max-w-[80%] text-center',
};

export default function ArticlePhoto({ photos, index, layout = 'start' }: ArticlePhotoProps) {
  const [open, setOpen] = useState(false);
  const { src, alt, caption } = photos[index];

  return (
    <div className={FRAME[layout]}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-block max-w-full cursor-zoom-in border-0 bg-transparent p-0 hover:bg-transparent"
      >
        <img src={src} alt={alt} className="block h-auto max-w-full" />
      </button>
      {caption && (
        <p
          className={layout === 'narrow' ? 'mt-2.5 text-center text-sm text-gray-600' : 'mt-2.5 text-sm text-gray-600'}
        >
          {caption}
        </p>
      )}
      <Lightbox open={open} close={() => setOpen(false)} slides={photos} index={index} />
    </div>
  );
}
